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
 * POST /api/rooms/[code]/submissions/[id]/judge
 * Julgamento de submissões pendentes por 'admin' ou 'moderator'.
 * - 'approve': aprova submissão, conclui desafio individual e remove a trava.
 * - 'reject': rejeita submissão, libera a trava do desafio para a sala e bloqueia
 *   o participante neste desafio até liberação pelo Admin (D-03 / D-07).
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
    const submissionId = params.id;

    if (!submissionId || !UUID_REGEX.test(submissionId)) {
      return NextResponse.json(
        { error: 'Identificador de submissão inválido.' },
        { status: 400 },
      );
    }

    const body = await req.json();
    const { action, rejectionReason } = body;

    if (action !== 'approve' && action !== 'reject') {
      return NextResponse.json(
        { error: 'Ação inválida. Escolha "approve" ou "reject".' },
        { status: 400 },
      );
    }

    const trimmedReason =
      typeof rejectionReason === 'string' ? rejectionReason.trim().slice(0, 300) : null;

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

      // Validação do papel real no banco (admin ou moderator)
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
          { error: 'Apenas Administradores e Moderadores têm autoridade para julgar submissões.' },
          { status: 403 },
        );
      }

      // 2. Transação atômica de julgamento
      await client.query('BEGIN');

      const subRes = await client.query(
        `SELECT id, room_id, challenge_id, user_id, status FROM submissions
          WHERE id = $1 AND room_id = $2 FOR UPDATE`,
        [submissionId, room.id],
      );

      if (subRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: 'Submissão não encontrada nesta câmara.' },
          { status: 404 },
        );
      }

      const submission = subRes.rows[0];
      if (submission.status !== 'pending') {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: `Esta submissão já foi julgada anteriormente com status "${submission.status}".` },
          { status: 400 },
        );
      }

      const chalRes = await client.query(
        `SELECT id, type, status FROM challenges WHERE id = $1 AND room_id = $2 FOR UPDATE`,
        [submission.challenge_id, room.id],
      );

      if (chalRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: 'Desafio associado não encontrado.' },
          { status: 404 },
        );
      }

      const challenge = chalRes.rows[0];

      if (action === 'approve') {
        // Atualiza submissão para approved
        await client.query(
          `UPDATE submissions
              SET status = 'approved', reviewed_by = $1, rejection_reason = NULL, updated_at = NOW()
            WHERE id = $2`,
          [session.userId, submission.id],
        );

        // Remove a trava de reserva
        await client.query(
          `DELETE FROM challenge_locks WHERE challenge_id = $1`,
          [challenge.id],
        );

        // Se for desafio individual, consagra e marca como completed (D-02)
        if (challenge.type === 'individual') {
          await client.query(
            `UPDATE challenges SET status = 'completed' WHERE id = $1`,
            [challenge.id],
          );
        } else {
          // Desafios coletivos permanecem disponíveis para novos participantes
          await client.query(
            `UPDATE challenges SET status = 'available' WHERE id = $1`,
            [challenge.id],
          );
        }

        await client.query('COMMIT');

        notifyRealtime(room.id, 'submission:reviewed', {
          submissionId: submission.id,
          challengeId: challenge.id,
          action: 'approve',
          status: 'approved',
        }).catch(() => {});

        return NextResponse.json({
          message: 'Submissão aprovada com sucesso.',
          status: 'approved',
          challengeStatus: challenge.type === 'individual' ? 'completed' : 'available',
        });
      } else {
        // action === 'reject'
        await client.query(
          `UPDATE submissions
              SET status = 'rejected', reviewed_by = $1, rejection_reason = $2, updated_at = NOW()
            WHERE id = $3`,
          [session.userId, trimmedReason, submission.id],
        );

        // Remove a trava de reserva para que outros participantes possam tentar o desafio (BE-12 / D-02)
        await client.query(
          `DELETE FROM challenge_locks WHERE challenge_id = $1`,
          [challenge.id],
        );

        // Se for desafio individual, retorna incondicionalmente para 'available' liberando a câmara
        if (challenge.type === 'individual') {
          await client.query(
            `UPDATE challenges SET status = 'available' WHERE id = $1`,
            [challenge.id],
          );
        }

        // Regra D-03 / D-07: Insere bloqueio do participante reprovado neste desafio na sala
        await client.query(
          `INSERT INTO challenge_rejections (challenge_id, user_id, room_id, rejected_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (challenge_id, user_id) DO UPDATE SET rejected_at = NOW()`,
          [challenge.id, submission.user_id, room.id],
        );

        await client.query('COMMIT');

        notifyRealtime(room.id, 'submission:reviewed', {
          submissionId: submission.id,
          challengeId: challenge.id,
          action: 'reject',
          status: 'rejected',
        }).catch(() => {});

        if (challenge.type === 'individual') {
          notifyRealtime(room.id, 'challenge:updated', {
            challengeId: challenge.id,
            status: 'available',
            action: 'released',
          }).catch(() => {});
        }

        return NextResponse.json({
          message:
            'Submissão rejeitada. O participante foi bloqueado neste desafio até liberação pelo Administrador.',
          status: 'rejected',
          blockedUserId: submission.user_id,
        });
      }
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Submission Judge POST Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao processar julgamento da submissão.' },
      { status: 500 },
    );
  }
}
