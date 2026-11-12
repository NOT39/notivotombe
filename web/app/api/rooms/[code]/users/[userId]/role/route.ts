import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { notifyRealtime } from '@/lib/realtime-notify';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    code: string;
    userId: string;
  };
}

export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session || session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Apenas o Administrador/Mestre pode alterar papéis ou promover moderadores.' },
        { status: 403 },
      );
    }

    const roomCode = params.code?.toUpperCase();
    const targetUserId = params.userId;

    const body = await req.json();
    const { role } = body;

    if (role !== 'moderator' && role !== 'player') {
      return NextResponse.json(
        { error: 'Papel inválido. Permitido apenas promover para "moderator" ou retornar a "player".' },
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

      // Atualiza o papel do usuário na sala (não permite alterar o admin da sala)
      const userRes = await client.query(
        `UPDATE room_users
            SET role = $1
          WHERE id = $2 AND room_id = $3 AND role != 'admin'
          RETURNING id, room_id, username, role, status`,
        [role, targetUserId, room.id],
      );

      if (userRes.rows.length === 0) {
        return NextResponse.json(
          { error: 'Usuário não encontrado na câmara ou não elegível para alteração.' },
          { status: 404 },
        );
      }

      // Se promovido a moderador, revoga quaisquer travas atômicas ou submissões de jogador ativas
      if (role === 'moderator') {
        const locksRes = await client.query(
          `DELETE FROM challenge_locks WHERE user_id = $1 AND room_id = $2 RETURNING challenge_id`,
          [targetUserId, room.id],
        );
        for (const lock of locksRes.rows) {
          await client.query(
            `UPDATE challenges SET status = 'available' WHERE id = $1 AND status = 'locked'`,
            [lock.challenge_id],
          );
        }

        await client.query(
          `UPDATE submissions
              SET status = 'rejected',
                  rejection_reason = 'Promovido a Moderador/Carrasco - não participa de provações'
            WHERE user_id = $1 AND room_id = $2 AND status = 'pending'`,
          [targetUserId, room.id],
        );
      }

      notifyRealtime(room.id, role === 'moderator' ? 'member:promoted' : 'member:demoted', {
        userId: targetUserId,
        role,
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        user: userRes.rows[0],
      });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API User Role PATCH Error]:', err);
    return NextResponse.json({ error: 'Erro ao alterar papel do usuário.' }, { status: 500 });
  }
}
