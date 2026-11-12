import { Controller, Get, Res, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { DatabaseService } from '../database/database.service';

@Controller('health')
export class HealthController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  async getHealth(@Res() res: Response) {
    const timestamp = new Date().toISOString();

    try {
      await this.db.query('SELECT 1');
      return res.status(HttpStatus.OK).json({
        status: 'ok',
        timestamp,
        database: 'connected',
      });
    } catch (err: any) {
      return res.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        status: 'error',
        timestamp,
        database: 'disconnected',
        error: err.message || 'Falha de comunicação com o banco de dados',
      });
    }
  }
}
