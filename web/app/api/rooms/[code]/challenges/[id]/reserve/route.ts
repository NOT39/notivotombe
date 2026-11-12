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
 * POST /api/rooms/[code]/challenges/[id]/reserve
 * Desativação de Reserva Prévia Isolada (BE-12).
 * As provações individuais são travadas automaticamente no ato da entrega da comprovação.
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

    return NextResponse.json(
      {
        error:
          'A reserva antecipada foi desativada. As provações individuais são travadas automaticamente no ato da entrega da comprovação.',
      },
      { status: 400 },
    );
  } catch (err: any) {
    console.error('[API Challenge Reserve POST Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao processar requisição de reserva.' },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/rooms/[code]/challenges/[id]/reserve
 * Libera a reserva de um desafio antes da submissão (pelo jogador titular ou admin).
 */
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: 'Sessão inválida ou não autenticada.' },
        { status: 401 },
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

      await client.query('BEGIN');

      const lockRes = await client.query(
        `SELECT user_id FROM challenge_locks WHERE challenge_id = $1 AND room_id = $2 FOR UPDATE`,
        [challengeId, room.id],
      );

      if (lockRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: 'Nenhuma reserva ativa encontrada para este desafio.' },
          { status: 404 },
        );
      }

      const userRes = await client.query(
        `SELECT role FROM room_users WHERE id = $1 AND room_id = $2`,
        [session.userId, room.id],
      );
      const isRoomAdmin = userRes.rows[0]?.role === 'admin';

      const lockOwner = lockRes.rows[0].user_id;
      if (!isRoomAdmin && lockOwner !== session.userId) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          {
            error:
              'Apenas o jogador titular da reserva ou o administrador pode cancelá-la.',
          },
          { status: 403 },
        );
      }

      await client.query(
        `DELETE FROM challenge_locks WHERE challenge_id = $1 AND room_id = $2`,
        [challengeId, room.id],
      );

      await client.query(
        `UPDATE challenges SET status = 'available' WHERE id = $1 AND status = 'locked'`,
        [challengeId],
      );

      await client.query('COMMIT');

      notifyRealtime(room.id, 'challenge:updated', {
        challengeId,
        action: 'reserve_released',
      }).catch(() => {});

      return NextResponse.json({
        message: 'Reserva do desafio liberada com sucesso.',
      });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Challenge Reserve DELETE Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao liberar reserva do desafio.' },
      { status: 500 },
    );
  }
}
