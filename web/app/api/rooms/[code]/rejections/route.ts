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
 * GET /api/rooms/[code]/rejections
 * Lista participantes atualmente bloqueados por reprovação em desafios na câmara (D-03/D-07).
 * Acesso ESTRITAMENTE EXCLUSIVO ao Administrador (Moderador não tem acesso a esta rota).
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

    // Regra D-03: Apenas o Administrador/Mestre pode auditar e gerenciar liberações
    if (session.role !== 'admin') {
      return NextResponse.json(
        {
          error:
            'Apenas o Administrador/Mestre da câmara possui autoridade para visualizar e gerenciar bloqueios (D-03).',
        },
        { status: 403 },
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

      if (new Date(room.expires_at).getTime() < Date.now()) {
        return NextResponse.json({ error: 'Câmara ritual expirada.' }, { status: 410 });
      }

      const { rows } = await client.query(
        `SELECT r.challenge_id, r.user_id, r.room_id, r.rejected_at,
                u.username, u.role AS user_role,
                c.title AS challenge_title, c.type AS challenge_type,
                sec.title AS section_title
           FROM challenge_rejections r
           JOIN room_users u ON u.id = r.user_id
           JOIN challenges c ON c.id = r.challenge_id
           JOIN sections sec ON sec.id = c.section_id
          WHERE r.room_id = $1
          ORDER BY r.rejected_at DESC`,
        [room.id],
      );

      return NextResponse.json({ rejections: rows });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Rejections GET Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao carregar lista de bloqueios da câmara.' },
      { status: 500 },
    );
  }
}
