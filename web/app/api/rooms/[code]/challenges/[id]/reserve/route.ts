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
 * Reserva atômica de desafio individual (D-02) e verificação de concorrência.
 * Para desafios coletivos, valida disponibilidade sem criar trava exclusiva.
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

      // Regra FE-09: Apenas jogadores podem reservar ou disputar provações
      // Consulta papel real no banco para garantir que moderadores e administradores nunca disputem desafios
      const userRes = await client.query(
        `SELECT role, status FROM room_users WHERE id = $1 AND room_id = $2`,
        [session.userId, room.id],
      );

      if (userRes.rows.length === 0) {
        return NextResponse.json(
          { error: 'Membro não encontrado nesta câmara ritual.' },
          { status: 403 },
        );
      }

      const liveRole = userRes.rows[0].role;
      if (liveRole !== 'player') {
        return NextResponse.json(
          {
            error:
              'Apenas iniciados (jogadores) podem reservar ou disputar provações. Moderadores e Mestres atuam exclusivamente na regência e avaliação.',
          },
          { status: 403 },
        );
      }

      // 2. Regra D-03 / D-07: Usuário rejeitado fica bloqueado até liberação pelo Admin
      const rejectionCheck = await client.query(
        `SELECT 1 FROM challenge_rejections WHERE challenge_id = $1 AND user_id = $2`,
        [challengeId, session.userId],
      );

      if (rejectionCheck.rows.length > 0) {
        return NextResponse.json(
          {
            error:
              'Você foi rejeitado neste desafio e seu acesso está bloqueado nesta câmara até liberação pelo Administrador (D-03/D-07).',
          },
          { status: 403 },
        );
      }

      // 3. Regra RF-18: Jogador só pode ter uma requisição/submissão pendente por vez
      const pendingSubRes = await client.query(
        `SELECT id, challenge_id FROM submissions
          WHERE user_id = $1 AND room_id = $2 AND status = 'pending'`,
        [session.userId, room.id],
      );

      if (pendingSubRes.rows.length > 0) {
        return NextResponse.json(
          {
            error:
              'Você já possui uma submissão pendente de moderação nesta câmara (RF-18).',
          },
          { status: 409 },
        );
      }

      // Verifica se o usuário já tem outro desafio individual bloqueado
      const existingLockRes = await client.query(
        `SELECT challenge_id FROM challenge_locks WHERE user_id = $1 AND room_id = $2`,
        [session.userId, room.id],
      );

      if (existingLockRes.rows.length > 0) {
        const currentLockedId = existingLockRes.rows[0].challenge_id;
        if (currentLockedId !== challengeId) {
          return NextResponse.json(
            {
              error:
                'Você já possui outro desafio individual reservado nesta câmara (RF-18).',
            },
            { status: 409 },
          );
        }
        return NextResponse.json(
          {
            message: 'Desafio já reservado por você.',
            challengeId,
            reserved: true,
          },
          { status: 200 },
        );
      }

      // 3. Transação atômica de reserva
      await client.query('BEGIN');

      const chalRes = await client.query(
        `SELECT id, room_id, type, status FROM challenges
          WHERE id = $1 AND room_id = $2 FOR UPDATE`,
        [challengeId, room.id],
      );

      if (chalRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: 'Desafio não encontrado nesta câmara.' },
          { status: 404 },
        );
      }

      const challenge = chalRes.rows[0];

      if (challenge.status === 'completed') {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: 'Desafio já foi consagrado e concluído.' },
          { status: 400 },
        );
      }

      // Desafio Coletivo: sem trava exclusiva (D-02)
      if (challenge.type === 'collective') {
        await client.query('COMMIT');
        return NextResponse.json(
          {
            message: 'Desafio coletivo disponível para submissão.',
            challengeId: challenge.id,
            type: 'collective',
          },
          { status: 200 },
        );
      }

      // Desafio Individual: Trava atômica exclusiva (D-02)
      const lockCheckRes = await client.query(
        `SELECT user_id, locked_at FROM challenge_locks WHERE challenge_id = $1 FOR UPDATE`,
        [challengeId],
      );

      if (lockCheckRes.rows.length > 0) {
        await client.query('ROLLBACK');
        const lockOwner = lockCheckRes.rows[0].user_id;
        if (lockOwner === session.userId) {
          return NextResponse.json(
            {
              message: 'Desafio já reservado por você.',
              challengeId,
              reserved: true,
            },
            { status: 200 },
          );
        }
        return NextResponse.json(
          { error: 'Desafio já reservado por outro jogador.' },
          { status: 409 },
        );
      }

      try {
        const insertLockRes = await client.query(
          `INSERT INTO challenge_locks (challenge_id, user_id, room_id, locked_at)
           VALUES ($1, $2, $3, NOW())
           RETURNING challenge_id, user_id, room_id, locked_at`,
          [challengeId, session.userId, room.id],
        );

        await client.query(
          `UPDATE challenges SET status = 'locked' WHERE id = $1`,
          [challengeId],
        );

        await client.query('COMMIT');

        notifyRealtime(room.id, 'challenge:updated', {
          challengeId,
          type: 'individual',
          action: 'reserved',
        }).catch(() => {});

        return NextResponse.json(
          {
            message: 'Desafio individual reservado com sucesso.',
            lock: insertLockRes.rows[0],
            type: 'individual',
          },
          { status: 201 },
        );
      } catch (err: any) {
        await client.query('ROLLBACK');
        if (err.code === '23505') {
          return NextResponse.json(
            { error: 'Desafio já reservado por outro jogador.' },
            { status: 409 },
          );
        }
        throw err;
      }
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Challenge Reserve POST Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao processar reserva do desafio.' },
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
