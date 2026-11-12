import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    code: string;
  };
}

/**
 * GET /api/rooms/[code]/users
 * Lista todos os participantes vinculados à câmara (Mestre, Moderadores, Jogadores).
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const roomCode = params.code?.toUpperCase();

    const client = await db.connect();
    try {
      const roomRes = await client.query(
        `SELECT id, expires_at FROM rooms WHERE code = $1`,
        [roomCode],
      );

      if (roomRes.rows.length === 0) {
        return NextResponse.json({ error: 'Câmara não encontrada.' }, { status: 404 });
      }

      const room = roomRes.rows[0];

      const { rows } = await client.query(
        `SELECT id, username, role, status, created_at, last_seen_at
           FROM room_users
          WHERE room_id = $1
          ORDER BY
            CASE role
              WHEN 'admin' THEN 1
              WHEN 'moderator' THEN 2
              WHEN 'player' THEN 3
              ELSE 4
            END,
            created_at ASC`,
        [room.id],
      );

      return NextResponse.json({ users: rows });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Room Users GET Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao buscar participantes da câmara.' },
      { status: 500 },
    );
  }
}
