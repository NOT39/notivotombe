import {
  Controller,
  Post,
  Get,
  Body,
  Res,
  UseGuards,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SessionPayload, AUTH_COOKIE_NAME, UserRole } from '../common/types';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private setSessionCookie(res: Response, token: string) {
    res.cookie(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 24 * 60 * 60 * 1000, // 24 horas
    });
  }

  private clearSessionCookie(res: Response) {
    res.cookie(AUTH_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }

  @Post('rooms/create')
  async createRoom(
    @Body() body: { username: string; title?: string; password?: string },
    @Res() res: Response,
  ) {
    const result = await this.authService.createRoom(body);
    this.setSessionCookie(res, result.token);

    return res.status(HttpStatus.CREATED).json({
      success: true,
      room: result.room,
      user: result.user,
      token: result.token,
    });
  }

  @Post('rooms/join')
  async joinRoom(
    @Body()
    body: {
      code: string;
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
    });
  }

  @Get('me')
  @UseGuards(RolesGuard)
  async getMe(@CurrentUser() session: SessionPayload, @Res() res: Response) {
    const data = await this.authService.getMe(session.userId, session.roomId);
    return res.status(HttpStatus.OK).json({
      success: true,
      user: data.user,
      room: data.room,
    });
  }

  @Post('logout')
  async logout(@Res() res: Response) {
    this.clearSessionCookie(res);
    return res.status(HttpStatus.OK).json({
      success: true,
      message: 'Sessão ritualística encerrada e purgada.',
    });
  }
}
