import { createServer } from 'http';
import { Server } from 'socket.io';

const PORT = Number(process.env.PORT) || 3001;
const server = createServer();
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

io.on('connection', (socket) => {
  console.log(`[Realtime] Cliente conectado: ${socket.id}`);

  socket.on('join_room', ({ roomCode }) => {
    socket.join(roomCode);
    console.log(`[Realtime] Socket ${socket.id} entrou na sala ${roomCode}`);
  });

  socket.on('disconnect', () => {
    console.log(`[Realtime] Cliente desconectado: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`[Realtime] Servidor Socket.IO ativo na porta ${PORT}`);
});
