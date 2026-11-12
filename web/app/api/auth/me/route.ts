import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getSession();

    if (!session || !session.userId || !session.roomId) {
      return NextResponse.json(
        { authenticated: false, user: null, room: null },
        { status: 401 },
      );
    }

    const client = await db.connect();
    try {
      // Valida se o usuário e sala continuam ativos no banco
      const res = await client.query(
        `SELECT u.id AS user_id, u.username, u.role, u.status,
                r.id AS room_id, r.code AS room_code, r.title AS room_title, r.expires_at
           FROM room_users u
           JOIN rooms r ON r.id = u.room_id
          WHERE u.id = $1 AND r.id = $2`,
        [session.userId, session.roomId],
      );

      if (res.rows.length === 0) {
        return NextResponse.json(
          { authenticated: false, error: 'Sessão inválida ou câmara expirada.' },
          { status: 401 },
        );
      }

      const row = res.rows[0];

      if (row.status === 'blocked') {
        return NextResponse.json(
          { authenticated: false, error: 'Usuário bloqueado nesta câmara.' },
          { status: 403 },
        );
      }

      return NextResponse.json({
        authenticated: true,
        user: {
          id: row.user_id,
          username: row.username,
          role: row.role,
        },
        room: {
          id: row.room_id,
          code: row.room_code,
          title: row.room_title,
          expiresAt: row.expires_at,
        },
      });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Auth Me Error]:', err);
    return NextResponse.json(
      { authenticated: false, error: 'Erro ao verificar sessão.' },
      { status: 500 },
    );
  }
}
