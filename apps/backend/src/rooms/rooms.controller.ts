import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpStatus,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { RoomsService } from './rooms.service';
import { AuthService } from '../auth/auth.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SessionPayload, AUTH_COOKIE_NAME, UserRole } from '../common/types';

@Controller('rooms')
export class RoomsController {
  constructor(
    private readonly roomsService: RoomsService,
    private readonly authService: AuthService,
  ) {}

  private setSessionCookie(res: Response, token: string) {
    res.cookie(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 24 * 60 * 60 * 1000, // 24 horas
    });
  }

  @Post()
  async createRoom(
    @Body()
    body: {
      name?: string;
      title?: string;
      username?: string;
      adminUsername?: string;
      hostUsername?: string;
      password?: string;
      adminPassword?: string;
      hostPassword?: string;
    },
    @Res() res: Response,
  ) {
    const result = await this.authService.createRoom(body);
    this.setSessionCookie(res, result.token);

    return res.status(HttpStatus.CREATED).json({
      success: true,
      room: result.room,
      user: result.user,
      token: result.token,
      code: result.room.code,
    });
  }

  @Post('join')
  async joinRoom(
    @Body()
    body: {
      code?: string;
      roomCode?: string;
      username: string;
      role?: UserRole;
      password?: string;
    },
    @Res() res: Response,
  ) {
    const result = await this.authService.joinRoom(body);
    this.setSessionCookie(res, result.token);

    return res.status(HttpStatus.OK).json({
      success: true,
      room: result.room,
      user: result.user,
      token: result.token,
      code: result.room.code,
    });
  }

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
