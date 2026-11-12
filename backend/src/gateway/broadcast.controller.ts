import { Controller, Post, Body, HttpStatus, Res } from '@nestjs/common';
import { Response } from 'express';
import { TombeGateway } from './tombe.gateway';

@Controller('broadcast')
export class BroadcastController {
  constructor(private readonly gateway: TombeGateway) {}

  @Post()
  async broadcast(@Body() body: any, @Res() res: Response) {
    const { roomId, event, payload } = body || {};
    if (roomId) {
      this.gateway.emitBroadcast(roomId, event, payload);
    }
    return res.status(HttpStatus.OK).json({ success: true });
  }
}
