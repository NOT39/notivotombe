import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { hashPassword, setSessionCookie } from '@/lib/auth';

/**
 * Gera código de sala curto com caracteres seguros sem ambiguidade (sem 0, O, 1, I).
 */
function generateRoomCode(length = 6): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { title, adminUsername, adminPassword } = body;

    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    const trimmedUsername = typeof adminUsername === 'string' ? adminUsername.trim() : '';
    const trimmedPassword = typeof adminPassword === 'string' ? adminPassword.trim() : '';

    if (!trimmedTitle || trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      return NextResponse.json(
        { error: 'O título da sala deve conter entre 3 e 120 caracteres.' },
        { status: 400 },
      );
    }

    if (!trimmedUsername || trimmedUsername.length < 2 || trimmedUsername.length > 50) {
      return NextResponse.json(
        { error: 'O nome do administrador deve conter entre 2 e 50 caracteres.' },
        { status: 400 },
      );
    }

    if (!trimmedPassword || trimmedPassword.length < 4) {
      return NextResponse.json(
        { error: 'A senha do administrador deve conter no mínimo 4 caracteres.' },
        { status: 400 },
      );
    }

    const client = await db.connect();
    try {
      await client.query('BEGIN');

      // Tenta gerar um código único (até 5 tentativas)
      let roomCode = '';
      let room = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidateCode = generateRoomCode();
        try {
          const roomRes = await client.query(
            `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING *`,
            [candidateCode, trimmedTitle],
          );
          room = roomRes.rows[0];
          roomCode = candidateCode;
          break;
        } catch (err: any) {
          if (err.code === '23505') continue; // Código colidiu, tenta novamente
          throw err;
        }
      }

      if (!room) {
        throw new Error('Não foi possível gerar um código único para a sala.');
      }

      // Hash de senha seguro com Argon2id
      const passwordHash = await hashPassword(trimmedPassword);

      // Criação do usuário administrador
      const userRes = await client.query(
        `INSERT INTO room_users (room_id, username, password_hash, role, status)
         VALUES ($1, $2, $3, 'admin', 'active')
         RETURNING id, room_id, username, role, status, created_at`,
        [room.id, trimmedUsername, passwordHash],
      );
      const user = userRes.rows[0];

      await client.query('COMMIT');

      // Aplica cookie de sessão httpOnly
      await setSessionCookie({
        userId: user.id,
        roomId: room.id,
        username: user.username,
        role: user.role,
      });

      return NextResponse.json(
        {
          success: true,
          room: {
            id: room.id,
            code: room.code,
            title: room.title,
            expiresAt: room.expires_at,
          },
          user: {
            id: user.id,
            username: user.username,
            role: user.role,
          },
        },
        { status: 201 },
      );
    } catch (dbErr) {
      await client.query('ROLLBACK');
      throw dbErr;
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Create Room Error]:', err);
    return NextResponse.json(
      { error: err.message || 'Erro interno ao criar sala ritual.' },
      { status: 500 },
    );
  }
}
