import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface RouteParams {
  params: {
    code: string;
    id: string;
  };
}

/**
 * POST /api/rooms/[code]/challenges/[id]/unlock-user
 * Liberação de participante bloqueado por rejeição anterior (Regra D-03).
 * Acesso ESTRITAMENTE EXCLUSIVO ao Administrador/Mestre (Moderador NÃO pode liberar).
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: 'Sessão inválida ou não autenticada.' },
        { status: 401 },
      );
    }

    // Regra D-03: Apenas o Administrador tem poder de clemência / desbloqueio
    if (session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Apenas o Administrador/Mestre da câmara pode liberar participantes bloqueados (D-03).' },
        { status: 403 },
      );
    }

    const roomCode = params.code?.toUpperCase();
    const challengeId = params.id;

    if (!challengeId || !UUID_REGEX.test(challengeId)) {
      return NextResponse.json(
        { error: 'Identificador de desafio inválido.' },
        { status: 400 },
      );
    }

    const body = await req.json();
    const { userId } = body;

    if (!userId || !UUID_REGEX.test(userId)) {
      return NextResponse.json(
        { error: 'Identificador de participante (userId) inválido.' },
        { status: 400 },
      );
    }

    const client = await db.connect();
    try {
      // 1. Validação de Câmara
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

      // 2. Validação do Desafio na câmara
      const chalRes = await client.query(
        `SELECT id FROM challenges WHERE id = $1 AND room_id = $2`,
        [challengeId, room.id],
      );

      if (chalRes.rows.length === 0) {
        return NextResponse.json(
          { error: 'Desafio não encontrado nesta câmara.' },
          { status: 404 },
        );
      }

      // 3. Remoção do bloqueio de rejeição
      const deleteRes = await client.query(
        `DELETE FROM challenge_rejections
          WHERE challenge_id = $1 AND user_id = $2 AND room_id = $3
        RETURNING challenge_id, user_id`,
        [challengeId, userId, room.id],
      );

      if (deleteRes.rows.length === 0) {
        return NextResponse.json(
          {
            message: 'O participante não possuía bloqueio ativo neste desafio.',
            unblocked: false,
          },
          { status: 200 },
        );
      }

      return NextResponse.json(
        {
          message: 'Participante liberado com sucesso pelo Administrador para tentar o desafio novamente.',
          unblocked: true,
          userId,
          challengeId,
        },
        { status: 200 },
      );
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Challenge Unlock User POST Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao liberar participante bloqueado.' },
      { status: 500 },
    );
  }
}
