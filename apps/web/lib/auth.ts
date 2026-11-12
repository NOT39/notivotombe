import * as argon2 from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import type { UserRole } from '@/types/database';

export const AUTH_COOKIE_NAME = 'notivotombe_session';

export interface SessionPayload {
  userId: string;
  roomId: string;
  username: string;
  role: UserRole;
  [key: string]: unknown;
}

/**
 * Obtém a chave secreta de assinatura em bytes compatível com a biblioteca jose.
 */
function getAuthSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('AUTH_SECRET deve estar configurado com pelo menos 32 caracteres em produção.');
    }
    return new TextEncoder().encode('chave-padrao-de-desenvolvimento-notivotombe-32chars');
  }
  return new TextEncoder().encode(secret);
}

/**
 * Gera hash seguro de senha utilizando Argon2id.
 */
export async function hashPassword(plainText: string): Promise<string> {
  return argon2.hash(plainText, {
    type: argon2.argon2id,
    memoryCost: 19456, // 19 MiB
    timeCost: 2,
    parallelism: 1,
  });
}

/**
 * Verifica se a senha confere com o hash Argon2id armazenado.
 */
export async function verifyPassword(hash: string, plainText: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plainText);
  } catch {
    return false;
  }
}

/**
 * Emite token JWT assinado com validade de 24 horas.
 */
export async function signSessionToken(payload: SessionPayload): Promise<string> {
  const key = getAuthSecretKey();
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(key);
}

/**
 * Valida token JWT e decodifica o payload da sessão.
 */
export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const key = getAuthSecretKey();
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
    });
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

/**
 * Aplica o cookie de sessão httpOnly na resposta.
 */
export async function setSessionCookie(payload: SessionPayload): Promise<string> {
  const token = await signSessionToken(payload);
  const cookieStore = cookies();
  cookieStore.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24, // 24 horas
  });
  return token;
}

/**
 * Obtém a sessão autenticada a partir do cookie ou do cabeçalho Authorization da requisição.
 */
export async function getSession(req?: NextRequest): Promise<SessionPayload | null> {
  if (req) {
    const authHeader = req.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const session = await verifySessionToken(token);
      if (session) return session;
    }
    const reqCookie = req.cookies.get(AUTH_COOKIE_NAME);
    if (reqCookie && reqCookie.value) {
      const session = await verifySessionToken(reqCookie.value);
      if (session) return session;
    }
  }

  try {
    const cookieStore = cookies();
    const tokenCookie = cookieStore.get(AUTH_COOKIE_NAME);
    if (!tokenCookie || !tokenCookie.value) {
      return null;
    }
    return verifySessionToken(tokenCookie.value);
  } catch {
    return null;
  }
}

/**
 * Remove o cookie de sessão autenticada.
 */
export async function clearSessionCookie(): Promise<void> {
  const cookieStore = cookies();
  cookieStore.set(AUTH_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}
