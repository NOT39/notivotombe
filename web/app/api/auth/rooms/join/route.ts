import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { hashPassword, verifyPassword, setSessionCookie } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { roomCode, username, password } = body;

    const trimmedCode = typeof roomCode === 'string' ? roomCode.trim().toUpperCase() : '';
    const trimmedUsername = typeof username === 'string' ? username.trim() : '';
    const trimmedPassword = typeof password === 'string' ? password.trim() : '';

    if (!trimmedCode) {
      return NextResponse.json(
        { error: 'O código da sala é obrigatório.' },
        { status: 400 },
      );
    }

    if (!trimmedUsername || trimmedUsername.length < 2 || trimmedUsername.length > 50) {
      return NextResponse.json(
        { error: 'O nome do jogador deve conter entre 2 e 50 caracteres.' },
        { status: 400 },
      );
    }

    if (!trimmedPassword || trimmedPassword.length < 4) {
      return NextResponse.json(
        { error: 'A senha do jogador deve conter no mínimo 4 caracteres.' },
        { status: 400 },
      );
    }

    const client = await db.connect();
    try {
      // 1. Busca a sala pelo código
      const roomRes = await client.query(
        `SELECT id, code, title, expires_at FROM rooms WHERE code = $1`,
        [trimmedCode],
      );

      if (roomRes.rows.length === 0) {
        return NextResponse.json(
          { error: 'Câmara não encontrada com este código de convite.' },
          { status: 404 },
        );
      }

      const room = roomRes.rows[0];

      // Verifica expiração da sala
      if (new Date(room.expires_at).getTime() < Date.now()) {
        return NextResponse.json(
          { error: 'Esta câmara ritual expirou e foi consumida pelas trevas.' },
          { status: 410 },
        );
      }

      // 2. Busca usuário existente na sala (case-insensitive)
      const userRes = await client.query(
        `SELECT id, room_id, username, password_hash, role, status
           FROM room_users
          WHERE room_id = $1 AND LOWER(username) = LOWER($2)`,
        [room.id, trimmedUsername],
      );

      let user = null;

      if (userRes.rows.length > 0) {
        user = userRes.rows[0];

        if (user.status === 'blocked') {
          return NextResponse.json(
            { error: 'Foste bloqueado nesta câmara por julgamento dos carrascos.' },
            { status: 403 },
          );
        }

        // Valida senha se cadastrada
        if (user.password_hash) {
          const isValid = await verifyPassword(user.password_hash, trimmedPassword);
          if (!isValid) {
            return NextResponse.json(
              { error: 'Credenciais inválidas. Senha incorreta para este iniciado.' },
              { status: 401 },
            );
          }
        }

        // Atualiza last_seen_at
        await client.query(
          `UPDATE room_users SET last_seen_at = NOW() WHERE id = $1`,
          [user.id],
        );
      } else {
        // Usuário novo entrando na sala: cria credencial
        const passwordHash = await hashPassword(trimmedPassword);
        const insertRes = await client.query(
          `INSERT INTO room_users (room_id, username, password_hash, role, status)
           VALUES ($1, $2, $3, 'player', 'active')
           RETURNING id, room_id, username, role, status`,
          [room.id, trimmedUsername, passwordHash],
        );
        user = insertRes.rows[0];
      }

      // Aplica cookie de sessão httpOnly
      await setSessionCookie({
        userId: user.id,
        roomId: room.id,
        username: user.username,
        role: user.role,
      });

      return NextResponse.json({
        success: true,
        room: {
          id: room.id,
          code: room.code,
          title: room.title,
        },
        user: {
          id: user.id,
          username: user.username,
          role: user.role,
        },
      });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('[API Join Room Error]:', err);
    return NextResponse.json(
      { error: err.message || 'Erro interno ao entrar na câmara.' },
      { status: 500 },
    );
  }
}
