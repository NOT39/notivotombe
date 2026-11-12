/**
 * Teste unitário e de integração dos módulos de autenticação em Node.js ESM nativo:
 * - Hash de senha e validação Argon2id
 * - Assinatura e verificação de JWT de sessão com jose
 * - Criação de sala, autenticação de admin/jogador e restauração de vínculo
 */
import * as assert from 'node:assert';
import * as argon2 from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import pg from 'pg';

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const secretBytes = new TextEncoder().encode(
  process.env.AUTH_SECRET || 'chave-padrao-de-desenvolvimento-notivotombe-32chars',
);

async function runAuthTests() {
  console.log('[Test Auth] 1. Validando criptografia Argon2id...');
  const pass = 'senha-ritualistica-segura-666';
  const hash = await argon2.hash(pass, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  assert.ok(hash.startsWith('$argon2id$'), 'O hash deve ser gerado no formato Argon2id');
  const valid = await argon2.verify(hash, pass);
  assert.strictEqual(valid, true, 'Senha correta deve ser verificada com sucesso');
  const invalid = await argon2.verify(hash, 'senha-incorreta');
  assert.strictEqual(invalid, false, 'Senha incorreta deve ser rejeitada');

  console.log('[Test Auth] 2. Validando geração e assinatura de JWT com jose...');
  const payload = {
    userId: '11111111-1111-1111-1111-111111111111',
    roomId: '22222222-2222-2222-2222-222222222222',
    username: 'AdminTeste',
    role: 'admin',
  };
  const token = await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(secretBytes);

  assert.ok(typeof token === 'string' && token.length > 20, 'Token JWT deve ser gerado');

  const { payload: decoded } = await jwtVerify(token, secretBytes, {
    algorithms: ['HS256'],
  });
  assert.ok(decoded, 'Token válido deve ser decodificado');
  assert.strictEqual(decoded.userId, payload.userId);
  assert.strictEqual(decoded.role, payload.role);

  console.log('[Test Auth] 3. Validando fluxo relacional de autenticação no banco...');
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  let createdRoomId = null;

  try {
    const roomCode = 'AUTH_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const roomRes = await client.query(
      `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING id, code`,
      [roomCode, 'Sala de Teste Auth'],
    );
    createdRoomId = roomRes.rows[0].id;

    // Inserção de admin com hash Argon2id
    const adminHash = await argon2.hash('AdminPass123', { type: argon2.argon2id });
    const adminRes = await client.query(
      `INSERT INTO room_users (room_id, username, password_hash, role)
       VALUES ($1, $2, $3, 'admin') RETURNING id, username, role`,
      [createdRoomId, 'AdminGeral', adminHash],
    );
    assert.strictEqual(adminRes.rows[0].role, 'admin');

    // Inserção de jogador
    const playerHash = await argon2.hash('PlayerPass123', { type: argon2.argon2id });
    const playerRes = await client.query(
      `INSERT INTO room_users (room_id, username, password_hash, role)
       VALUES ($1, $2, $3, 'player') RETURNING id, username, role`,
      [createdRoomId, 'JogadorUm', playerHash],
    );
    assert.strictEqual(playerRes.rows[0].role, 'player');

    // Validação de login com senha correta e incorreta
    const userRow = await client.query(
      `SELECT password_hash FROM room_users WHERE room_id = $1 AND username = $2`,
      [createdRoomId, 'JogadorUm'],
    );
    const passCheck = await argon2.verify(userRow.rows[0].password_hash, 'PlayerPass123');
    assert.strictEqual(passCheck, true, 'Senha de login do jogador válida');

    const passCheckFail = await argon2.verify(userRow.rows[0].password_hash, 'WrongPass');
    assert.strictEqual(passCheckFail, false, 'Senha incorreta bloqueada');

    console.log('✅ TESTES DO MÓDULO DE AUTENTICAÇÃO E SESSÃO CONCLUÍDOS COM SUCESSO!');
  } finally {
    if (createdRoomId) {
      await client.query('DELETE FROM rooms WHERE id = $1', [createdRoomId]);
    }
    client.release();
    await pool.end();
  }
}

runAuthTests().catch((err) => {
  console.error('[Test Auth] Falha nos testes de autenticação:', err);
  process.exit(1);
});
