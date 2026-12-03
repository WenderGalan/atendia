import argon2 from 'argon2';
import { config } from '../apps/api/dist/config.js';
import { takeover } from '../apps/api/dist/engine.js';
import {
  mongoose,
  User,
  KnowledgeTopic,
  KnowledgeCategory,
  Settings,
  WhatsappSession,
  Conversation,
  AutomationJob,
} from '../apps/api/dist/models.js';
const origin = config.WEB_ORIGIN;
const password = 'TemporaryTestPassword123!';
await mongoose.connect(config.MONGO_URL);
const a = await User.create({
  name: 'Teste A',
  login: 'test_a_' + Date.now(),
  passwordHash: await argon2.hash(password),
});
const b = await User.create({
  name: 'Teste B',
  login: 'test_b_' + Date.now(),
  passwordHash: await argon2.hash(password),
});
try {
  const login = async (user) =>
    fetch(`${process.env.API_BASE || 'http://127.0.0.1:8787'}/api/auth/login`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: user.login, password }),
    });
  const ra = await login(a),
    rb = await login(b);
  if (!ra.ok || !rb.ok) throw new Error('Login failed');
  const ca = ra.headers.get('set-cookie').split(';')[0],
    cb = rb.headers.get('set-cookie').split(';')[0];
  const call = (path, method, cookie, body) =>
    fetch(`${process.env.API_BASE || 'http://127.0.0.1:8787'}/api${path}`, {
      method,
      headers: {
        Origin: origin,
        Cookie: cookie,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const initialCategories = await (await call('/categories', 'GET', ca)).json();
  if (initialCategories.length !== 9) throw new Error('Default categories not seeded');
  const unusedDefault = initialCategories.find((item) => item.name === 'Horários');
  if (!unusedDefault || !(await call(`/categories/${unusedDefault._id}`, 'DELETE', ca)).ok)
    throw new Error('Unused default category cannot be deleted');
  if (
    (await (await call('/categories', 'GET', ca)).json()).some((item) => item.name === 'Horários')
  )
    throw new Error('Deleted default category was seeded again');
  const categoryResponse = await call('/categories', 'POST', ca, { name: 'Loja' });
  if (!categoryResponse.ok) throw new Error('Create category failed ' + categoryResponse.status);
  const category = await categoryResponse.json();
  if ((await call('/categories', 'POST', ca, { name: ' loja ' })).status !== 409)
    throw new Error('Duplicate category accepted');
  const categoriesB = await (await call('/categories', 'GET', cb)).json();
  if (categoriesB.some((item) => item.name === 'Loja'))
    throw new Error('Category leaked across accounts');
  const topic = await call('/knowledge', 'POST', ca, {
    title: 'Entrega',
    categories: ['Loja', 'Entrega'],
    answer: 'Retirada local',
    alternativeQuestions: [],
    keywords: [],
    enabled: true,
  });
  if (!topic.ok) throw new Error('Create topic failed ' + topic.status);
  if ((await call(`/categories/${category._id}`, 'DELETE', ca)).status !== 409)
    throw new Error('Category in use deleted');
  const renamed = await call(`/categories/${category._id}`, 'PATCH', ca, { name: 'Lojas' });
  if (!renamed.ok) throw new Error('Rename category failed ' + renamed.status);
  const renamedTopic = await KnowledgeTopic.findOne({ userId: a._id, title: 'Entrega' }).lean();
  if (!renamedTopic?.categories.includes('Lojas') || !renamedTopic.categories.includes('Entrega'))
    throw new Error('Topic categories not renamed');
  if (
    (
      await call('/knowledge', 'POST', ca, {
        title: 'Inválido',
        categories: ['Inexistente'],
        answer: 'Resposta',
      })
    ).status !== 400
  )
    throw new Error('Unknown category accepted');
  const listB = await call('/knowledge', 'GET', cb);
  const itemsB = await listB.json();
  if (itemsB.length) throw new Error('Account isolation failed');
  const listA = await call('/knowledge', 'GET', ca);
  if ((await listA.json()).length !== 1) throw new Error('Topic not visible to owner');
  const settings = await call('/settings', 'GET', ca);
  if (!settings.ok) throw new Error('Settings failed');
  const current = await settings.json();
  if (
    !current.aiConfigured ||
    !current.audioConfigured ||
    'openRouterApiKeyEncrypted' in current ||
    'textModel' in current ||
    'transcriptionModel' in current
  )
    throw new Error('Server OpenRouter config leaked or unavailable');
  const updated = await call('/settings', 'PUT', ca, {
    ...current,
    commandAssume: [' /ASSUMIR ', '/pegar', ''],
    commandClose: ['/encerrar', ' /finalizar '],
  });
  if (!updated.ok) throw new Error('Multiple commands rejected ' + updated.status);
  const saved = await (await call('/settings', 'GET', ca)).json();
  if (
    saved.commandAssume.join(',') !== '/assumir,/pegar' ||
    saved.commandClose.join(',') !== '/encerrar,/finalizar'
  )
    throw new Error('Multiple commands not normalized');
  const conflict = await call('/settings', 'PUT', ca, { ...saved, commandClose: ['/pegar'] });
  if (conflict.status !== 400) throw new Error('Command conflict accepted');
  const emptyChats = await call('/conversations', 'GET', cb);
  if (!emptyChats.ok || (await emptyChats.json()).items.length)
    throw new Error('Disconnected conversation list failed');
  const session = await WhatsappSession.create({ userId: a._id, wahaSessionName: `user_${a._id}` });
  const event = {
    event: 'message.any',
    session: session.wahaSessionName,
    payload: {
      id: 'smoke_1',
      chatId: '5511999999999@c.us',
      fromMe: false,
      body: 'Olá',
      timestamp: Math.floor(Date.now() / 1000),
    },
  };
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`${process.env.API_BASE || 'http://127.0.0.1:8787'}/api/webhooks/waha`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Atendia-Webhook-Secret': config.WAHA_WEBHOOK_SECRET,
      },
      body: JSON.stringify(event),
    });
    if (!r.ok) throw new Error('Webhook failed');
  }
  const own = await Conversation.findOne({ userId: a._id, chatId: event.payload.chatId });
  if (!own || own.conversationVersion !== 1 || own.recentEventIds.length !== 1)
    throw new Error('Webhook deduplication failed');
  if (await Conversation.countDocuments({ userId: b._id }))
    throw new Error('Webhook account isolation failed');
  await Conversation.updateOne(
    { _id: own._id },
    { $set: { sendLeaseUntil: new Date(Date.now() + 1500) } },
  );
  const started = Date.now();
  setTimeout(
    () => Conversation.updateOne({ _id: own._id }, { $unset: { sendLeaseUntil: 1 } }),
    350,
  );
  const human = await takeover(String(a._id), own.chatId, 'account', false);
  if (human.state !== 'HUMAN' || Date.now() - started < 250)
    throw new Error('Takeover did not wait for send lease');
  await Conversation.updateOne({ _id: own._id }, { $set: { state: 'AI' } });
  const takeoverResponse = await call(
    `/conversations/${encodeURIComponent(own.chatId)}/takeover`,
    'POST',
    ca,
  );
  const takeoverBody = await takeoverResponse.json();
  if (
    takeoverResponse.status !== 200 ||
    takeoverBody.state !== 'HUMAN' ||
    takeoverBody.noticeSent !== false ||
    (await Conversation.findById(own._id))?.state !== 'HUMAN'
  )
    throw new Error(
      'HTTP takeover did not preserve state after notice failure ' +
        JSON.stringify({ status: takeoverResponse.status, body: takeoverBody }),
    );
  const closeResponse = await call(
    `/conversations/${encodeURIComponent(own.chatId)}/close`,
    'POST',
    ca,
  );
  const closeBody = await closeResponse.json();
  if (closeResponse.status !== 200 || closeBody.state !== 'AI' || closeBody.noticeSent !== false)
    throw new Error(
      'HTTP close did not preserve state after notice failure ' +
        JSON.stringify({ status: closeResponse.status, body: closeBody }),
    );
  const unregisteredChat = '5511888888888@c.us';
  const firstTakeover = await call(
    `/conversations/${encodeURIComponent(unregisteredChat)}/takeover`,
    'POST',
    ca,
  );
  const firstTakeoverBody = await firstTakeover.json();
  if (
    firstTakeover.status !== 200 ||
    firstTakeoverBody.state !== 'HUMAN' ||
    !(await Conversation.exists({ userId: a._id, chatId: unregisteredChat }))
  )
    throw new Error(
      'Takeover failed for WAHA chat without MongoDB record ' +
        JSON.stringify({ status: firstTakeover.status, body: firstTakeoverBody }),
    );
  if (await Conversation.exists({ userId: b._id, chatId: unregisteredChat }))
    throw new Error('Takeover leaked across accounts');

  const logout = await call('/auth/logout', 'POST', ca);
  if (!logout.ok) throw new Error('Logout failed ' + logout.status);
  const after = await call('/auth/me', 'GET', ca);
  if (after.status !== 401) throw new Error('Session not revoked');
  const health = await fetch(`${process.env.API_BASE || 'http://127.0.0.1:8787'}/api/health`);
  console.log(
    JSON.stringify({
      login: [ra.status, rb.status],
      isolation: true,
      settingsCommands: true,
      envOnlyOpenRouter: true,
      logoutRevoked: true,
      webhookDeduped: true,
      takeoverSerialized: true,
      httpTakeoverNoticeFailure: true,
      httpCloseNoticeFailure: true,
      takeoverWithoutMongoRecord: true,
      health: await health.json(),
    }),
  );
} finally {
  const ids = [a._id, b._id];
  await Promise.all([
    User.deleteMany({ _id: { $in: ids } }),
    KnowledgeTopic.deleteMany({ userId: { $in: ids } }),
    KnowledgeCategory.deleteMany({ userId: { $in: ids } }),
    Settings.deleteMany({ userId: { $in: ids } }),
    WhatsappSession.deleteMany({ userId: { $in: ids } }),
    Conversation.deleteMany({ userId: { $in: ids } }),
    AutomationJob.deleteMany({ userId: { $in: ids } }),
  ]);
  await mongoose.disconnect();
}
