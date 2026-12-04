import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import {
  listTopics,
  createTopic,
  updateTopic,
  deleteTopic,
  generateDraft,
  improveAnswer,
  suggestFromConversations,
  latestSuggestionRun,
  getSuggestionRun,
  dismissSuggestion,
} from '../controllers/knowledge.controller.js';

export function registerKnowledgeRoutes(app: FastifyInstance) {
  app.get('/api/knowledge', schema('Listar tópicos', 'Knowledge'), listTopics);
  app.post('/api/knowledge', schema('Criar tópico', 'Knowledge'), createTopic);
  app.patch('/api/knowledge/:id', schema('Editar tópico', 'Knowledge'), updateTopic);
  app.delete('/api/knowledge/:id', schema('Excluir tópico', 'Knowledge'), deleteTopic);
  app.post(
    '/api/knowledge/generate-draft',
    schema('Gerar rascunho sem salvar', 'Knowledge'),
    generateDraft,
  );
  app.post(
    '/api/knowledge/improve-answer',
    {
      ...schema('Melhorar informações verificadas com IA', 'Knowledge'),
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
    },
    improveAnswer,
  );
  app.post(
    '/api/knowledge/suggest-from-conversations',
    {
      ...schema('Iniciar análise de tópicos pelas conversas', 'Knowledge'),
      // Reinícios enquanto há execução ativa reaproveitam a mesma análise (sem custo de IA);
      // o limite protege contra rajadas de POSTs sem bloquear o uso normal.
      config: { rateLimit: { max: 10, timeWindow: '5 minutes' } },
    },
    suggestFromConversations,
  );
  app.get(
    '/api/knowledge/suggest-from-conversations/latest',
    schema('Última análise de tópicos pelas conversas', 'Knowledge'),
    latestSuggestionRun,
  );
  app.get(
    '/api/knowledge/suggest-from-conversations/:id',
    schema('Consultar análise de tópicos pelas conversas', 'Knowledge'),
    getSuggestionRun,
  );
  app.post(
    '/api/knowledge/suggest-from-conversations/:id/dismiss',
    schema('Remover sugestão da análise', 'Knowledge'),
    dismissSuggestion,
  );
}
