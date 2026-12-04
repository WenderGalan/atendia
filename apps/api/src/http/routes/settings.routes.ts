import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import {
  getSettings,
  updateSettings,
  testOpenRouter,
  generateMessage,
  generateSchedule,
  improveFooter,
} from '../controllers/settings.controller.js';

export function registerSettingsRoutes(app: FastifyInstance) {
  app.get('/api/settings', schema('Configurações da conta', 'Settings'), getSettings);
  app.put('/api/settings', schema('Atualizar configurações', 'Settings'), updateSettings);
  app.post(
    '/api/settings/test-openrouter',
    schema('Validar modelos configurados no servidor', 'Settings'),
    testOpenRouter,
  );
  app.post(
    '/api/settings/generate-message',
    {
      ...schema('Gerar mensagem de configuração sem salvar', 'Settings'),
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
    },
    generateMessage,
  );
  app.post(
    '/api/settings/generate-attendant-schedule',
    {
      ...schema('Gerar agenda de atendimento sem salvar', 'Settings'),
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
    },
    generateSchedule,
  );
  app.post(
    '/api/settings/improve-footer',
    {
      ...schema('Melhorar rodapé automático sem salvar', 'Settings'),
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
    },
    improveFooter,
  );
}
