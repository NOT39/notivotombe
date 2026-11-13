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
} from '@nestjs/common';
import { Response } from 'express';
import { MediaService } from './media.service';
import { MediaUploadInterceptor } from './media-upload.interceptor';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SessionPayload } from '../common/types';
import { resolveMediaLimits } from './media-limits';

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
