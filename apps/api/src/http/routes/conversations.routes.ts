import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import {
  listConversations,
  listMessages,
  sendMessage,
  takeoverConversation,
  closeConversation,
  messageContent,
  suggestReply,
} from '../controllers/conversations.controller.js';

export function registerConversationsRoutes(app: FastifyInstance) {
  app.get(
    '/api/conversations',
    schema('Listar conversas privadas', 'Conversations'),
    listConversations,
  );
  app.get(
    '/api/conversations/:id/messages',
    schema('Histórico sob demanda', 'Conversations'),
    listMessages,
  );
  app.post(
    '/api/conversations/:id/send',
    schema('Enviar texto pelo painel', 'Conversations'),
    sendMessage,
  );
  app.post(
    '/api/conversations/:id/takeover',
    schema('Assumir atendimento', 'Conversations'),
    takeoverConversation,
  );
  app.post(
    '/api/conversations/:id/close',
    schema('Encerrar atendimento', 'Conversations'),
    closeConversation,
  );
  app.post(
    '/api/conversations/:id/message-content',
    schema('Ler conteúdo de imagem ou áudio da mensagem', 'Conversations'),
    messageContent,
  );
  app.post(
    '/api/conversations/:id/suggest-reply',
    schema('Sugerir resposta, sem envio', 'Conversations'),
    suggestReply,
  );
}
