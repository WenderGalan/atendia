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
  CustomerAddress,
  StandaloneDelivery,
  Order,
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
  const deliverySettings = await call('/settings', 'PUT', ca, {
    ...saved,
    deliveryQuoteEnabled: true,
    uberCustomerId: 'customer-smoke',
    uberClientId: 'client-smoke',
    uberClientSecret: 'secret-smoke',
    storeAddress: {
      street: 'Rua da Loja',
      number: '10',
      complement: '',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '79000-000',
      reference: '',
    },
  });
  if (!deliverySettings.ok) throw new Error('Delivery settings failed');
  const deliverySaved = await (await call('/settings', 'GET', ca)).json();
  if (
    'uberClientSecret' in deliverySaved ||
    !deliverySaved.uberClientSecretSet ||
    !deliverySaved.deliveryQuoteConfigured
  )
    throw new Error('Uber client secret leaked or was not saved');
  const incompleteStore = await call('/settings', 'PUT', ca, {
    ...deliverySaved,
    storeAddress: { ...deliverySaved.storeAddress, postalCode: '' },
  });
  if (!incompleteStore.ok) throw new Error('Incomplete store address rejected');
  const incompleteSaved = await (await call('/settings', 'GET', ca)).json();
  if (incompleteSaved.deliveryQuoteConfigured)
    throw new Error('Uber quote configured without store postal code');
  if (!(await call('/settings', 'PUT', ca, deliverySaved)).ok)
    throw new Error('Store address could not be restored');

  const deliveries = await call('/deliveries', 'GET', ca);
  const deliveriesBody = await deliveries.json();
  if (
    !deliveries.ok ||
    deliveriesBody.providers?.ninetyNine?.comingSoon !== true ||
    deliveriesBody.providers?.uber?.configured !== true
  )
    throw new Error('Delivery providers payload failed');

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

  const order = await Order.create({
    userId: a._id,
    conversationId: new mongoose.Types.ObjectId(),
    chatId: '5511777777777@c.us',
    draftId: `smoke-order-${Date.now()}`,
    status: 'AWAITING_REVIEW',
    items: [{ description: 'Ração', quantity: '2', notes: '' }],
    fulfillment: 'DELIVERY',
    address: {
      street: 'Rua A',
      number: '10',
      complement: '',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '',
      reference: '',
    },
    scheduleText: 'hoje às 19h',
    notes: '',
    summary: 'Itens: 2x Ração\nEntrega: Rua A, 10, Centro, Campo Grande\nQuando: hoje às 19h',
  });
  const orderList = await call('/orders?status=AWAITING_REVIEW', 'GET', ca);
  if (
    !orderList.ok ||
    !(await orderList.json()).items.some((item) => item._id === String(order._id))
  )
    throw new Error('Order list failed');
  const orderListB = await call('/orders?status=AWAITING_REVIEW', 'GET', cb);
  if ((await orderListB.json()).items.length) throw new Error('Order leaked across accounts');
  const patchedOrder = await call(`/orders/${order._id}`, 'PATCH', ca, {
    items: [{ description: 'Ração', quantity: '2', notes: 'sem sachê' }],
    fulfillment: 'PICKUP',
    address: {
      street: 'Rua A',
      number: '10',
      complement: '',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '',
      reference: '',
    },
    scheduleText: 'amanhã às 10h',
    notes: 'Retirar na loja',
  });
  if (!patchedOrder.ok || (await patchedOrder.json()).fulfillment !== 'PICKUP')
    throw new Error('Order update failed');
  const confirmedOrder = await call(`/orders/${order._id}/confirm`, 'POST', ca, { notify: false });
  const confirmedOrderBody = await confirmedOrder.json();
  if (
    !confirmedOrder.ok ||
    confirmedOrderBody.order.status !== 'CONFIRMED' ||
    confirmedOrderBody.noticeSent !== true
  )
    throw new Error('Order confirm failed ' + JSON.stringify(confirmedOrderBody));
  const completedOrder = await call(`/orders/${order._id}/complete`, 'POST', ca);
  const completedOrderBody = await completedOrder.json();
  if (
    !completedOrder.ok ||
    completedOrderBody.order.status !== 'COMPLETED' ||
    !completedOrderBody.order.completedAt
  )
    throw new Error('Order complete failed ' + JSON.stringify(completedOrderBody));

  const secondOrder = await Order.create({
    userId: a._id,
    conversationId: new mongoose.Types.ObjectId(),
    chatId: '5511666666666@c.us',
    draftId: `smoke-order-cancel-${Date.now()}`,
    status: 'AWAITING_REVIEW',
    items: [{ description: 'Banho', quantity: '1', notes: '' }],
    fulfillment: 'PICKUP',
    address: {},
    scheduleText: 'sexta às 9h',
    notes: '',
    summary: 'Itens: 1x Banho\nRetirada na loja\nQuando: sexta às 9h',
  });
  const canceledOrder = await call(`/orders/${secondOrder._id}/cancel`, 'POST', ca, {
    notify: false,
    reason: 'Sem estoque',
  });
  const canceledOrderBody = await canceledOrder.json();
  if (
    !canceledOrder.ok ||
    canceledOrderBody.order.status !== 'CANCELED' ||
    canceledOrderBody.order.cancelReason !== 'Sem estoque' ||
    canceledOrderBody.noticeSent !== true
  )
    throw new Error('Order cancel failed ' + JSON.stringify(canceledOrderBody));

  const deleteResponse = await call(`/orders/${secondOrder._id}`, 'DELETE', ca);
  if (!deleteResponse.ok || (await Order.findById(secondOrder._id)))
    throw new Error('Order delete failed');

  const resumeConversation = await Conversation.create({
    userId: a._id,
    chatId: '5511666666666@c.us',
    state: 'WAITING_HUMAN',
    handoffReason: 'Pedido aguardando confirmação',
  });
  const resumeOrder = await Order.create({
    userId: a._id,
    chatId: resumeConversation.chatId,
    conversationId: resumeConversation._id,
    draftId: `smoke-resume-${Date.now()}`,
    status: 'AWAITING_REVIEW',
    items: [{ description: 'Teste', quantity: '1', notes: '' }],
    fulfillment: 'PICKUP',
    summary: 'Itens: 1x Teste\nRetirada na loja',
    origin: 'whatsapp',
  });
  const resumeCancel = await call(`/orders/${resumeOrder._id}/cancel`, 'POST', ca, {
    notify: false,
    reason: 'Teste de retomada',
  });
  const resumedConversation = await Conversation.findById(resumeConversation._id);
  if (!resumeCancel.ok || resumedConversation?.state !== 'AI')
    throw new Error('Order cancel did not resume the conversation to AI');

  const confirmConversation = await Conversation.create({
    userId: a._id,
    chatId: '5511777777777@c.us',
    state: 'WAITING_HUMAN',
    handoffReason: 'Pedido aguardando confirmação',
  });
  const confirmOrder = await Order.create({
    userId: a._id,
    chatId: confirmConversation.chatId,
    conversationId: confirmConversation._id,
    draftId: `smoke-confirm-resume-${Date.now()}`,
    status: 'AWAITING_REVIEW',
    items: [{ description: 'Teste', quantity: '1', notes: '' }],
    fulfillment: 'PICKUP',
    summary: 'Itens: 1x Teste\nRetirada na loja',
    origin: 'whatsapp',
  });
  const confirmResponse = await call(`/orders/${confirmOrder._id}/confirm`, 'POST', ca, {
    notify: false,
  });
  const confirmedConversation = await Conversation.findById(confirmConversation._id);
  if (!confirmResponse.ok || confirmedConversation?.state !== 'AI')
    throw new Error('Order confirm did not resume the conversation to AI');

  const finalizeConversation = await Conversation.create({
    userId: a._id,
    chatId: '5511999999998@c.us',
    state: 'WAITING_HUMAN',
    handoffReason: 'Sem necessidade de atendimento',
  });
  const finalizeResponse = await call(
    `/conversations/${encodeURIComponent(finalizeConversation.chatId)}/close`,
    'POST',
    ca,
    { notify: false },
  );
  const finalizeBody = await finalizeResponse.json();
  const finalizedConversation = await Conversation.findById(finalizeConversation._id);
  if (
    !finalizeResponse.ok ||
    finalizeBody.state !== 'AI' ||
    finalizedConversation?.state !== 'AI' ||
    !finalizedConversation.closedAt
  )
    throw new Error('Finalize from WAITING_HUMAN did not close the conversation');

  const inactivityConversation = await Conversation.create({
    userId: a._id,
    chatId: '5511555555555@c.us',
    state: 'HUMAN',
    inactivityStage: 'waiting_warning',
    warningDueAt: new Date(),
  });
  const inactivityJob = await AutomationJob.create({
    userId: a._id,
    conversationId: inactivityConversation._id,
    kind: 'inactivity_warning',
    dueAt: new Date(Date.now() + 3600000),
    status: 'pending',
    dedupeKey: `smoke-inactivity-${Date.now()}`,
    payload: { version: inactivityConversation.conversationVersion },
  });
  const settingsForInactivity = await (await call('/settings', 'GET', ca)).json();
  const disableAutomation = await call('/settings', 'PUT', ca, {
    ...settingsForInactivity,
    automationEnabled: false,
  });
  if (!disableAutomation.ok) throw new Error('Disable automation failed');
  const jobAfter = await AutomationJob.findById(inactivityJob._id);
  const conversationAfter = await Conversation.findById(inactivityConversation._id);
  if (jobAfter?.status !== 'cancelled' || conversationAfter?.inactivityStage !== 'none')
    throw new Error('Inactivity jobs were not cancelled with automation off');

  const blockedPaymentOrder = await Order.create({
    userId: a._id,
    conversationId: new mongoose.Types.ObjectId(),
    chatId: '5511444444444@c.us',
    draftId: `smoke-payment-blocked-${Date.now()}`,
    status: 'CONFIRMED',
    items: [{ description: 'Consulta', quantity: '1', notes: '' }],
    fulfillment: 'PICKUP',
    address: {},
    scheduleText: 'amanhã às 9h',
    notes: '',
    summary: 'Itens: 1x Consulta\nRetirada na loja\nQuando: amanhã às 9h',
    orderValueCents: 0,
    deliveryFeeCents: 0,
    totalCents: 0,
  });
  const blockedPayment = await call(`/orders/${blockedPaymentOrder._id}/payment`, 'POST', ca, {
    orderValueCents: 0,
  });
  if (blockedPayment.status !== 400)
    throw new Error('Zero-total payment was accepted ' + blockedPayment.status);

  const deliveryOnlyOrder = await Order.create({
    userId: a._id,
    conversationId: new mongoose.Types.ObjectId(),
    chatId: '5511333333333@c.us',
    draftId: `smoke-payment-delivery-${Date.now()}`,
    status: 'CONFIRMED',
    items: [{ description: 'Ração', quantity: '1', notes: '' }],
    fulfillment: 'DELIVERY',
    address: {
      street: 'Rua A',
      number: '10',
      complement: '',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '79000-000',
      reference: '',
    },
    scheduleText: 'amanhã às 10h',
    notes: '',
    summary:
      'Itens: 1x Ração\nEntrega: Rua A, 10, Centro, Campo Grande/MS, CEP 79000-000\nQuando: amanhã às 10h',
    orderValueCents: 0,
    deliveryFeeCents: 1250,
    totalCents: 1250,
    quote: {
      provider: 'uber',
      externalId: `quote-payment-${Date.now()}`,
      feeCents: 1250,
      currency: 'BRL',
      quotedAt: new Date().toISOString(),
    },
  });
  const deliveryOnlyPayment = await call(`/orders/${deliveryOnlyOrder._id}/payment`, 'POST', ca, {
    orderValueCents: 0,
  });
  const deliveryOnlyBody = await deliveryOnlyPayment.json();
  if (
    !deliveryOnlyPayment.ok ||
    deliveryOnlyBody.order?.totalCents !== 1250 ||
    !deliveryOnlyBody.order?.paymentConfirmedAt
  )
    throw new Error('Delivery-only payment failed ' + JSON.stringify(deliveryOnlyBody));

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
      deliverySecretHidden: true,
      logoutRevoked: true,
      webhookDeduped: true,
      takeoverSerialized: true,
      httpTakeoverNoticeFailure: true,
      httpCloseNoticeFailure: true,
      takeoverWithoutMongoRecord: true,
      orders: true,
      orderCompleted: true,
      orderDeleted: true,
      paymentGuard: true,
      cancelResumesAI: true,
      confirmResumesAI: true,
      closeFromWaiting: true,
      inactivityStopped: true,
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
    CustomerAddress.deleteMany({ userId: { $in: ids } }),
    StandaloneDelivery.deleteMany({ userId: { $in: ids } }),
    Order.deleteMany({ userId: { $in: ids } }),
  ]);
  await mongoose.disconnect();
}
