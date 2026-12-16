import type { FastifyReply, FastifyRequest } from 'fastify';
import mongoose from 'mongoose';
import { z } from 'zod';
import { config } from '../../config.js';
import { KnowledgeTopic, userSession } from '../../db/models.js';
import { draft, improveKnowledgeAnswer } from '../../ai.js';
import { additionalInstructionsSource } from '../../services/additionalInstructionsTopic.js';
import { validCategories } from '../../services/categories.js';
import {
  createKnowledgeSuggestionRun,
  dismissKnowledgeSuggestion,
  findKnowledgeRun,
  latestKnowledgeRun,
  serializeKnowledgeRun,
} from '../../services/knowledgeAnalysis.js';
import { waha } from '../../integrations/waha.js';
import { id, params } from '../context.js';
import { topicInput } from '../schemas/knowledge.schema.js';

export async function listTopics(req: FastifyRequest) {
  const q = z
    .object({
      search: z.string().optional(),
      category: z.string().optional(),
      enabled: z.enum(['true', 'false']).optional(),
    })
    .parse(req.query);
  const filter: any = { userId: id(req) };
  if (q.category) filter.categories = q.category;
  if (q.enabled) filter.enabled = q.enabled === 'true';
  if (q.search)
    filter.$or = ['title', 'answer', 'categories', 'alternativeQuestions', 'keywords'].map(
      (field) => ({
        [field]: { $regex: q.search?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' },
      }),
    );
  return KnowledgeTopic.find(filter).sort({ updatedAt: -1 }).limit(100);
}

export async function createTopic(req: FastifyRequest) {
  const data = topicInput.parse(req.body);
  data.categories = await validCategories(id(req), data.categories);
  return KnowledgeTopic.create({ ...data, userId: id(req) });
}

export async function updateTopic(req: FastifyRequest) {
  const data = topicInput.partial().parse(req.body);
  if (data.categories !== undefined)
    data.categories = await validCategories(id(req), data.categories);
  const t = await KnowledgeTopic.findOneAndUpdate(
    { _id: params(req), userId: id(req), source: { $ne: additionalInstructionsSource } },
    { $set: data },
    { new: true },
  );
  if (!t) throw new Error('Tópico não encontrado ou gerenciado pelas configurações');
  return t;
}

export async function deleteTopic(req: FastifyRequest) {
  const result = await KnowledgeTopic.deleteOne({
    _id: params(req),
    userId: id(req),
    source: { $ne: additionalInstructionsSource },
  });
  if (!result.deletedCount)
    throw new Error('Tópico não encontrado ou gerenciado pelas configurações');
  return { ok: true };
}

export async function generateDraft(req: FastifyRequest) {
  const input = z
    .object({
      question: z.string().max(4000).optional(),
      notes: z.string().max(3000).optional(),
    })
    .parse(req.body ?? {});
  const question = (input.question || '').trim();
  const notes = (input.notes || '').trim();
  if (!question && !notes) {
    throw Object.assign(new Error('Informe a pergunta do cliente ou as informações verificadas.'), {
      statusCode: 400,
    });
  }
  return draft(id(req), question, notes);
}

export async function improveAnswer(req: FastifyRequest) {
  const input = z
    .object({
      text: z.string().trim().min(1).max(6000),
      title: z.string().trim().max(120).default(''),
      question: z.string().trim().max(500).default(''),
    })
    .parse(req.body ?? {});
  return { text: await improveKnowledgeAnswer(id(req), input) };
}

export async function suggestFromConversations(req: FastifyRequest, reply: FastifyReply) {
  const input = z
    .object({ from: z.string().trim().min(1), to: z.string().trim().min(1) })
    .parse(req.body || {});
  if (!config.OPENROUTER_API_KEY || !config.OPENROUTER_TEXT_MODEL) {
    reply.code(400);
    return { error: 'Configure OpenRouter no .env' };
  }
  const session = await userSession(id(req));
  let live: any;
  try {
    live = await waha.getSession(session.wahaSessionName);
  } catch (error) {
    if (!String(error).includes('WAHA 404')) throw error;
    reply.code(409);
    return { error: 'Conecte o WhatsApp para analisar as conversas.' };
  }
  if (live?.status !== 'WORKING') {
    reply.code(409);
    return { error: 'Conecte o WhatsApp para analisar as conversas.' };
  }
  const result = await createKnowledgeSuggestionRun(id(req), input);
  reply.code(202);
  return { run: serializeKnowledgeRun(result.run), existing: result.existing };
}

export async function latestSuggestionRun(req: FastifyRequest) {
  const run = await latestKnowledgeRun(id(req));
  return { run: run ? serializeKnowledgeRun(run) : null };
}

export async function getSuggestionRun(req: FastifyRequest, reply: FastifyReply) {
  const runId = params(req);
  if (!mongoose.isValidObjectId(runId)) {
    reply.code(404);
    return { error: 'Análise não encontrada.' };
  }
  const run = await findKnowledgeRun(id(req), runId);
  if (!run) {
    reply.code(404);
    return { error: 'Análise não encontrada ou expirada.' };
  }
  return { run: serializeKnowledgeRun(run) };
}

export async function dismissSuggestion(req: FastifyRequest, reply: FastifyReply) {
  const runId = params(req);
  if (!mongoose.isValidObjectId(runId)) {
    reply.code(404);
    return { error: 'Análise não encontrada.' };
  }
  const { title } = z.object({ title: z.string().trim().min(1).max(200) }).parse(req.body || {});
  const dismissed = await dismissKnowledgeSuggestion(id(req), runId, title);
  if (!dismissed) {
    reply.code(404);
    return { error: 'Análise não encontrada ou expirada.' };
  }
  return { ok: true };
}
