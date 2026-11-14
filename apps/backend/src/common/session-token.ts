import { Request } from 'express';
import { jwtVerify } from 'jose';
import { AUTH_COOKIE_NAME, SessionPayload } from './types';

export function getAuthSecretKey(): Uint8Array {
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

export function readRequestToken(req: Request): string | null {
  const authHeader = req.headers['authorization'];
  if (
    authHeader &&
    typeof authHeader === 'string' &&
    authHeader.startsWith('Bearer ')
  ) {
    const token = authHeader.substring(7).trim();
    return token || null;
  }

  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  return typeof cookieToken === 'string' && cookieToken ? cookieToken : null;
}

export async function decodeSessionToken(token: string): Promise<SessionPayload> {
  const { payload } = await jwtVerify(token, getAuthSecretKey(), {
    algorithms: ['HS256'],
  });
  return payload as unknown as SessionPayload;
}
