import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { notifyRealtime } from '@/lib/realtime-notify';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    code: string;
  };
}

export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const roomCode = params.code?.toUpperCase();
    const { searchParams } = new URL(req.url);
    const sectionId = searchParams.get('sectionId');
    const session = await getSession(req);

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
      if (new Date(room.expires_at).getTime() < Date.now()) {
        return NextResponse.json({ error: 'Câmara ritual expirada.' }, { status: 410 });
      }

      let query = `
        SELECT c.id, c.room_id, c.section_id, c.title, c.description, c.type, c.reward, c.status, c.created_at,
               s.title AS section_title,
               l.user_id AS locked_by_user_id
      `;
      const queryParams: any[] = [room.id];

      if (session?.userId) {
        queryParams.push(session.userId);
        query += `, (r.user_id IS NOT NULL) AS is_rejected
          FROM challenges c
          JOIN sections s ON s.id = c.section_id
     LEFT JOIN challenge_locks l ON l.challenge_id = c.id
     LEFT JOIN challenge_rejections r ON r.challenge_id = c.id AND r.user_id = $${queryParams.length}
        `;
      } else {
        query += `, FALSE AS is_rejected
          FROM challenges c
          JOIN sections s ON s.id = c.section_id
     LEFT JOIN challenge_locks l ON l.challenge_id = c.id
        `;
      }

      query += ` WHERE c.room_id = $1`;

      if (sectionId) {
        queryParams.push(sectionId);
        query += ` AND c.section_id = $${queryParams.length}`;
      }

      query += ` ORDER BY s.order_index ASC, c.created_at ASC`;

      const { rows } = await client.query(query, queryParams);

      const userStatus = {
        hasPendingSubmission: false,
        pendingChallengeId: null as string | null,
        activeLockedChallengeId: null as string | null,
      };

      let myApprovedSubmissions: any[] = [];

      if (session?.userId && session.roomId === room.id) {
        const userRoleRes = await client.query(
          `SELECT role FROM room_users WHERE id = $1 AND room_id = $2`,
          [session.userId, room.id],
        );
        const liveRole = userRoleRes.rows[0]?.role;

        // Apenas jogadores normais acumulam status de provação, travas atômicas e recompensas
        if (liveRole === 'player') {
          const pendingRes = await client.query(
            `SELECT challenge_id FROM submissions WHERE user_id = $1 AND room_id = $2 AND status = 'pending' LIMIT 1`,
            [session.userId, room.id],
          );
          if (pendingRes.rows.length > 0) {
            userStatus.hasPendingSubmission = true;
            userStatus.pendingChallengeId = pendingRes.rows[0].challenge_id;
          }

          const lockRes = await client.query(
            `SELECT challenge_id FROM challenge_locks WHERE user_id = $1 AND room_id = $2 LIMIT 1`,
            [session.userId, room.id],
          );
          if (lockRes.rows.length > 0) {
            userStatus.activeLockedChallengeId = lockRes.rows[0].challenge_id;
          }

          const approvedRes = await client.query(
            `SELECT s.id, s.challenge_id, s.proof_type, s.created_at,
                    c.title AS challenge_title, c.reward AS reward_decree
               FROM submissions s
               JOIN challenges c ON c.id = s.challenge_id
              WHERE s.user_id = $1 AND s.room_id = $2 AND s.status = 'approved'
              ORDER BY s.updated_at DESC`,
            [session.userId, room.id],
          );
          myApprovedSubmissions = approvedRes.rows;
        }
      }

      return NextResponse.json({ challenges: rows, userStatus, myApprovedSubmissions });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Challenges GET Error]:', err);
    return NextResponse.json({ error: 'Erro ao listar desafios.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session || session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Apenas o Administrador/Mestre pode decretar novos desafios.' },
        { status: 403 },
      );
    }

    const roomCode = params.code?.toUpperCase();
    const body = await req.json();
    const targetSectionId = body.sectionId || body.section_id;
    const { title, description, type, reward } = body;

    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    const trimmedDesc = typeof description === 'string' ? description.trim() : '';
    const trimmedReward = typeof reward === 'string' ? reward.trim() : '';
    const challengeType = type === 'collective' ? 'collective' : 'individual';

    if (!targetSectionId) {
      return NextResponse.json(
        { error: 'A seção de destino é obrigatória.' },
        { status: 400 },
      );
    }

    if (!trimmedTitle || trimmedTitle.length < 3 || trimmedTitle.length > 150) {
      return NextResponse.json(
        { error: 'O título do desafio deve conter entre 3 e 150 caracteres.' },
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

      // Valida se a seção existe nesta sala
      const secRes = await client.query(
        `SELECT id FROM sections WHERE id = $1 AND room_id = $2`,
        [targetSectionId, room.id],
      );

      if (secRes.rows.length === 0) {
        return NextResponse.json(
          { error: 'Seção não encontrada nesta câmara.' },
          { status: 404 },
        );
      }

      const { rows } = await client.query(
        `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'available')
         RETURNING id, room_id, section_id, title, description, type, reward, status, created_at`,
        [room.id, targetSectionId, trimmedTitle, trimmedDesc, challengeType, trimmedReward],
      );

      notifyRealtime(room.id, 'challenge:created', {
        challenge: rows[0],
      }).catch(() => {});

      return NextResponse.json({ challenge: rows[0] }, { status: 201 });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Challenges POST Error]:', err);
    return NextResponse.json({ error: 'Erro ao criar desafio.' }, { status: 500 });
  }
}
