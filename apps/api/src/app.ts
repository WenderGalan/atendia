import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import websocket from '@fastify/websocket';
import { config } from './config.js';
import { setAiLogger } from './ai.js';
import { setEmitter } from './services/engine.js';
import { registerAuthHook } from './http/hooks/auth.hook.js';
import { registerErrorHandler } from './http/errors/error-handler.js';
import { registerRoutes } from './http/routes/index.js';

export async function buildApp() {
  const app = Fastify({
    logger: {
      redact: [
        'req.headers.cookie',
        'req.headers.authorization',
        'req.body.password',
        'req.body.currentPassword',
        'req.body.newPassword',
        'req.body.openRouterApiKey',
      ],
    },
    bodyLimit: 1024 * 1024,
  });
  setAiLogger(app.log);
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    const raw = typeof body === 'string' ? body : body.toString('utf8');
    (req as any).rawBody = raw;
    try {
      done(null, raw ? JSON.parse(raw) : {});
    } catch (error) {
      done(error as Error, undefined);
    }
  });
  await app.register(cookie);
  await app.register(cors, { origin: config.WEB_ORIGIN, credentials: true });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(swagger, {
    openapi: {
      info: { title: 'Atendia API', version: '0.1.0' },
      servers: [{ url: `http://127.0.0.1:${config.API_PORT}` }],
    },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });
  await app.register(websocket);
  setEmitter(app);
  registerAuthHook(app);
  registerErrorHandler(app);
  registerRoutes(app);
  return app;
}
