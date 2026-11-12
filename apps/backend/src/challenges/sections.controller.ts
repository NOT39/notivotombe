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
import { ChallengesService } from './challenges.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SessionPayload } from '../common/types';

@Controller('rooms/:code/sections')
export class SectionsController {
  constructor(private readonly challengesService: ChallengesService) {}

  @Get()
  async getSections(@Param('code') code: string, @Res() res: Response) {
    const result = await this.challengesService.getSections(code);
    return res.status(HttpStatus.OK).json(result);
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles('admin')
  async createSection(
    @Param('code') code: string,
    @Body('title') title: string,
    @Body('orderIndex') orderIndex: number,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.challengesService.createSection({
      roomCode: code,
      title,
      orderIndex,
      adminRoomId: session.roomId,
    });
    return res.status(HttpStatus.CREATED).json(result);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('admin')
  async deleteSection(
    @Param('code') code: string,
    @Param('id') id: string,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.challengesService.deleteSection({
      roomCode: code,
      sectionId: id,
      adminRoomId: session.roomId,
    });
    return res.status(HttpStatus.OK).json(result);
  }
}
