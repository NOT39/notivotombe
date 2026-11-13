import {
  Controller,
  Post,
  Get,
  Param,
  Headers,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  HttpStatus,
  Res,
  PayloadTooLargeException,
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Response } from 'express';
import { Observable, from, switchMap } from 'rxjs';
import multer from 'multer';
import { MediaService } from './media.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SessionPayload } from '../common/types';
import { globalLimitViolation, resolveMediaLimits } from './media-limits';

@Injectable()
export class MediaUploadInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const limits = resolveMediaLimits(process.env);
    const upload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: limits.maxBytes },
    }).single('file');

    const parsed = new Promise<void>((resolve, reject) => {
      upload(req, res, (err: unknown) => {
        if (!err) {
          resolve();
          return;
        }
        const code =
          err && typeof err === 'object' && 'code' in err
            ? (err as { code?: string }).code
            : undefined;
        if (code === 'LIMIT_FILE_SIZE') {
          reject(
            new PayloadTooLargeException(
              globalLimitViolation(limits.maxBytes + 1, limits) ??
                'O arquivo excede o limite máximo.',
            ),
          );
          return;
        }
        reject(err);
      });
    });

    return from(parsed).pipe(switchMap(() => next.handle()));
  }
}

@Controller()
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Get('media/limits')
  getMediaLimits() {
    const limits = resolveMediaLimits(process.env);
    return {
      photoMb: limits.photoMb,
      videoMb: limits.videoMb,
      photoBytes: limits.photoBytes,
      videoBytes: limits.videoBytes,
    };
  }

  @Post('rooms/:code/upload')
  @UseGuards(RolesGuard)
  @UseInterceptors(MediaUploadInterceptor)
  async uploadMedia(
    @Param('code') code: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.mediaService.uploadMedia(code, file, session);
    return res.status(HttpStatus.CREATED).json(result);
  }

  @Get('rooms/:code/media/summary')
  @UseGuards(RolesGuard)
  @Roles('admin')
  async getRoomMediaSummary(
    @Param('code') code: string,
    @CurrentUser() session: SessionPayload,
  ) {
    return this.mediaService.getRoomMediaSummary(code, session);
  }

  @Get('rooms/:code/media/download-all')
  @UseGuards(RolesGuard)
  @Roles('admin')
  async downloadAllRoomMedia(
    @Param('code') code: string,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    return this.mediaService.downloadAllRoomMedia(code, session, res);
  }

  @Get('media/:roomId/:filename')
  @UseGuards(RolesGuard)
  async getMedia(
    @Param('roomId') roomId: string,
    @Param('filename') filename: string,
    @Headers('range') range: string | undefined,
    @Query('download') download: string | undefined,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    return this.mediaService.streamMedia(
      roomId,
      filename,
      session,
      range,
      res,
      download,
    );
  }
}
