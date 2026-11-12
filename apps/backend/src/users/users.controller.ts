import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  UseGuards,
  HttpStatus,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { UsersService } from './users.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SessionPayload, UserRole } from '../common/types';

@Controller('rooms/:code/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async getRoomUsers(@Param('code') code: string, @Res() res: Response) {
    const result = await this.usersService.getRoomUsers(code);
    return res.status(HttpStatus.OK).json(result);
  }

  @Patch(':userId/role')
  @UseGuards(RolesGuard)
  @Roles('admin')
  async updateUserRole(
    @Param('code') code: string,
    @Param('userId') userId: string,
    @Body('role') role: UserRole,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.usersService.updateUserRole({
      roomCode: code,
      targetUserId: userId,
      newRole: role,
      adminRoomId: session.roomId,
    });

    return res.status(HttpStatus.OK).json(result);
  }
}
