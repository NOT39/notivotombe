import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import type { ProofType } from '@/types/database';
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
 * GET /api/rooms/[code]/challenges/[id]/submissions
 * Lista as submissões/provas enviadas para este desafio na câmara.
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

      const { rows } = await client.query(
        `SELECT s.id, s.room_id, s.challenge_id, s.user_id, s.proof_type, s.media_path,
                s.description, s.status, s.rejection_reason, s.created_at, s.updated_at,
                u.username, u.role AS user_role,
                reviewer.username AS reviewer_username
           FROM submissions s
           JOIN room_users u ON u.id = s.user_id
      LEFT JOIN room_users reviewer ON reviewer.id = s.reviewed_by
          WHERE s.challenge_id = $1 AND s.room_id = $2
          ORDER BY s.created_at DESC`,
        [challengeId, room.id],
      );

      return NextResponse.json({ submissions: rows });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Submissions GET Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao listar submissões do desafio.' },
      { status: 500 },
    );
  }
}

/**
 * POST /api/rooms/[code]/challenges/[id]/submissions
 * Criação de submissão/comprovação de desafio (RF-17 / FL-03)
 * Modos de prova: 'media' (requer mediaPath) ou 'in_person' (presencial).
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

    const body = await req.json();
    const { proofType, mediaPath, description } = body;

    const validProofType: ProofType =
      proofType === 'in_person' ? 'in_person' : 'media';

    const trimmedMedia = typeof mediaPath === 'string' ? mediaPath.trim() : '';
    const trimmedDesc =
      typeof description === 'string' ? description.trim().slice(0, 500) : null;

    if (validProofType === 'media' && trimmedMedia.length === 0) {
      return NextResponse.json(
        {
          error:
            'O envio do caminho da mídia é obrigatório para comprovações do tipo "media".',
        },
        { status: 400 },
      );
    }

    const client = await db.connect();
    try {
      // 1. Validação da câmara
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

      // Regra FE-09: Apenas jogadores podem submeter comprovações de desafios
      // Consulta papel real no banco para garantir que moderadores e administradores nunca enviem comprovações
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
              'Apenas iniciados (jogadores) podem submeter comprovações de provações. Moderadores e Mestres atuam exclusivamente na avaliação.',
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

      // 3. Regra RF-18: Jogador só pode ter uma submissão pendente de moderação por vez
      const pendingSubRes = await client.query(
        `SELECT id FROM submissions
          WHERE user_id = $1 AND room_id = $2 AND status = 'pending'`,
        [session.userId, room.id],
      );

      if (pendingSubRes.rows.length > 0) {
        return NextResponse.json(
          {
            error:
              'Você já possui uma submissão pendente aguardando julgamento (RF-18).',
          },
          { status: 409 },
        );
      }

      // 3. Transação atômica de verificação e criação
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

      // Se for desafio individual, valida ou assegura a posse da trava atômica (BE-12 / D-02)
      if (challenge.type === 'individual') {
        const lockRes = await client.query(
          `SELECT user_id FROM challenge_locks WHERE challenge_id = $1 FOR UPDATE`,
          [challengeId],
        );

        const pendingOtherRes = await client.query(
          `SELECT user_id FROM submissions
            WHERE challenge_id = $1 AND status = 'pending' AND user_id != $2 FOR UPDATE`,
          [challengeId, session.userId],
        );

        const isLockedByOther =
          lockRes.rows.length > 0 && lockRes.rows[0].user_id !== session.userId;
        const hasPendingOther = pendingOtherRes.rows.length > 0;

        if (isLockedByOther || hasPendingOther) {
          await client.query('ROLLBACK');
          return NextResponse.json(
            {
              error:
                'Este desafio individual já possui uma comprovação em análise por outro iniciado.',
            },
            { status: 409 },
          );
        }

        try {
          if (lockRes.rows.length === 0) {
            // Trava atômica obtida no momento da submissão
            await client.query(
              `INSERT INTO challenge_locks (challenge_id, user_id, room_id, locked_at)
               VALUES ($1, $2, $3, NOW())`,
              [challengeId, session.userId, room.id],
            );
          } else {
            // O próprio usuário já detinha o lock: atualiza timestamp
            await client.query(
              `UPDATE challenge_locks SET locked_at = NOW()
                WHERE challenge_id = $1 AND user_id = $2`,
              [challengeId, session.userId],
            );
          }

          await client.query(
            `UPDATE challenges SET status = 'locked' WHERE id = $1`,
            [challengeId],
          );
        } catch (err: any) {
          await client.query('ROLLBACK');
          if (err.code === '23505') {
            return NextResponse.json(
              {
                error:
                  'Este desafio individual já possui uma comprovação em análise por outro iniciado.',
              },
              { status: 409 },
            );
          }
          throw err;
        }
      }

      // 4. Inserção da submissão com status 'pending'
      const insertSubRes = await client.query(
        `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending')
         RETURNING id, room_id, challenge_id, user_id, proof_type, media_path, description, status, created_at, updated_at`,
        [
          room.id,
          challengeId,
          session.userId,
          validProofType,
          validProofType === 'media' ? trimmedMedia : null,
          trimmedDesc,
        ],
      );

      await client.query('COMMIT');

      notifyRealtime(room.id, 'submission:created', {
        challengeId,
        submissionId: insertSubRes.rows[0].id,
        userId: session.userId,
      }).catch(() => {});

      if (challenge.type === 'individual') {
        notifyRealtime(room.id, 'challenge:updated', {
          challengeId,
          status: 'locked',
          action: 'locked_by_submission',
          userId: session.userId,
        }).catch(() => {});
      }

      return NextResponse.json(
        {
          message: 'Comprovação submetida com sucesso à moderação.',
          submission: insertSubRes.rows[0],
        },
        { status: 201 },
      );
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Submissions POST Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao registrar submissão de prova.' },
      { status: 500 },
    );
  }
}
