import { Controller, Post, HttpStatus, Res } from '@nestjs/common';
import { Response } from 'express';
import { PurgeService } from './purge.service';

@Controller('purge')
export class PurgeController {
  constructor(private readonly purgeService: PurgeService) {}

  @Post()
  async triggerPurge(@Res() res: Response) {
    const result = await this.purgeService.purgeExpiredRooms();
    return res.status(HttpStatus.OK).json(result);
  }
}
