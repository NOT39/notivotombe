import {
  Controller,
  Get,
  Delete,
  Param,
  UseGuards,
  HttpStatus,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { RoomsService } from './rooms.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SessionPayload } from '../common/types';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get(':code')
  async getRoom(@Param('code') code: string, @Res() res: Response) {
    const result = await this.roomsService.getRoom(code);
    return res.status(HttpStatus.OK).json(result);
  }

  @Delete(':code')
  @UseGuards(RolesGuard)
  @Roles('admin')
  async deleteRoom(
    @Param('code') code: string,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.roomsService.deleteRoom(
      code,
      session.userId,
      session.roomId,
    );
    return res.status(HttpStatus.OK).json(result);
  }
}
