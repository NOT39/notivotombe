import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  Req,
  Res,
  UseGuards,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ChallengesService } from './challenges.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SessionPayload } from '../common/types';

@Controller('rooms/:code/challenges')
export class ChallengesController {
  constructor(private readonly challengesService: ChallengesService) {}

  @Get()
  async getChallenges(
    @Param('code') code: string,
    @Query('sectionId') sectionId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const session = await this.challengesService.extractOptionalSession(req);
    const result = await this.challengesService.getChallenges(
      code,
      session,
      sectionId,
    );
    return res.status(HttpStatus.OK).json(result);
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles('admin')
  async createChallenge(
    @Param('code') code: string,
    @Body() body: any,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const sectionId = body.sectionId || body.section_id;
    const result = await this.challengesService.createChallenge({
      roomCode: code,
      sectionId,
      title: body.title,
      description: body.description,
      type: body.type,
      reward: body.reward,
      adminRoomId: session.roomId,
    });
    return res.status(HttpStatus.CREATED).json(result);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('admin')
  async deleteChallenge(
    @Param('code') code: string,
    @Param('id') id: string,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.challengesService.deleteChallenge({
      roomCode: code,
      challengeId: id,
      adminRoomId: session.roomId,
    });
    return res.status(HttpStatus.OK).json(result);
  }

  @Post(':id/reserve')
  @UseGuards(RolesGuard)
  async reserveChallenge() {
    this.challengesService.rejectReserve();
  }

  @Delete(':id/reserve')
  @UseGuards(RolesGuard)
  async releaseReserve(
    @Param('code') code: string,
    @Param('id') id: string,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.challengesService.releaseReserve({
      roomCode: code,
      challengeId: id,
      session,
    });
    return res.status(HttpStatus.OK).json(result);
  }

  @Post(':id/unlock-user')
  @UseGuards(RolesGuard)
  @Roles('admin')
  async unlockUser(
    @Param('code') code: string,
    @Param('id') id: string,
    @Body('userId') targetUserId: string,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.challengesService.unlockUser({
      roomCode: code,
      challengeId: id,
      targetUserId,
      adminRoomId: session.roomId,
    });
    return res.status(HttpStatus.OK).json(result);
  }
}
