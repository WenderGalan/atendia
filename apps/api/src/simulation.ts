import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from './config.js';
import { decide, describeImage } from './ai.js';
import { Simulation, userSettings } from './models.js';
import { withAutomaticFooter } from './automaticFooter.js';
import { isAttendantAvailable } from './attendantSchedule.js';

const messageInput = z.object({ text: z.string().trim().min(1).max(3000) });
const customerInput = z
  .object({
    text: z.string().trim().max(3000).default(''),
    imageDataUrl: z.string().max(14_000_000).optional(),
  })
  .refine((value) => !!(value.text || value.imageDataUrl), {
    message: 'Escreva uma mensagem ou selecione uma imagem.',
  });
async function imageDescription(dataUrl: string, caption: string) {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw Object.assign(new Error('Formato de imagem inválido.'), { statusCode: 400 });
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > 5 * 1024 * 1024)
    throw Object.assign(new Error('A imagem deve ter até 5 MB.'), { statusCode: 400 });
  return describeImage(bytes, match[1], caption);
}
const questionText = (message: any) =>
  `${message.body}${message.imageDescription ? `\n[Descrição da imagem enviada pelo cliente, não verificada: ${message.imageDescription}]` : ''}`;
const snapshot = (simulation: any) => ({ items: simulation.messages, state: simulation.state });
const now = () => Math.floor(Date.now() / 1000);
const aiHistory = (messages: any[], limit: number) =>
  messages
    .slice(-limit)
    .map((m) => ({ id: m.id, body: questionText(m), fromMe: !m.fromMe, timestamp: m.timestamp }));
function append(simulation: any, body: string, fromMe: boolean, action: string, reason = '') {
  if (body)
    simulation.messages.push({ id: randomUUID(), body, fromMe, timestamp: now(), action, reason });
  simulation.messages = simulation.messages.slice(-200);
}

async function completeAiReply(
  userId: string,
  settings: any,
  simulation: any,
  text: string,
  history: ReturnType<typeof aiHistory>,
) {
  const receivedAt = simulation.messages.at(-1)?.timestamp
    ? new Date(simulation.messages.at(-1).timestamp * 1000)
    : new Date();
  if (
    settings.attendantAvailable &&
    settings.attendantScheduleEnabled &&
    !isAttendantAvailable(settings, receivedAt, config.BUSINESS_TIME_ZONE)
  ) {
    simulation.state = 'WAITING_HUMAN';
    append(
      simulation,
      withAutomaticFooter(settings.unavailableMessage, settings.automaticReplyFooter),
      false,
      'handoff',
      'Fora do horário de atendimento',
    );
    await simulation.save();
    return {
      ...snapshot(simulation),
      decision: 'handoff',
      reason: 'Fora do horário de atendimento',
    };
  }
  const decision = await decide(userId, text, history, simulation.clarificationCount);
  if (
    decision.action === 'reply' ||
    decision.action === 'clarify' ||
    decision.action === 'date_reply' ||
    decision.action === 'time_reply'
  ) {
    if (!decision.message.trim())
      throw Object.assign(new Error('Resposta estruturada vazia da IA. Tente novamente.'), {
        statusCode: 502,
      });
    append(
      simulation,
      withAutomaticFooter(decision.message, settings.automaticReplyFooter),
      false,
      decision.action,
      decision.reason,
    );
    if (decision.action === 'clarify') simulation.clarificationCount++;
  } else if (decision.action === 'handoff') {
    simulation.state = 'WAITING_HUMAN';
    append(
      simulation,
      withAutomaticFooter(
        isAttendantAvailable(settings, new Date(), config.BUSINESS_TIME_ZONE)
          ? settings.handoffMessage
          : settings.unavailableMessage,
        settings.automaticReplyFooter,
      ),
      false,
      'handoff',
      decision.reason,
    );
  } else {
    const last = simulation.messages.at(-1);
    if (last) last.action = 'no_reply';
  }
  await simulation.save();
  return { ...snapshot(simulation), decision: decision.action, reason: decision.reason };
}
export function registerSimulation(app: FastifyInstance) {
  async function enabled(userId: string) {
    const settings = await userSettings(userId);
    if (!settings.simulationEnabled)
      throw Object.assign(new Error('Habilite a conversa de simulação nas configurações.'), {
        statusCode: 403,
      });
    return settings;
  }
  app.get('/api/simulation', async (req) => {
    const userId = String((req as any).userId);
    await enabled(userId);
    const simulation = await Simulation.findOneAndUpdate(
      { userId },
      { $setOnInsert: { userId } },
      { upsert: true, new: true },
    );
    return snapshot(simulation);
  });
  app.delete('/api/simulation', async (req) => {
    const userId = String((req as any).userId);
    await enabled(userId);
    await Simulation.updateOne(
      { userId },
      { $set: { messages: [], clarificationCount: 0, state: 'AI' } },
    );
    return { items: [], state: 'AI' };
  });
  app.post('/api/simulation/assume', async (req, reply) => {
    const userId = String((req as any).userId),
      settings = await enabled(userId);
    const simulation = await Simulation.findOne({ userId });
    if (!simulation || simulation.state !== 'WAITING_HUMAN') {
      reply.code(409);
      return { error: 'A simulação não está aguardando atendente.' };
    }
    simulation.state = 'HUMAN';
    append(simulation, settings.assumeMessage, false, 'assume');
    await simulation.save();
    return snapshot(simulation);
  });
  app.post('/api/simulation/close', async (req, reply) => {
    const userId = String((req as any).userId),
      settings = await enabled(userId);
    const simulation = await Simulation.findOne({ userId });
    if (!simulation || simulation.state === 'AI') {
      reply.code(409);
      return { error: 'A simulação não está em atendimento humano.' };
    }
    simulation.state = 'AI';
    simulation.clarificationCount = 0;
    append(simulation, settings.closeMessage, false, 'close');
    await simulation.save();
    return snapshot(simulation);
  });
  app.post('/api/simulation/attendant', async (req, reply) => {
    const userId = String((req as any).userId);
    await enabled(userId);
    const { text } = messageInput.parse(req.body);
    const simulation = await Simulation.findOne({ userId });
    if (!simulation || simulation.state !== 'HUMAN') {
      reply.code(409);
      return { error: 'Assuma a simulação antes de responder como atendente.' };
    }
    append(simulation, text, false, 'attendant');
    await simulation.save();
    return snapshot(simulation);
  });
  app.post(
    '/api/simulation/retry',
    { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const userId = String((req as any).userId),
        settings = await enabled(userId);
      const simulation = await Simulation.findOne({ userId });
      const last = simulation?.messages.at(-1);
      if (!simulation || simulation.state !== 'AI' || last?.action !== 'customer') {
        reply.code(409);
        return { error: 'Não há mensagem pendente de resposta na simulação.' };
      }
      if (!config.OPENROUTER_API_KEY || !config.OPENROUTER_TEXT_MODEL) {
        reply.code(409);
        return { error: 'Configure OpenRouter no servidor para testar a IA.' };
      }
      return completeAiReply(
        userId,
        settings,
        simulation,
        questionText(last),
        aiHistory(simulation.messages.slice(0, -1), settings.historyLimit),
      );
    },
  );
  app.post(
    '/api/simulation',
    { bodyLimit: 14_000_000, config: { rateLimit: { max: 12, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const userId = String((req as any).userId),
        settings = await enabled(userId);
      const { text, imageDataUrl } = customerInput.parse(req.body);
      const simulation = await Simulation.findOneAndUpdate(
        { userId },
        { $setOnInsert: { userId } },
        { upsert: true, new: true },
      );
      if (simulation.state === 'WAITING_HUMAN') {
        reply.code(409);
        return { error: 'Assuma a simulação para continuar.' };
      }
      if (
        simulation.state === 'AI' &&
        (!config.OPENROUTER_API_KEY || !config.OPENROUTER_TEXT_MODEL)
      ) {
        reply.code(409);
        return { error: 'Configure OpenRouter no servidor para testar a IA.' };
      }
      if (simulation.state === 'HUMAN') {
        if (imageDataUrl) {
          reply.code(409);
          return { error: 'Envie imagens de teste enquanto a IA está ativa.' };
        }
        append(simulation, text, true, 'customer');
        await simulation.save();
        return { ...snapshot(simulation), decision: 'human_wait' };
      }
      if (imageDataUrl && !config.OPENROUTER_IMAGE_MODEL) {
        reply.code(409);
        return { error: 'Configure OPENROUTER_IMAGE_MODEL no servidor.' };
      }
      const history = aiHistory(simulation.messages, settings.historyLimit);
      const description = imageDataUrl ? await imageDescription(imageDataUrl, text) : '';
      append(
        simulation,
        imageDataUrl ? `[Imagem]${text ? ` ${text}` : ''}` : text,
        true,
        'customer',
      );
      if (description)
        simulation.messages[simulation.messages.length - 1]!.imageDescription = description;
      await simulation.save();
      return completeAiReply(
        userId,
        settings,
        simulation,
        questionText(simulation.messages[simulation.messages.length - 1]!),
        history,
      );
    },
  );
}
