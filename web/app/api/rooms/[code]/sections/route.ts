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

      const { rows } = await client.query(
        `SELECT id, room_id, title, order_index, created_at
           FROM sections
          WHERE room_id = $1
          ORDER BY order_index ASC, created_at ASC`,
        [room.id],
      );

      return NextResponse.json({ sections: rows });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Sections GET Error]:', err);
    return NextResponse.json({ error: 'Erro ao listar seções.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session || session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Apenas o Administrador/Mestre pode consagrar novas seções.' },
        { status: 403 },
      );
    }

    const roomCode = params.code?.toUpperCase();
    const body = await req.json();
    const { title, orderIndex } = body;

    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    if (!trimmedTitle || trimmedTitle.length < 2 || trimmedTitle.length > 120) {
      return NextResponse.json(
        { error: 'O título da seção deve conter entre 2 e 120 caracteres.' },
        { status: 400 },
      );
    }

    const order = typeof orderIndex === 'number' ? orderIndex : 0;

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
        `INSERT INTO sections (room_id, title, order_index)
         VALUES ($1, $2, $3)
         RETURNING id, room_id, title, order_index, created_at`,
        [room.id, trimmedTitle, order],
      );

      notifyRealtime(room.id, 'section:created', {
        section: rows[0],
      }).catch(() => {});

      return NextResponse.json({ section: rows[0] }, { status: 201 });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Sections POST Error]:', err);
    return NextResponse.json({ error: 'Erro ao criar seção.' }, { status: 500 });
  }
}
