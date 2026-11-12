import { NextRequest, NextResponse } from 'next/server';
import path from 'node:path';
import fs from 'node:fs';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { getMediaDir } from '@/lib/media';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    code: string;
  };
}

/**
 * GET /api/rooms/[code]
 * Consulta status e integridade da câmara (RF-24 / RF-26 / FL-04).
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const roomCode = params.code?.toUpperCase();

    if (!roomCode) {
      return NextResponse.json(
        { error: 'Código da câmara é obrigatório.', exists: false, closed: true },
        { status: 400 },
      );
    }

    const client = await db.connect();
    try {
      const roomRes = await client.query(
        `SELECT id, code, title, expires_at, created_at FROM rooms WHERE code = $1`,
        [roomCode],
      );

      if (roomRes.rows.length === 0) {
        return NextResponse.json(
          {
            error: 'Câmara não encontrada ou já purgada das trevas.',
            exists: false,
            closed: true,
            expired: false,
          },
          { status: 404 },
        );
      }

      const room = roomRes.rows[0];
      const isExpired = new Date(room.expires_at).getTime() < Date.now();

      if (isExpired) {
        return NextResponse.json(
          {
            error: 'Câmara ritual expirada após ciclo de 24 horas.',
            exists: true,
            closed: true,
            expired: true,
            room: {
              id: room.id,
              code: room.code,
              title: room.title,
              expiresAt: room.expires_at,
            },
          },
          { status: 410 },
        );
      }

      return NextResponse.json({
        exists: true,
        closed: false,
        expired: false,
        room: {
          id: room.id,
          code: room.code,
          title: room.title,
          expiresAt: room.expires_at,
          createdAt: room.created_at,
        },
      });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Rooms GET Error]:', err);
    return NextResponse.json(
      { error: 'Erro interno ao consultar estado da câmara.' },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/rooms/[code]
 * Expurgo manual imediato da câmara pelo Mestre / Admin (D-06 / RF-24).
 */
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const roomCode = params.code?.toUpperCase();
    const session = await getSession(req);

    if (!session || session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Apenas o Mestre da Câmara pode ordenar o expurgo imediato.' },
        { status: 403 },
      );
    }

    const client = await db.connect();
    try {
      const roomRes = await client.query(
        `SELECT id, code FROM rooms WHERE code = $1`,
        [roomCode],
      );

      if (roomRes.rows.length === 0) {
        return NextResponse.json(
          { error: 'Câmara não encontrada ou já purgada.' },
          { status: 404 },
        );
      }

      const room = roomRes.rows[0];

      if (session.roomId !== room.id) {
        return NextResponse.json(
          { error: 'Você não possui autoridade para expurgar esta câmara.' },
          { status: 403 },
        );
      }

      // Deleta do banco de dados (cascade remove tudo: room_users, sections, challenges, submissions)
      await client.query(`DELETE FROM rooms WHERE id = $1`, [room.id]);

      // Remove pasta física de mídias no disco (D-06)
      try {
        const mediaDir = getMediaDir();
        const roomFolder = path.join(mediaDir, 'rooms', room.id);
        if (fs.existsSync(roomFolder)) {
          fs.rmSync(roomFolder, { recursive: true, force: true });
        }
      } catch (fileErr) {
        console.error('[API Rooms DELETE Media Error]:', fileErr);
      }

      return NextResponse.json({
        message: 'A câmara foi consumida pelas trevas e completamente purgada.',
        closed: true,
      });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Rooms DELETE Error]:', err);
    return NextResponse.json(
      { error: 'Erro ao executar o expurgo da câmara.' },
      { status: 500 },
    );
  }
}
