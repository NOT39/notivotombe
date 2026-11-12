import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { jwtVerify } from 'jose';
import { DatabaseService } from '../../database/database.service';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { UserRole, SessionPayload, AUTH_COOKIE_NAME } from '../types';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: DatabaseService,
  ) {}

  private getAuthSecretKey(): Uint8Array {
    const secret = process.env.AUTH_SECRET;
    if (!secret || secret.length < 32) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error(
          'AUTH_SECRET deve estar configurado com pelo menos 32 caracteres em produção.',
        );
      }
      return new TextEncoder().encode(
        'chave-padrao-de-desenvolvimento-notivotombe-32chars',
      );
    }
    return new TextEncoder().encode(secret);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    const request = context.switchToHttp().getRequest();

    // 1. Extrai token do cabeçalho Authorization ou do Cookie
    let token: string | null = null;
    const authHeader = request.headers['authorization'];
    if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    } else if (request.cookies && request.cookies[AUTH_COOKIE_NAME]) {
      token = request.cookies[AUTH_COOKIE_NAME];
    }

    if (!token) {
      throw new UnauthorizedException('Sessão não autenticada. Token ausente.');
    }

    // 2. Valida assinatura e expiração do JWT via jose
    let session: SessionPayload;
    try {
      const key = this.getAuthSecretKey();
      const { payload } = await jwtVerify(token, key, {
        algorithms: ['HS256'],
      });
      session = payload as unknown as SessionPayload;
    } catch (err: any) {
      throw new UnauthorizedException('Sessão inválida, forjada ou expirada.');
    }

    // 3. Validação do estado no PostgreSQL (prevenção de revogação/bloqueio)
    const userRes = await this.db.query(
      `SELECT role, status FROM room_users WHERE id = $1 AND room_id = $2`,
      [session.userId, session.roomId],
    );

    if (userRes.rows.length === 0) {
      throw new UnauthorizedException('Membro não encontrado nesta câmara.');
    }

    const { role: liveRole, status: userStatus } = userRes.rows[0];

    if (userStatus === 'blocked') {
      throw new ForbiddenException(
        'Seu acesso está bloqueado nesta câmara ritualística.',
      );
    }

    // Anexa a sessão atualizada com o papel ativo do banco no request
    request.user = {
      ...session,
      role: liveRole,
    };

    // 4. Se não houver roles específicos requeridos, autenticação foi suficiente
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    // 5. Valida se o papel do usuário satisfaz os roles requeridos
    const hasRole = requiredRoles.includes(liveRole);
    if (!hasRole) {
      throw new ForbiddenException(
        `Autoridade insuficiente. Ação restrita a: [${requiredRoles.join(', ')}]. Seu papel: ${liveRole}.`,
      );
    }

    return true;
  }
}
