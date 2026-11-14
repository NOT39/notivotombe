import { Controller, Get, Logger, Param, Req, Res } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Request, Response } from 'express';
import { ChallengesService } from '../challenges/challenges.service';
import { SessionPayload } from '../common/types';
import { SubmissionsService } from '../submissions/submissions.service';
import { UsersService } from '../users/users.service';
import {
  KEEP_ALIVE_INTERVAL_MS,
  encodeKeepAlive,
  encodeRoomEvent,
} from './room-event';
import { RoomEventBus } from './room-event.bus';
import { SseConnectionRegistry } from './sse-connection.registry';
import { SseSessionService } from './sse-session.service';

@Controller('rooms')
export class RoomEventsController {
  private readonly logger = new Logger(RoomEventsController.name);

  constructor(
    private readonly sessions: SseSessionService,
    private readonly registry: SseConnectionRegistry,
    private readonly events: RoomEventBus,
    private readonly usersService: UsersService,
    private readonly challengesService: ChallengesService,
    private readonly submissionsService: SubmissionsService,
  ) {}

  @Get(':code/events')
  async stream(
    @Param('code') code: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const principal = await this.sessions.authenticate(req, code);
    const connectionId = randomUUID();

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Keep-Alive', 'timeout=60');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    req.socket?.setTimeout(0);
    req.socket?.setNoDelay(true);

    const write = (chunk: string) => {
      if (!res.writableEnded) {
        res.write(chunk);
      }
    };

    const { isNewUser } = this.registry.add({
      id: connectionId,
      roomId: principal.roomId,
      userId: principal.userId,
      username: principal.username,
      role: principal.role,
      connectedAt: new Date().toISOString(),
      write,
    });

    const heartbeat = setInterval(() => {
      write(encodeKeepAlive());
    }, KEEP_ALIVE_INTERVAL_MS);

    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      const { userLeft } = this.registry.remove(principal.roomId, connectionId);
      if (userLeft) {
        this.events.publish('player:left', principal.roomId, {
          userId: userLeft.userId,
          username: userLeft.username,
          role: userLeft.role,
        });
      }
      this.events.publish(
        'room:presence',
        principal.roomId,
        this.registry.listPresence(principal.roomId),
      );
    };

    req.on('close', cleanup);

    write(encodeKeepAlive());

    if (isNewUser) {
      this.events.publish('player:joined', principal.roomId, {
        userId: principal.userId,
        username: principal.username,
        role: principal.role,
      });
    }
    this.events.publish(
      'room:presence',
      principal.roomId,
      this.registry.listPresence(principal.roomId),
    );

    try {
      const session: SessionPayload = { ...principal };
      const [usersRes, sectionsRes, challengesRes, pendingRes] =
        await Promise.all([
          this.usersService.getRoomUsers(code),
          this.challengesService.getSections(code),
          this.challengesService.getChallenges(code, session),
          principal.role === 'admin' || principal.role === 'moderator'
            ? this.submissionsService.getPendingSubmissions(code, session)
            : Promise.resolve({ submissions: [] }),
        ]);

      if (!closed && !res.writableEnded) {
        write(
          encodeRoomEvent({
            type: 'room:snapshot',
            roomId: principal.roomId,
            payload: {
              user: {
                id: principal.userId,
                roomId: principal.roomId,
                username: principal.username,
                role: principal.role,
              },
              users: usersRes.users ?? [],
              sections: sectionsRes.sections ?? [],
              challenges: challengesRes.challenges ?? [],
              userStatus: challengesRes.userStatus ?? null,
              myApprovedSubmissions: challengesRes.myApprovedSubmissions ?? [],
              pendingSubmissions: pendingRes.submissions ?? [],
              presence: this.registry.listPresence(principal.roomId),
            },
            timestamp: new Date().toISOString(),
          }),
        );
      }
    } catch (err) {
      this.logger.warn(
        `Falha ao montar snapshot inicial SSE para sala ${principal.roomId}: ${(err as Error)?.message ?? err}`,
      );
    }
  }
}
