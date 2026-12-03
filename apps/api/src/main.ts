import Fastify, { type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import websocket from '@fastify/websocket';
import mongoose from 'mongoose';
import staticFiles from '@fastify/static';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import argon2 from 'argon2';
import { z } from 'zod';
import { config } from './config.js';
import {
  User,
  Settings,
  WhatsappSession,
  Conversation,
  KnowledgeTopic,
  KnowledgeCategory,
  PushSubscription,
  UserNotification,
  userSettings,
  userSession,
  migrateLegacyCommands,
} from './models.js';
import {
  categoryKey,
  cleanCategoryName,
  ensureCategories,
  migrateCategories,
  migrateTopicCategories,
  renameTopicCategory,
} from './categories.js';
import { sessionToken, verifySession, tokenHash, safeEqual } from './security.js';
import { accountPayload, passwordInput, profileInput } from './account.js';
import { waha, privateChat } from './waha.js';
import {
  onWahaEvent,
  setEmitter,
  startJobs,
  stopJobs,
  takeover,
  close,
  emit,
  enqueue,
  send,
} from './engine.js';
import {
  suggest,
  draft,
  suggestKnowledgeTopics,
  validateModels,
  generateSettingsMessage,
  improveAutomaticReplyFooter,
  generateAttendantSchedule,
  settingsMessageFields,
} from './ai.js';
import { normalizeCommands, storedCommands } from './rules.js';
import { prepareEvidence } from './knowledgeSuggestions.js';
import { registerSimulation } from './simulation.js';
import { attendantScheduleSchema, emptyAttendantSchedule } from './attendantSchedule.js';
import {
  additionalInstructionsSource,
  migrateAdditionalInstructionsTopics,
  syncAdditionalInstructionsTopic,
} from './additionalInstructionsTopic.js';
import { dashboardAnalytics } from './analytics.js';
import {
  createNotification,
  pushConfigured,
  pushPublicKey,
  sendNotificationToUser,
} from './notifications.js';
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
type Req = FastifyRequest & { userId?: string };
app.addHook('onRequest', async (req, reply) => {
  const path = req.url.split('?')[0];
  if (
    !path.startsWith('/api/') &&
    path !== '/ws' &&
    !path.startsWith('/docs') &&
    !path.startsWith('/documentation')
  )
    return;
  if (
    path === '/api/health' ||
    path === '/api/webhooks/waha' ||
    (process.env.NODE_ENV !== 'production' &&
      (path.startsWith('/docs') || path.startsWith('/documentation')))
  )
    return;
  if (
    (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) || path === '/ws') &&
    !config.WEB_ORIGIN.includes(req.headers.origin || '')
  ) {
    reply.code(403).send({ error: 'Origem inválida' });
    return;
  }
  if (path === '/api/auth/login') return;
  const token = req.cookies.atendia;
  const userId = verifySession(token);
  if (!userId) {
    reply.code(401).send({ error: 'Não autenticado' });
    return;
  }
  const user = await User.findOne({
    _id: userId,
    enabled: true,
    sessionHashes: tokenHash(token!),
  }).select('_id');
  if (!user) {
    reply.code(401).send({ error: 'Não autenticado' });
    return;
  }
  (req as Req).userId = userId;
});
app.setErrorHandler((error, req, reply) => {
  req.log.error(error);
  const err = error as Error & { statusCode?: number };
  const upstream = /^(WAHA|OpenRouter|Resposta estruturada)/.test(err.message);
  const limited = /^(WAHA|OpenRouter) 429/.test(err.message);
  const input = /^(Modelo|Comandos|Configure|Chat|Mensagem|Tópico|Categoria|Chave)/.test(
    err.message,
  );
  if (limited) reply.header('Retry-After', '3');
  reply
    .code(
      error instanceof z.ZodError || input
        ? 400
        : limited
          ? 429
          : upstream
            ? err.statusCode || 502
            : err.statusCode || 500,
    )
    .send({
      error:
        error instanceof z.ZodError
          ? 'Dados inválidos'
          : limited
            ? 'Serviço externo ocupado. Aguarde alguns segundos.'
            : upstream
              ? err.message.startsWith('Resposta estruturada') ||
                err.message.startsWith('OpenRouter demorou')
                ? err.message
                : 'Serviço externo indisponível'
              : input || (err.statusCode && err.statusCode < 500)
                ? err.message
                : 'Erro interno',
    });
});
const id = (req: any) => String(req.userId);
const params = (req: any) => z.object({ id: z.string().min(1) }).parse(req.params).id;
const bodyText = z.object({ text: z.string().trim().min(1).max(3000) });
const categoryNameInput = z.string().transform(cleanCategoryName).pipe(z.string().min(1).max(80));
const topicInput = z.object({
  title: z.string().trim().min(1).max(120),
  categories: z.array(categoryNameInput).max(8).default([]),
  alternativeQuestions: z.array(z.string().max(300)).max(20).default([]),
  keywords: z.array(z.string().max(80)).max(30).default([]),
  answer: z.string().trim().min(1).max(6000),
  enabled: z.boolean().default(true),
});
const categoryInput = z.object({
  name: categoryNameInput,
  enabled: z.boolean().optional(),
});
async function validCategories(userId: string, names: string[]) {
  if (!names.length) return [];
  await ensureCategories(userId);
  const categories = await KnowledgeCategory.find({
    userId,
    normalizedName: { $in: names.map(categoryKey) },
  });
  const canonical = new Map(categories.map((category) => [category.normalizedName, category.name]));
  const selected: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const key = categoryKey(name),
      category = canonical.get(key);
    if (!category) throw new Error(`Categoria não cadastrada: ${name}`);
    if (seen.has(key)) continue;
    seen.add(key);
    selected.push(category);
  }
  return selected;
}
const settingsInput = z
  .object({
    simulationEnabled: z.boolean(),
    automationEnabled: z.boolean(),
    attendantAvailable: z.boolean(),
    attendantScheduleEnabled: z.boolean().default(false),
    attendantSchedule: attendantScheduleSchema.default(emptyAttendantSchedule),
    unavailableMessage: z.string().max(1000),
    historyLimit: z.number().int().min(1).max(30),
    responseDelaySeconds: z.number().int().min(0).max(30),
    temperature: z.number().min(0).max(1),
    reasoningEffort: z.enum(['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']),
    additionalInstructions: z.string().max(3000),
    automaticReplyFooter: z.string().max(500).default(''),
    noAnswerAction: z.enum(['HANDOFF', 'CLARIFY_THEN_HANDOFF']),
    manualPhoneBehavior: z.enum(['AUTO_TAKEOVER', 'KEEP_AI', 'TEMP_PAUSE']),
    temporaryPauseMinutes: z.number().int().min(1).max(1440),
    commandAssume: z.array(z.string()).min(1).max(20),
    commandClose: z.array(z.string()).min(1).max(20),
    handoffMessage: z.string().max(1000),
    assumeMessage: z.string().max(1000),
    closeMessage: z.string().max(1000),
    inactivityHours: z.number().int().min(1).max(168),
    inactivityWarningMessage: z.string().max(1000),
    inactivityClosingMessage: z.string().max(1000),
  })
  .superRefine((data, ctx) => {
    if (
      data.attendantScheduleEnabled &&
      !data.attendantSchedule.some((day) => day.intervals.length)
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Adicione ao menos um intervalo de atendimento',
        path: ['attendantSchedule'],
      });
  });
const schema = (summary: string, tag: string) => ({
  schema: {
    summary,
    tags: [tag],
    response: { '4xx': { type: 'object', properties: { error: { type: 'string' } } } },
  },
});
app.get('/api/health', schema('Saúde da API e dependências', 'System'), async () => {
  let wahaOk = false;
  try {
    const response = await fetch(`${config.WAHA_URL}/api/server/status`, {
      headers: { 'X-Api-Key': config.WAHA_API_KEY },
      signal: AbortSignal.timeout(2000),
    });
    wahaOk = response.ok;
  } catch {}
  return {
    api: 'ok',
    mongo: mongoose.connection.readyState === 1 ? 'ok' : 'unavailable',
    waha: wahaOk ? 'ok' : 'unavailable',
  };
});
app.post(
  '/api/auth/login',
  { ...schema('Entrar', 'Auth'), config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
  async (req, reply) => {
    const { login, password } = z
      .object({ login: z.string().trim().toLowerCase().min(1), password: z.string().min(1) })
      .parse(req.body);
    const user = await User.findOne({ login, enabled: true });
    if (!user || !(await argon2.verify(user.passwordHash, password))) {
      reply.code(401);
      return { error: 'Credenciais inválidas' };
    }
    const token = sessionToken(String(user._id));
    await User.updateOne({ _id: user._id }, { $addToSet: { sessionHashes: tokenHash(token) } });
    reply.setCookie('atendia', token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: req.headers.origin?.startsWith('https://') || false,
      path: '/',
      maxAge: 7 * 86400,
    });
    return accountPayload(user);
  },
);
app.post('/api/auth/logout', schema('Sair', 'Auth'), async (req, reply) => {
  if (req.cookies.atendia)
    await User.updateOne(
      { _id: id(req) },
      { $pull: { sessionHashes: tokenHash(req.cookies.atendia) } },
    );
  reply.clearCookie('atendia', { path: '/' });
  return { ok: true };
});
app.get('/api/auth/me', schema('Conta atual', 'Auth'), async (req) => {
  const user = await User.findById(id(req));
  return user ? accountPayload(user) : { id: id(req), name: '', login: '', avatar: '' };
});
app.put('/api/account', schema('Atualizar dados da conta', 'Account'), async (req, reply) => {
  const data = profileInput.parse(req.body);
  if (await User.exists({ login: data.login, _id: { $ne: id(req) } })) {
    reply.code(409);
    return { error: 'Este usuário já está em uso' };
  }
  try {
    await User.updateOne({ _id: id(req) }, { $set: data });
  } catch (error: any) {
    if (error?.code === 11000) {
      reply.code(409);
      return { error: 'Este usuário já está em uso' };
    }
    throw error;
  }
  const user = await User.findById(id(req));
  return user ? accountPayload(user) : { id: id(req), name: '', login: '', avatar: '' };
});
app.put(
  '/api/account/password',
  {
    ...schema('Alterar senha da conta', 'Account'),
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
  },
  async (req, reply) => {
    const { currentPassword, newPassword } = passwordInput.parse(req.body);
    const user = await User.findById(id(req));
    if (!user || !(await argon2.verify(user.passwordHash, currentPassword))) {
      reply.code(400);
      return { error: 'Senha atual incorreta' };
    }
    if (currentPassword === newPassword) {
      reply.code(400);
      return { error: 'A nova senha precisa ser diferente da atual' };
    }
    user.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    // Mantém apenas a sessão atual: os outros dispositivos precisam entrar de novo.
    const token = req.cookies.atendia;
    user.sessionHashes = token ? [tokenHash(token)] : [];
    await user.save();
    return { ok: true };
  },
);
app.get('/api/dashboard', schema('Indicadores da tela Início', 'Dashboard'), async (req, reply) => {
  const query = z
    .object({
      from: z.string().optional(),
      to: z.string(),
      timeZone: z.string().max(80),
      all: z.enum(['true']).optional(),
    })
    .parse(req.query);
  const from = query.all ? new Date(0) : new Date(query.from || ''),
    to = new Date(query.to);
  if (
    !Number.isFinite(from.getTime()) ||
    !Number.isFinite(to.getTime()) ||
    to <= from ||
    (!query.all && to.getTime() - from.getTime() > 31 * 86400000) ||
    from.getTime() > Date.now() + 86400000
  ) {
    reply.code(400);
    return { error: 'Período inválido' };
  }
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: query.timeZone });
  } catch {
    reply.code(400);
    return { error: 'Fuso horário inválido' };
  }
  reply.header('Cache-Control', 'no-store');
  return dashboardAnalytics(id(req), from, to, query.timeZone, query.all ? 'month' : 'day');
});
app.get('/api/settings', schema('Configurações da conta', 'Settings'), async (req) => {
  const s = (await userSettings(id(req))).toObject() as any;
  delete s.openRouterApiKeyEncrypted;
  delete s.textModel;
  delete s.transcriptionModel;
  return {
    ...s,
    attendantScheduleEnabled: s.attendantScheduleEnabled || false,
    attendantSchedule:
      s.attendantSchedule?.length === 7 ? s.attendantSchedule : emptyAttendantSchedule(),
    attendantTimeZone: config.BUSINESS_TIME_ZONE,
    automaticReplyFooter: s.automaticReplyFooter || '',
    commandAssume: storedCommands(s.commandAssume, '/assumir'),
    commandClose: storedCommands(s.commandClose, '/encerrar'),
    aiConfigured: !!(config.OPENROUTER_API_KEY && config.OPENROUTER_TEXT_MODEL),
    audioConfigured: !!(config.OPENROUTER_API_KEY && config.OPENROUTER_TRANSCRIPTION_MODEL),
    imageConfigured: !!(config.OPENROUTER_API_KEY && config.OPENROUTER_IMAGE_MODEL),
  };
});
app.put('/api/settings', schema('Atualizar configurações', 'Settings'), async (req) => {
  const data = settingsInput.parse(req.body);
  data.commandAssume = normalizeCommands(data.commandAssume);
  data.commandClose = normalizeCommands(data.commandClose);
  if (data.commandAssume.some((command) => data.commandClose.includes(command)))
    throw new Error('Comandos de assumir e encerrar em conflito');
  const old = await userSettings(id(req));
  if (data.automationEnabled && (!config.OPENROUTER_API_KEY || !config.OPENROUTER_TEXT_MODEL))
    throw new Error('Configure OpenRouter no .env antes de ativar a IA');
  if (
    data.automationEnabled &&
    (!old.automationEnabled || data.reasoningEffort !== old.reasoningEffort)
  )
    await validateModels(
      config.OPENROUTER_API_KEY,
      config.OPENROUTER_TEXT_MODEL,
      config.OPENROUTER_TRANSCRIPTION_MODEL,
      data.reasoningEffort,
    );
  await Settings.updateOne({ userId: id(req) }, { $set: data });
  if (data.additionalInstructions !== old.additionalInstructions)
    await syncAdditionalInstructionsTopic(id(req), data.additionalInstructions);
  return { ok: true };
});
registerSimulation(app);
app.post(
  '/api/settings/test-openrouter',
  schema('Validar modelos configurados no servidor', 'Settings'),
  async () => {
    if (!config.OPENROUTER_API_KEY) throw new Error('Chave OpenRouter não configurada no .env');
    return validateModels(
      config.OPENROUTER_API_KEY,
      config.OPENROUTER_TEXT_MODEL,
      config.OPENROUTER_TRANSCRIPTION_MODEL,
    );
  },
);
app.post(
  '/api/settings/generate-message',
  {
    ...schema('Gerar mensagem de configuração sem salvar', 'Settings'),
    config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
  },
  async (req) => {
    const { field, additionalInstructions } = z
      .object({
        field: z.enum(settingsMessageFields),
        additionalInstructions: z.string().max(3000),
      })
      .parse(req.body);
    return { text: await generateSettingsMessage(id(req), field, additionalInstructions) };
  },
);
app.post(
  '/api/settings/generate-attendant-schedule',
  {
    ...schema('Gerar agenda de atendimento sem salvar', 'Settings'),
    config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
  },
  async (req) => {
    const { description } = z
      .object({ description: z.string().trim().min(10).max(1200) })
      .parse(req.body);
    return { days: await generateAttendantSchedule(id(req), description) };
  },
);
app.post(
  '/api/settings/improve-footer',
  {
    ...schema('Melhorar rodapé automático sem salvar', 'Settings'),
    config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
  },
  async (req) => {
    const { currentText, additionalInstructions } = z
      .object({ currentText: z.string().max(500), additionalInstructions: z.string().max(3000) })
      .parse(req.body);
    return {
      text: await improveAutomaticReplyFooter(id(req), currentText, additionalInstructions),
    };
  },
);
app.get(
  '/api/notifications',
  schema('Status e últimas notificações', 'Notifications'),
  async (req) => {
    const userId = id(req);
    const [subscriptions, items, unreadCount] = await Promise.all([
      PushSubscription.countDocuments({ userId }),
      UserNotification.find({ userId })
        .select('kind title body chatId readAt createdAt')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      UserNotification.countDocuments({ userId, readAt: null }),
    ]);
    return {
      enabled: pushConfigured(),
      publicKey: pushPublicKey(),
      subscriptions,
      unreadCount,
      items: items.map((item: any) => ({
        id: String(item._id),
        kind: item.kind,
        title: item.title,
        body: item.body,
        chatId: item.chatId,
        readAt: item.readAt,
        createdAt: item.createdAt,
      })),
    };
  },
);
app.post(
  '/api/notifications/read-all',
  schema('Marcar todas as notificações como lidas', 'Notifications'),
  async (req) => {
    await UserNotification.updateMany(
      { userId: id(req), readAt: null },
      { $set: { readAt: new Date() } },
    );
    return { ok: true };
  },
);
app.post(
  '/api/notifications/:id/read',
  schema('Marcar notificação como lida', 'Notifications'),
  async (req) => {
    const notificationId = z.object({ id: z.string().min(1) }).parse(req.params).id;
    await UserNotification.updateOne(
      { _id: notificationId, userId: id(req) },
      { $set: { readAt: new Date() } },
    );
    return { ok: true };
  },
);
app.delete(
  '/api/notifications',
  schema('Limpar central de notificações', 'Notifications'),
  async (req) => {
    await UserNotification.deleteMany({ userId: id(req) });
    return { ok: true };
  },
);
app.post(
  '/api/notifications/subscribe',
  schema('Registrar dispositivo para notificações', 'Notifications'),
  async (req) => {
    const { endpoint, expirationTime, keys } = z
      .object({
        endpoint: z.string().url(),
        expirationTime: z.number().nullable().optional(),
        keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
      })
      .parse(req.body);
    await PushSubscription.updateOne(
      { userId: id(req), endpoint },
      { $set: { expirationTime: expirationTime ?? null, keys } },
      { upsert: true },
    );
    return { ok: true };
  },
);
app.post(
  '/api/notifications/unsubscribe',
  schema('Remover dispositivo das notificações', 'Notifications'),
  async (req) => {
    const { endpoint } = z.object({ endpoint: z.string().min(1) }).parse(req.body);
    await PushSubscription.deleteMany({ userId: id(req), endpoint });
    return { ok: true };
  },
);
app.post(
  '/api/notifications/test',
  {
    ...schema('Enviar notificação de teste', 'Notifications'),
    config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
  },
  async (req) => {
    const payload = {
      title: 'Teste AtendIA',
      body: 'As notificações push estão funcionando neste dispositivo.',
      url: '/#inbox',
      tag: 'atendia-test',
    };
    const notification = await createNotification(id(req), payload, 'test');
    emit(id(req), 'notification.created', notification);
    return sendNotificationToUser(id(req), payload, (error, status) =>
      req.log.warn({ err: error, status, userId: id(req) }, 'Push notification delivery failed'),
    );
  },
);
app.get('/api/whatsapp/session', schema('Sessão WhatsApp', 'WhatsApp'), async (req) => {
  const s = await userSession(id(req));
  try {
    const state: any = await waha.getSession(s.wahaSessionName);
    const status = String(state.status || 'UNKNOWN');
    const lastConnectedAt = status === 'WORKING' ? new Date() : s.lastConnectedAt;
    await WhatsappSession.updateOne(
      { _id: s._id },
      {
        $set: {
          status,
          connectedNumber: state.me?.id || null,
          lastConnectedAt,
        },
      },
    );
    return {
      status,
      connectedNumber: state.me?.id || null,
      reason: state.data?.reason || null,
      lastConnectedAt,
    };
  } catch (error) {
    if (String(error).includes('WAHA 404'))
      return {
        status: 'STOPPED',
        connectedNumber: null,
        reason: null,
        lastConnectedAt: s.lastConnectedAt || null,
      };
    throw error;
  }
});
app.post('/api/whatsapp/connect', schema('Conectar WhatsApp', 'WhatsApp'), async (req) => {
  const s = await userSession(id(req));
  let state: any;
  try {
    state = await waha.getSession(s.wahaSessionName);
  } catch (error) {
    if (!String(error).includes('WAHA 404')) throw error;
    state = await waha.createSession(s.wahaSessionName);
  }
  const status = String(state.status || 'STOPPED');
  if (status === 'STOPPED') await waha.start(s.wahaSessionName);
  else if (status === 'FAILED') await waha.restart(s.wahaSessionName);
  return { status: status === 'STOPPED' || status === 'FAILED' ? 'STARTING' : status };
});
app.post('/api/whatsapp/disconnect', schema('Desconectar WhatsApp', 'WhatsApp'), async (req) => {
  const s = await userSession(id(req));
  try {
    await waha.logout(s.wahaSessionName);
    await waha.stop(s.wahaSessionName);
  } catch (error) {
    if (!String(error).includes('WAHA 404')) throw error;
  }
  s.status = 'STOPPED';
  s.connectedNumber = undefined;
  await s.save();
  emit(id(req), 'session.status', { status: 'STOPPED' });
  return { ok: true };
});
app.post(
  '/api/whatsapp/request-code',
  {
    ...schema('Solicitar código de pareamento', 'WhatsApp'),
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
  },
  async (req, reply) => {
    const { phoneNumber } = z
      .object({
        phoneNumber: z
          .string()
          .regex(/^\d{10,15}$/, 'Informe o número com DDI e DDD, somente dígitos'),
      })
      .parse(req.body);
    const s = await userSession(id(req));
    const state: any = await waha.getSession(s.wahaSessionName);
    if (state.status !== 'SCAN_QR_CODE') {
      reply.code(409);
      return { error: 'Aguarde a sessão ficar pronta para conectar por código.' };
    }
    try {
      return await waha.requestCode(s.wahaSessionName, phoneNumber);
    } catch (error) {
      if (/WAHA (409|422|425)/.test(String(error))) {
        reply.code(409);
        return { error: 'O código não está disponível agora. Tente novamente ou use o QR Code.' };
      }
      throw error;
    }
  },
);
app.get('/api/whatsapp/qr', schema('QR de conexão', 'WhatsApp'), async (req, reply) => {
  const s = await userSession(id(req));
  const state: any = await waha.getSession(s.wahaSessionName);
  if (state.status !== 'SCAN_QR_CODE') {
    reply.code(202);
    reply.header('Cache-Control', 'no-store');
    return { status: state.status || 'STARTING', message: 'QR ainda não disponível' };
  }
  let png: Buffer;
  try {
    png = (await waha.qr(s.wahaSessionName)) as Buffer;
  } catch (error) {
    if (!/WAHA (404|409|425)/.test(String(error))) throw error;
    reply.code(202);
    reply.header('Cache-Control', 'no-store');
    return { status: 'SCAN_QR_CODE', message: 'QR ainda não disponível' };
  }
  reply.type('image/png');
  reply.header('Cache-Control', 'no-store');
  return png;
});
app.get('/api/conversations', schema('Listar conversas privadas', 'Conversations'), async (req) => {
  const query = z
    .object({
      search: z.string().max(100).optional(),
      state: z.enum(['AI', 'WAITING_HUMAN', 'HUMAN']).optional(),
      cursor: z.coerce.number().int().min(0).default(0),
    })
    .parse(req.query);
  const s = await userSession(id(req));
  let live: any;
  try {
    live = await waha.getSession(s.wahaSessionName);
  } catch {
    return { items: [], nextCursor: null };
  }
  if (live.status !== 'WORKING') return { items: [], nextCursor: null };
  const chats = await waha.chats(s.wahaSessionName, 100, query.cursor);
  const valid = chats
    .filter((c: any) => privateChat(c.id || c.chatId))
    .filter(
      (c: any) =>
        !query.search ||
        JSON.stringify([c.id, c.chatId, c.name, c.pushname])
          .toLowerCase()
          .includes(query.search.toLowerCase()),
    );
  const ids = valid.map((c: any) => c.id || c.chatId);
  const states = await Conversation.find({ userId: id(req), chatId: { $in: ids } }).lean();
  const map = new Map(states.map((c) => [c.chatId, c]));
  return {
    items: valid
      .map((c: any) => ({
        ...c,
        chatId: c.id || c.chatId,
        conversation: map.get(c.id || c.chatId) || { state: 'AI' },
      }))
      .filter((c: any) => !query.state || c.conversation.state === query.state),
    nextCursor: chats.length === 100 ? query.cursor + 100 : null,
  };
});
app.get(
  '/api/conversations/:id/messages',
  schema('Histórico sob demanda', 'Conversations'),
  async (req) => {
    const chatId = params(req);
    if (!privateChat(chatId)) throw new Error('Chat inválido');
    const query = z.object({ cursor: z.coerce.number().int().min(0).default(0) }).parse(req.query);
    const s = await userSession(id(req));
    const messages = await waha.messages(s.wahaSessionName, chatId, 30, query.cursor);
    return { items: messages, nextCursor: messages.length === 30 ? query.cursor + 30 : null };
  },
);
app.post(
  '/api/conversations/:id/send',
  schema('Enviar texto pelo painel', 'Conversations'),
  async (req) => {
    const chatId = params(req);
    if (!privateChat(chatId)) throw new Error('Chat inválido');
    const { text } = bodyText.parse(req.body);
    const s = await userSession(id(req));
    const settings = await userSettings(id(req));
    let c = await Conversation.findOne({ userId: id(req), chatId });
    if (!c) c = await Conversation.create({ userId: id(req), chatId });
    if (c.state === 'AI' && settings.manualPhoneBehavior === 'AUTO_TAKEOVER')
      await takeover(id(req), chatId, 'account', false);
    else if (c.state === 'AI' && settings.manualPhoneBehavior === 'TEMP_PAUSE')
      await Conversation.updateOne(
        { _id: c._id },
        {
          $set: {
            temporaryPauseUntil: new Date(Date.now() + settings.temporaryPauseMinutes * 60000),
          },
          $inc: { conversationVersion: 1 },
        },
      );
    const message = await send(id(req), chatId, text);
    const current = await Conversation.findOne({ userId: id(req), chatId });
    if (current?.state === 'HUMAN') {
      const due = new Date(Date.now() + settings.inactivityHours * 3600000);
      const updated = await Conversation.findOneAndUpdate(
        { _id: current._id },
        {
          $set: {
            lastAgentMessageAt: new Date(),
            warningDueAt: due,
            inactivityStage: 'waiting_warning',
          },
          $inc: { conversationVersion: 1 },
        },
        { new: true },
      );
      if (updated)
        await enqueue(
          id(req),
          String(updated._id),
          'inactivity_warning',
          updated.conversationVersion,
          due,
        );
    }
    emit(id(req), 'conversation.new-message', { chatId });
    return { message };
  },
);
app.post(
  '/api/conversations/:id/takeover',
  schema('Assumir atendimento', 'Conversations'),
  async (req) => {
    const { notify } = z.object({ notify: z.boolean().default(true) }).parse(req.body ?? {});
    return takeover(id(req), params(req), 'account', notify);
  },
);
app.post(
  '/api/conversations/:id/close',
  schema('Encerrar atendimento', 'Conversations'),
  async (req) => {
    const { notify } = z.object({ notify: z.boolean().default(true) }).parse(req.body ?? {});
    return close(id(req), params(req), 'manual', notify);
  },
);
app.post(
  '/api/conversations/:id/suggest-reply',
  schema('Sugerir resposta, sem envio', 'Conversations'),
  async (req) => {
    const chatId = params(req);
    if (!privateChat(chatId)) throw new Error('Chat inválido');
    const { messageId } = z.object({ messageId: z.string().min(1) }).parse(req.body);
    const s = await userSession(id(req));
    const history = await waha.messages(s.wahaSessionName, chatId, 30);
    const m = history.find((x) => x.id === messageId && !x.fromMe);
    if (!m) throw new Error('Mensagem não encontrada');
    return { text: await suggest(id(req), m.body || '', history) };
  },
);
app.get('/api/knowledge', schema('Listar tópicos', 'Knowledge'), async (req) => {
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
});
app.post('/api/knowledge', schema('Criar tópico', 'Knowledge'), async (req) => {
  const data = topicInput.parse(req.body);
  data.categories = await validCategories(id(req), data.categories);
  return KnowledgeTopic.create({ ...data, userId: id(req) });
});
app.patch('/api/knowledge/:id', schema('Editar tópico', 'Knowledge'), async (req) => {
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
});
app.delete('/api/knowledge/:id', schema('Excluir tópico', 'Knowledge'), async (req) => {
  const result = await KnowledgeTopic.deleteOne({
    _id: params(req),
    userId: id(req),
    source: { $ne: additionalInstructionsSource },
  });
  if (!result.deletedCount)
    throw new Error('Tópico não encontrado ou gerenciado pelas configurações');
  return { ok: true };
});
app.get('/api/categories', schema('Listar categorias', 'Categories'), async (req) => {
  await ensureCategories(id(req));
  return KnowledgeCategory.find({ userId: id(req) })
    .sort({ name: 1 })
    .lean();
});
app.post('/api/categories', schema('Criar categoria', 'Categories'), async (req, reply) => {
  await ensureCategories(id(req));
  const { name, enabled } = categoryInput.parse(req.body),
    normalizedName = categoryKey(name);
  if (await KnowledgeCategory.exists({ userId: id(req), normalizedName })) {
    reply.code(409);
    return { error: 'Categoria já cadastrada' };
  }
  try {
    return await KnowledgeCategory.create({
      userId: id(req),
      name,
      normalizedName,
      enabled: enabled ?? true,
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      reply.code(409);
      return { error: 'Categoria já cadastrada' };
    }
    throw error;
  }
});
app.patch('/api/categories/:id', schema('Editar categoria', 'Categories'), async (req, reply) => {
  await ensureCategories(id(req));
  const categoryId = params(req);
  if (!mongoose.isValidObjectId(categoryId)) {
    reply.code(404);
    return { error: 'Categoria não encontrada' };
  }
  const category = await KnowledgeCategory.findOne({ _id: categoryId, userId: id(req) });
  if (!category) {
    reply.code(404);
    return { error: 'Categoria não encontrada' };
  }
  const { name, enabled } = categoryInput.parse(req.body),
    normalizedName = categoryKey(name);
  if (
    category.normalizedName !== normalizedName &&
    (await KnowledgeCategory.exists({ userId: id(req), normalizedName }))
  ) {
    reply.code(409);
    return { error: 'Categoria já cadastrada' };
  }
  const oldName = category.name,
    oldEnabled = category.enabled;
  try {
    category.name = name;
    category.normalizedName = normalizedName;
    if (enabled !== undefined) category.enabled = enabled;
    await category.save();
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      reply.code(409);
      return { error: 'Categoria já cadastrada' };
    }
    throw error;
  }
  try {
    if (name !== oldName) await renameTopicCategory(id(req), oldName, name);
  } catch (error) {
    await KnowledgeCategory.updateOne(
      { _id: category._id, name },
      { $set: { name: oldName, normalizedName: categoryKey(oldName), enabled: oldEnabled } },
    );
    throw error;
  }
  return category;
});
app.delete('/api/categories/:id', schema('Excluir categoria', 'Categories'), async (req, reply) => {
  await ensureCategories(id(req));
  const categoryId = params(req);
  if (!mongoose.isValidObjectId(categoryId)) {
    reply.code(404);
    return { error: 'Categoria não encontrada' };
  }
  const category = await KnowledgeCategory.findOne({ _id: categoryId, userId: id(req) });
  if (!category) {
    reply.code(404);
    return { error: 'Categoria não encontrada' };
  }
  if (await KnowledgeTopic.exists({ userId: id(req), categories: category.name })) {
    reply.code(409);
    return { error: 'Categoria em uso por tópicos. Altere esses tópicos antes de excluir.' };
  }
  await category.deleteOne();
  return { ok: true };
});
app.post(
  '/api/knowledge/generate-draft',
  schema('Gerar rascunho sem salvar', 'Knowledge'),
  async (req) => {
    const input = z
      .object({
        question: z.string().max(500).optional(),
        notes: z.string().max(3000).optional(),
      })
      .parse(req.body ?? {});
    const question = (input.question || '').trim();
    const notes = (input.notes || '').trim();
    if (!question && !notes) {
      throw Object.assign(
        new Error('Informe a pergunta do cliente ou as informações verificadas.'),
        { statusCode: 400 },
      );
    }
    return draft(id(req), question, notes);
  },
);
app.post(
  '/api/knowledge/suggest-from-conversations',
  {
    ...schema('Sugerir tópicos de conversas sem salvar', 'Knowledge'),
    config: { rateLimit: { max: 2, timeWindow: '1 minute' } },
  },
  async (req, reply) => {
    const { count } = z
      .object({ count: z.number().int().min(1).max(100).default(20) })
      .parse(req.body || {});
    const deadline = Date.now() + 80000;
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
    if (live.status !== 'WORKING') {
      reply.code(409);
      return { error: 'Conecte o WhatsApp para analisar as conversas.' };
    }
    const chats: any[] = [];
    for (let offset = 0; offset < 2000 && chats.length < count; offset += 100) {
      const page = await waha.chats(session.wahaSessionName, 100, offset);
      chats.push(...page.filter((c: any) => privateChat(String(c.id || c.chatId || ''))));
      if (page.length < 100) break;
    }
    const recent = chats
      .sort(
        (a, b) =>
          Number(b.lastMessage?.timestamp || b.timestamp || 0) -
          Number(a.lastMessage?.timestamp || a.timestamp || 0),
      )
      .slice(0, count);
    const evidence = [];
    let failedChats = 0;
    for (let i = 0; i < recent.length; i += 8) {
      if (Date.now() > deadline - 45000) {
        failedChats += recent.length - i;
        break;
      }
      const group = recent.slice(i, i + 8);
      const results = await Promise.allSettled(
        group.map(async (c: any, j: number) => {
          const chatId = String(c.id || c.chatId);
          const messages = await waha.messages(session.wahaSessionName, chatId, 20);
          return prepareEvidence(
            chatId,
            String(c.name || c.pushname || `Conversa ${i + j + 1}`),
            `C${i + j + 1}`,
            messages,
          );
        }),
      );
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) evidence.push(result.value);
        else if (result.status === 'rejected') failedChats++;
      }
    }
    if (!evidence.length) {
      if (failedChats === recent.length && recent.length)
        throw new Error('Não foi possível consultar as mensagens no WhatsApp');
      return { suggestions: [], scannedChats: recent.length, failedChats, failedBatches: 0 };
    }
    const existing = await KnowledgeTopic.find({ userId: id(req) })
      .select('title')
      .lean();
    const result = await suggestKnowledgeTopics(
      id(req),
      evidence,
      existing.map((t) => t.title),
      { deadline },
    );
    return { ...result, scannedChats: recent.length, failedChats };
  },
);
app.post(
  '/api/webhooks/waha',
  { ...schema('Webhook interno WAHA', 'Internal'), config: { rateLimit: false }, logLevel: 'warn' },
  async (req, reply) => {
    const token = req.headers['x-atendia-webhook-secret'];
    if (typeof token !== 'string' || !safeEqual(token, config.WAHA_WEBHOOK_SECRET)) {
      reply.code(403);
      return { error: 'Forbidden' };
    }
    await onWahaEvent(req.body);
    return { ok: true };
  },
);
app.get('/ws', { websocket: true }, (socket, req) => {
  const userId = id(req);
  (socket as any).userId = userId;
  socket.send(JSON.stringify({ event: 'ready', data: { userId } }));
});
await mongoose.connect(config.MONGO_URL);
await migrateLegacyCommands();
await migrateTopicCategories();
await migrateCategories();
await migrateAdditionalInstructionsTopics();
startJobs();
if (process.env.NODE_ENV === 'production') {
  const root = fileURLToPath(new URL('../../web/dist/', import.meta.url));
  if (!existsSync(root)) throw new Error('Build web ausente. Execute npm run build.');
  await app.register(staticFiles, { root, prefix: '/' });
}
await app.listen({ host: config.API_HOST, port: config.API_PORT });
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, async () => {
    stopJobs();
    await app.close();
    await mongoose.disconnect();
    process.exit(0);
  });
