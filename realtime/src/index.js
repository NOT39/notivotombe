/**
 * Servidor Realtime Notivotombe com Socket.IO
 * - Autenticação rigorosa de sockets via JWT assinado com AUTH_SECRET (cookie ou auth token)
 * - Verificação de integridade no PostgreSQL
 * - Gestão de salas isoladas (socket.join(roomId)) e presença em memória
 * - Emissão de eventos: room:presence, player:joined, player:left
 */
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { jwtVerify } from 'jose';
import cookie from 'cookie';
import pg from 'pg';

const PORT = Number(process.env.PORT) || 3001;
const AUTH_COOKIE_NAME = 'notivotombe_session';

function getAuthSecretKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('AUTH_SECRET deve conter pelo menos 32 caracteres em produção.');
    }
    return new TextEncoder().encode('chave-padrao-de-desenvolvimento-notivotombe-32chars');
  }
  return new TextEncoder().encode(secret);
}

const roomPresence = new Map();

export function createRealtimeServer(customDatabaseUrl) {
  const dbUrl =
    customDatabaseUrl ||
    process.env.DATABASE_URL ||
    'postgres://notivotombe:altere_esta_senha_para_algo_seguro_e_longo@db:5432/notivotombe';

  const pool = new pg.Pool({
    connectionString: dbUrl,
    max: 5,
    idleTimeoutMillis: 30000,
  });
  const httpServer = createServer((req, res) => {
    // Healthcheck endpoint para o container realtime
    if (req.url === '/health' || req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', uptime: process.uptime() }));
      return;
    }

    // Endpoint interno de broadcast para sincronização atômica em tempo real
    if (req.method === 'POST' && (req.url === '/broadcast' || req.url === '/api/broadcast')) {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const { roomId, event, payload } = parsed;
          if (roomId) {
            const eventName = event || 'room:state_update';
            if (event && event !== 'room:state_update') {
              io.to(roomId).emit(event, payload || {});
            }
            io.to(roomId).emit('room:state_update', {
              type: eventName,
              roomId,
              payload: payload || {},
              timestamp: new Date().toISOString(),
            });
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        } catch (e) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Payload de broadcast inválido' }));
        }
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  const io = new Server(httpServer, {
    cors: {
      origin: '*',
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Middleware de Autenticação do Socket.IO
  io.use(async (socket, next) => {
    try {
      let token = socket.handshake.auth?.token;

      // Se não enviado explicitamente em auth.token, busca nos cookies da requisição
      if (!token && socket.handshake.headers?.cookie) {
        const parsedCookies = cookie.parse(socket.handshake.headers.cookie);
        token = parsedCookies[AUTH_COOKIE_NAME];
      }

      if (!token) {
        return next(new Error('Autenticação requerida: token de sessão ausente.'));
      }

      const key = getAuthSecretKey();
      const { payload } = await jwtVerify(token, key, {
        algorithms: ['HS256'],
      });

      const { userId, roomId, username, role } = payload;
      if (!userId || !roomId) {
        return next(new Error('Token de sessão inválido: dados incompletos.'));
      }

      // Validação de segurança no PostgreSQL: usuário existe e está ativo na sala
      const client = await pool.connect();
      try {
        const { rows } = await client.query(
          `SELECT u.id, u.username, u.role, u.status, r.expires_at
             FROM room_users u
             JOIN rooms r ON r.id = u.room_id
            WHERE u.id = $1 AND r.id = $2`,
          [userId, roomId],
        );

        if (rows.length === 0) {
          return next(new Error('Usuário ou sala não encontrados no banco.'));
        }

        const userRow = rows[0];
        if (userRow.status === 'blocked') {
          return next(new Error('Acesso recusado: usuário bloqueado na câmara.'));
        }

        if (new Date(userRow.expires_at).getTime() < Date.now()) {
          return next(new Error('Acesso recusado: câmara ritual expirada.'));
        }

        // Anexa dados autenticados e validados à instância do socket
        socket.data.user = {
          userId: userRow.id,
          roomId,
          username: userRow.username,
          role: userRow.role,
        };

        // Atualiza last_seen_at no banco
        await client.query(`UPDATE room_users SET last_seen_at = NOW() WHERE id = $1`, [userId]);

        next();
      } finally {
        client.release();
      }
    } catch (err) {
      console.error('[Realtime Auth Error]:', err.message);
      next(new Error(`Falha na autenticação: ${err.message}`));
    }
  });

  io.on('connection', (socket) => {
    const { userId, roomId, username, role } = socket.data.user;
    console.log(`[Realtime] Jogador ${username} (${role}) conectado na sala ${roomId} [Socket: ${socket.id}]`);

    // Isolamento na sala do Socket.IO
    socket.join(roomId);

    // Atualiza estado de presença em memória
    if (!roomPresence.has(roomId)) {
      roomPresence.set(roomId, new Map());
    }
    const currentRoom = roomPresence.get(roomId);

    const isNewUser = !currentRoom.has(userId);
    if (isNewUser) {
      currentRoom.set(userId, {
        userId,
        username,
        role,
        connectedAt: new Date().toISOString(),
        socketIds: new Set([socket.id]),
      });
    } else {
      currentRoom.get(userId).socketIds.add(socket.id);
    }

    // Helper para gerar lista pública de jogadores online
    const getPresenceList = () => {
      return Array.from(currentRoom.values()).map((u) => ({
        userId: u.userId,
        username: u.username,
        role: u.role,
        connectedAt: u.connectedAt,
      }));
    };

    // Notifica todos na sala com a lista atualizada
    io.to(roomId).emit('room:presence', getPresenceList());

    if (isNewUser) {
      socket.to(roomId).emit('player:joined', {
        userId,
        username,
        role,
      });
    }

    // Broadcast de alterações de estado da sala (BE-11)
    // Garante isolamento estrito via roomId verificado na autenticação
    socket.on('room:state_change', (payload) => {
      if (payload && typeof payload === 'object') {
        const eventType = typeof payload.type === 'string' ? payload.type : 'state:updated';
        const data = {
          ...payload,
          type: eventType,
          roomId, // Força o roomId autenticado da sessão, impedindo spoofing
          timestamp: new Date().toISOString(),
          actorId: userId,
          actorUsername: username,
          actorRole: role,
        };
        io.to(roomId).emit('room:state_update', data);
        if (eventType !== 'state:updated') {
          io.to(roomId).emit(eventType, data);
        }
      }
    });

    socket.on('disconnect', () => {
      console.log(`[Realtime] Socket desconectado: ${socket.id} (Jogador ${username})`);
      if (roomPresence.has(roomId)) {
        const roomUsers = roomPresence.get(roomId);
        if (roomUsers.has(userId)) {
          const userRecord = roomUsers.get(userId);
          userRecord.socketIds.delete(socket.id);

          // Se não houver mais nenhum socket/aba aberto pelo usuário
          if (userRecord.socketIds.size === 0) {
            roomUsers.delete(userId);
            io.to(roomId).emit('player:left', {
              userId,
              username,
              role,
            });
          }
        }

        io.to(roomId).emit('room:presence', getPresenceList());

        if (roomUsers.size === 0) {
          roomPresence.delete(roomId);
        }
      }
    });
  });

  return { httpServer, io, pool, roomPresence };
}

// Inicia o servidor automaticamente se executado diretamente
if (import.meta.url === `file://${process.argv[1]}`) {
  const { httpServer } = createRealtimeServer();
  httpServer.listen(PORT, () => {
    console.log(`[Realtime] Servidor Notivotombe ativo na porta ${PORT}`);
  });
}
