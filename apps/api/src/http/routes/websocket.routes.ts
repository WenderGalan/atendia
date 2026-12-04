import type { FastifyInstance } from 'fastify';
import { id } from '../context.js';

export function registerWebsocketRoutes(app: FastifyInstance) {
  app.get('/ws', { websocket: true }, (socket, req) => {
    const userId = id(req);
    (socket as any).userId = userId;
    socket.send(JSON.stringify({ event: 'ready', data: { userId } }));
  });
}
