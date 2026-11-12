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
 * GET /api/rooms/[code]/submissions/pending
 * Fila de moderação: lista submissões pendentes de avaliação na câmara.
 * Acesso restrito a 'admin' e 'moderator'.
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: 'Sessão inválida ou não autenticada.' },
        { status: 401 },
      );
    }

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
      if (session.roomId !== room.id) {
        return NextResponse.json(
          { error: 'Não tens autoridade nesta câmara.' },
          { status: 403 },
        );
      }

      // Validação do papel real no banco de dados (admin ou moderator)
      const userRes = await client.query(
        `SELECT role, status FROM room_users WHERE id = $1 AND room_id = $2`,
        [session.userId, room.id],
      );

      if (userRes.rows.length === 0) {
        return NextResponse.json(
          { error: 'Membro não encontrado nesta câmara.' },
          { status: 403 },
        );
      }

      const liveRole = userRes.rows[0].role;
      if (liveRole !== 'admin' && liveRole !== 'moderator') {
        return NextResponse.json(
          { error: 'Apenas Administradores e Moderadores podem visualizar a fila de moderação.' },
          { status: 403 },
        );
      }

      if (new Date(room.expires_at).getTime() < Date.now()) {
        return NextResponse.json({ error: 'Câmara ritual expirada.' }, { status: 410 });
      }

      const { rows } = await client.query(
        `SELECT s.id, s.room_id, s.challenge_id, s.user_id, s.proof_type, s.media_path,
                s.description, s.status, s.created_at, s.updated_at,
                u.username, u.role AS user_role,
                c.title AS challenge_title, c.type AS challenge_type, c.reward AS challenge_reward,
                sec.title AS section_title
           FROM submissions s
           JOIN room_users u ON u.id = s.user_id
           JOIN challenges c ON c.id = s.challenge_id
           JOIN sections sec ON sec.id = c.section_id
          WHERE s.room_id = $1 AND s.status = 'pending'
          ORDER BY s.created_at ASC`,
        [room.id],
      );

      return NextResponse.json({ submissions: rows });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Submissions Pending GET Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao carregar fila de moderação.' },
      { status: 500 },
    );
  }
}
