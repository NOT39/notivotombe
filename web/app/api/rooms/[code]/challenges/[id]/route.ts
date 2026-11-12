import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { notifyRealtime } from '@/lib/realtime-notify';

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
 * DELETE /api/rooms/[code]/challenges/[id]
 * Exclusão de desafio pelo Administrador da câmara.
 */
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session || session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Apenas o Administrador/Mestre pode remover desafios.' },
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

      const delRes = await client.query(
        `DELETE FROM challenges WHERE id = $1 AND room_id = $2 RETURNING id`,
        [challengeId, room.id],
      );

      if (delRes.rows.length === 0) {
        return NextResponse.json(
          { error: 'Desafio não encontrado para remoção.' },
          { status: 404 },
        );
      }

      notifyRealtime(room.id, 'challenge:updated', {
        challengeId,
        action: 'deleted',
      }).catch(() => {});

      return NextResponse.json({ message: 'Desafio removido com sucesso.' });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Challenge DELETE Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao excluir desafio.' },
      { status: 500 },
    );
  }
}
