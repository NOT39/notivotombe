import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';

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
          FROM challenges c
          JOIN sections s ON s.id = c.section_id
     LEFT JOIN challenge_locks l ON l.challenge_id = c.id
         WHERE c.room_id = $1
      `;
      const queryParams: any[] = [room.id];

      if (sectionId) {
        query += ` AND c.section_id = $2`;
        queryParams.push(sectionId);
      }

      query += ` ORDER BY s.order_index ASC, c.created_at ASC`;

      const { rows } = await client.query(query, queryParams);

      return NextResponse.json({ challenges: rows });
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
    const session = await getSession();
    if (!session || session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Apenas o Administrador/Mestre pode decretar novos desafios.' },
        { status: 403 },
      );
    }

    const roomCode = params.code?.toUpperCase();
    const body = await req.json();
    const { sectionId, title, description, type, reward } = body;

    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    const trimmedDesc = typeof description === 'string' ? description.trim() : '';
    const trimmedReward = typeof reward === 'string' ? reward.trim() : '';
    const challengeType = type === 'collective' ? 'collective' : 'individual';

    if (!sectionId) {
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
        [sectionId, room.id],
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
        [room.id, sectionId, trimmedTitle, trimmedDesc, challengeType, trimmedReward],
      );

      return NextResponse.json({ challenge: rows[0] }, { status: 201 });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Challenges POST Error]:', err);
    return NextResponse.json({ error: 'Erro ao criar desafio.' }, { status: 500 });
  }
}
