import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { config } from '../../config.js';
import {
  AutomationJob,
  Conversation,
  MercadoPagoConnection,
  Settings,
  userSettings,
} from '../../db/models.js';
import {
  generateAttendantSchedule,
  generateSettingsMessage,
  improveAutomaticReplyFooter,
  settingsMessageFields,
  validateModels,
} from '../../ai.js';
import { emptyAttendantSchedule } from '../../services/attendantSchedule.js';
import { syncAdditionalInstructionsTopic } from '../../services/additionalInstructionsTopic.js';
import { normalizeCommands, storedCommands } from '../../services/rules.js';
import { clearUberTokenCache, isUberAddressComplete } from '../../delivery/uberDirect.js';
import { DELIVERY_DEFAULT_MESSAGES } from '../../delivery/statusNotice.js';
import { normalizeWaitingAlertMinutes, waitingAlertEnabled } from '../../services/waitingAlerts.js';
import { normalizeOrderScheduledNotifyMinutes } from '../../services/orderScheduleAlerts.js';
import { notificationEnabled } from '../../services/notifications.js';
import {
  MercadoPagoError,
  mercadoPagoWebhookUrl,
  validateMercadoPagoToken,
} from '../../integrations/mercadoPago.js';
import { id } from '../context.js';
import { settingsInput } from '../schemas/settings.schema.js';

export async function getSettings(req: FastifyRequest) {
  const s = (await userSettings(id(req))).toObject() as any;
  const connection = s.mercadoPagoConnectionId
    ? await MercadoPagoConnection.findOne({
        _id: s.mercadoPagoConnectionId,
        userId: id(req),
      }).lean()
    : null;
  const uberClientSecretSet = !!s.uberClientSecret;
  const uberWebhookSecretSet = !!s.uberWebhookSecret;
  delete s.openRouterApiKeyEncrypted;
  delete s.textModel;
  delete s.transcriptionModel;
  delete s.uberClientSecret;
  delete s.uberWebhookSecret;
  return {
    ...s,
    deliveryNotifyRequested: s.deliveryNotifyRequested !== false,
    deliveryNotifyPickup: s.deliveryNotifyPickup !== false,
    deliveryNotifyInTransit: s.deliveryNotifyInTransit !== false,
    deliveryNotifyDelivered: s.deliveryNotifyDelivered !== false,
    deliveryNotifyCanceled: s.deliveryNotifyCanceled !== false,
    deliveryCustomerNotifyRequested: s.deliveryCustomerNotifyRequested === true,
    deliveryCustomerNotifyPickup: s.deliveryCustomerNotifyPickup === true,
    deliveryCustomerNotifyInTransit: s.deliveryCustomerNotifyInTransit === true,
    deliveryCustomerNotifyDelivered: s.deliveryCustomerNotifyDelivered === true,
    deliveryCustomerNotifyCanceled: s.deliveryCustomerNotifyCanceled === true,
    deliveryRequestedMessage: s.deliveryRequestedMessage || DELIVERY_DEFAULT_MESSAGES.requested,
    deliveryPickupMessage: s.deliveryPickupMessage || DELIVERY_DEFAULT_MESSAGES.pickup,
    deliveryInTransitMessage: s.deliveryInTransitMessage || DELIVERY_DEFAULT_MESSAGES.in_transit,
    deliveryDeliveredMessage: s.deliveryDeliveredMessage || DELIVERY_DEFAULT_MESSAGES.delivered,
    deliveryCanceledMessage: s.deliveryCanceledMessage || DELIVERY_DEFAULT_MESSAGES.canceled,
    mercadoPagoEnabled: s.mercadoPagoEnabled === true,
    mercadoPagoConnectionId: connection ? String(connection._id) : '',
    mercadoPagoAccountLabel: connection?.accountLabel || '',
    mercadoPagoEnvironment: connection
      ? connection.environment === 'test' || /^TESTUSER/i.test(connection.accountLabel || '')
        ? 'test'
        : 'production'
      : '',
    mercadoPagoAccessTokenSet: !!connection?.accessToken,
    mercadoPagoWebhookSecretSet: !!connection?.webhookSecret,
    mercadoPagoWebhookVerifiedAt: connection?.webhookVerifiedAt || null,
    mercadoPagoWebhookUrl: connection ? mercadoPagoWebhookUrl(String(connection._id)) : '',
    mercadoPagoPublicApiConfigured: !!config.PUBLIC_API_URL,
    mercadoPagoConfigured: !!(
      connection &&
      connection.accessToken &&
      connection.webhookSecret &&
      config.PUBLIC_API_URL
    ),
    mercadoPagoLinkExpiryMinutes: s.mercadoPagoLinkExpiryMinutes || 1440,
    paymentNotifyEnabled: notificationEnabled(s.paymentNotifyEnabled),
    orderReceivedNotifyEnabled: s.orderReceivedNotifyEnabled !== false,
    orderConfirmedNotifyEnabled: s.orderConfirmedNotifyEnabled !== false,
    orderCanceledNotifyEnabled: s.orderCanceledNotifyEnabled !== false,
    paymentCustomerNotifyEnabled: s.paymentCustomerNotifyEnabled !== false,
    paymentApprovedMessage:
      s.paymentApprovedMessage ||
      'Recebemos o pagamento do pedido #{{numero_pedido}} no valor de {{valor}}. Obrigado!',
    attendantScheduleEnabled: s.attendantScheduleEnabled || false,
    attendantSchedule:
      s.attendantSchedule?.length === 7 ? s.attendantSchedule : emptyAttendantSchedule(),
    attendantTimeZone: config.BUSINESS_TIME_ZONE,
    automaticReplyFooter: s.automaticReplyFooter || '',
    commandAssume: storedCommands(s.commandAssume, '/assumir'),
    commandClose: storedCommands(s.commandClose, '/encerrar'),
    handoffNotifyEnabled: notificationEnabled(s.handoffNotifyEnabled),
    orderNotifyEnabled: notificationEnabled(s.orderNotifyEnabled),
    orderScheduledNotifyEnabled: notificationEnabled(s.orderScheduledNotifyEnabled),
    orderScheduledNotifyMinutes: normalizeOrderScheduledNotifyMinutes(
      s.orderScheduledNotifyMinutes,
    ),
    knowledgeCompletedNotifyEnabled: notificationEnabled(s.knowledgeCompletedNotifyEnabled),
    knowledgeFailedNotifyEnabled: notificationEnabled(s.knowledgeFailedNotifyEnabled),
    waitingAlertEnabled: waitingAlertEnabled(s.waitingAlertEnabled),
    waitingAlertMinutes: normalizeWaitingAlertMinutes(s.waitingAlertMinutes),
    aiConfigured: !!(config.OPENROUTER_API_KEY && config.OPENROUTER_TEXT_MODEL),
    audioConfigured: !!(config.OPENROUTER_API_KEY && config.OPENROUTER_TRANSCRIPTION_MODEL),
    imageConfigured: !!(config.OPENROUTER_API_KEY && config.OPENROUTER_IMAGE_MODEL),
    uberClientSecretSet,
    uberWebhookSecretSet,
    deliveryQuoteConfigured: !!(
      s.uberCustomerId &&
      s.uberClientId &&
      uberClientSecretSet &&
      isUberAddressComplete(s.storeAddress)
    ),
  };
}

export async function updateSettings(req: FastifyRequest) {
  const data = settingsInput.parse(req.body);
  data.commandAssume = normalizeCommands(data.commandAssume);
  data.commandClose = normalizeCommands(data.commandClose);
  if (data.commandAssume.some((command) => data.commandClose.includes(command)))
    throw new Error('Comandos de assumir e encerrar em conflito');
  const old = await userSettings(id(req));
  const {
    uberClientSecret,
    uberWebhookSecret,
    handoffNotifyEnabled: handoffNotifyEnabledInput,
    orderNotifyEnabled: orderNotifyEnabledInput,
    orderScheduledNotifyEnabled: orderScheduledNotifyEnabledInput,
    orderScheduledNotifyMinutes: orderScheduledNotifyMinutesInput,
    knowledgeCompletedNotifyEnabled: knowledgeCompletedNotifyEnabledInput,
    knowledgeFailedNotifyEnabled: knowledgeFailedNotifyEnabledInput,
    paymentNotifyEnabled: paymentNotifyEnabledInput,
    waitingAlertEnabled: enabledWaitingAlert,
    waitingAlertMinutes: waitingAlertMinutesInput,
    mercadoPagoAccessToken,
    mercadoPagoWebhookSecret,
    ...settingsUpdate
  } = data;
  let connectionId = old.mercadoPagoConnectionId ?? null;
  const oldConnection = connectionId
    ? await MercadoPagoConnection.findOne({ _id: connectionId, userId: id(req) })
    : null;
  const suppliedToken = mercadoPagoAccessToken.trim();
  const suppliedWebhookSecret = mercadoPagoWebhookSecret.trim();
  const paymentSettingsFailure = (message: string, status = 400) =>
    Object.assign(new Error(message), { statusCode: status });
  if (suppliedToken) {
    let account;
    try {
      account = await validateMercadoPagoToken(suppliedToken);
    } catch (error) {
      if (error instanceof MercadoPagoError)
        throw paymentSettingsFailure(error.message, error.status === 401 ? 400 : error.status);
      throw error;
    }
    if (
      oldConnection &&
      oldConnection.accountId === account.id &&
      oldConnection.accessToken === suppliedToken
    ) {
      // A mesma credencial mantém a conexão e, principalmente, a URL do webhook já
      // cadastrada no Mercado Pago. O segredo pode ser cadastrado depois do token.
      oldConnection.accountLabel = account.label;
      oldConnection.environment = account.environment;
      oldConnection.validatedAt = new Date();
      if (suppliedWebhookSecret && suppliedWebhookSecret !== oldConnection.webhookSecret) {
        oldConnection.webhookSecret = suppliedWebhookSecret;
        oldConnection.set('webhookVerifiedAt', null);
      }
      await oldConnection.save();
    } else {
      const webhookSecret =
        suppliedWebhookSecret ||
        (oldConnection?.accountId === account.id ? oldConnection.webhookSecret : '') ||
        '';
      const connection = await MercadoPagoConnection.create({
        userId: id(req),
        accountId: account.id,
        accountLabel: account.label,
        environment: account.environment,
        accessToken: suppliedToken,
        webhookSecret,
        validatedAt: new Date(),
      });
      connectionId = connection._id;
    }
  } else if (
    suppliedWebhookSecret &&
    oldConnection &&
    suppliedWebhookSecret !== oldConnection.webhookSecret
  ) {
    oldConnection.webhookSecret = suppliedWebhookSecret;
    oldConnection.set('webhookVerifiedAt', null);
    await oldConnection.save();
  }
  if (data.mercadoPagoEnabled) {
    const activeConnection = connectionId
      ? await MercadoPagoConnection.findOne({ _id: connectionId, userId: id(req) }).lean()
      : null;
    if (!activeConnection?.accessToken || !activeConnection?.webhookSecret)
      throw paymentSettingsFailure(
        'Configure e valide as credenciais do Mercado Pago antes de habilitar.',
      );
    if (!config.PUBLIC_API_URL)
      throw paymentSettingsFailure(
        'Configure a URL pública da API antes de habilitar o Mercado Pago.',
      );
  }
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
  await Settings.updateOne(
    { userId: id(req) },
    {
      $set: {
        ...settingsUpdate,
        ...(connectionId ? { mercadoPagoConnectionId: connectionId } : {}),
        handoffNotifyEnabled:
          handoffNotifyEnabledInput ?? notificationEnabled(old.handoffNotifyEnabled),
        orderNotifyEnabled: orderNotifyEnabledInput ?? notificationEnabled(old.orderNotifyEnabled),
        orderScheduledNotifyEnabled:
          orderScheduledNotifyEnabledInput ?? notificationEnabled(old.orderScheduledNotifyEnabled),
        orderScheduledNotifyMinutes:
          orderScheduledNotifyMinutesInput ??
          normalizeOrderScheduledNotifyMinutes(old.orderScheduledNotifyMinutes),
        knowledgeCompletedNotifyEnabled:
          knowledgeCompletedNotifyEnabledInput ??
          notificationEnabled(old.knowledgeCompletedNotifyEnabled),
        knowledgeFailedNotifyEnabled:
          knowledgeFailedNotifyEnabledInput ??
          notificationEnabled(old.knowledgeFailedNotifyEnabled),
        paymentNotifyEnabled:
          paymentNotifyEnabledInput ?? notificationEnabled(old.paymentNotifyEnabled),
        waitingAlertEnabled: enabledWaitingAlert ?? waitingAlertEnabled(old.waitingAlertEnabled),
        waitingAlertMinutes:
          waitingAlertMinutesInput ?? normalizeWaitingAlertMinutes(old.waitingAlertMinutes),
        ...(uberClientSecret.trim() ? { uberClientSecret: uberClientSecret.trim() } : {}),
        ...(uberWebhookSecret.trim() ? { uberWebhookSecret: uberWebhookSecret.trim() } : {}),
      },
    },
  );
  if (
    data.uberClientId !== old.uberClientId ||
    (uberClientSecret.trim() && uberClientSecret.trim() !== old.uberClientSecret)
  )
    clearUberTokenCache();
  if (!data.automationEnabled) {
    await AutomationJob.updateMany(
      {
        userId: id(req),
        kind: { $in: ['inactivity_warning', 'inactivity_close'] },
        status: 'pending',
      },
      { $set: { status: 'cancelled' } },
    );
    await Conversation.updateMany(
      { userId: id(req), inactivityStage: { $ne: 'none' } },
      { $set: { inactivityStage: 'none', warningDueAt: null, closeDueAt: null } },
    );
  }
  if (data.additionalInstructions !== old.additionalInstructions)
    await syncAdditionalInstructionsTopic(id(req), data.additionalInstructions);
  return { ok: true };
}

export async function testOpenRouter() {
  if (!config.OPENROUTER_API_KEY) throw new Error('Chave OpenRouter não configurada no .env');
  return validateModels(
    config.OPENROUTER_API_KEY,
    config.OPENROUTER_TEXT_MODEL,
    config.OPENROUTER_TRANSCRIPTION_MODEL,
  );
}

export async function generateMessage(req: FastifyRequest) {
  const { field, additionalInstructions } = z
    .object({
      field: z.enum(settingsMessageFields),
      additionalInstructions: z.string().max(3000),
    })
    .parse(req.body);
  return { text: await generateSettingsMessage(id(req), field, additionalInstructions) };
}

export async function generateSchedule(req: FastifyRequest) {
  const { description } = z
    .object({ description: z.string().trim().min(10).max(1200) })
    .parse(req.body);
  return { days: await generateAttendantSchedule(id(req), description) };
}

export async function improveFooter(req: FastifyRequest) {
  const { currentText, additionalInstructions } = z
    .object({ currentText: z.string().max(500), additionalInstructions: z.string().max(3000) })
    .parse(req.body);
  return {
    text: await improveAutomaticReplyFooter(id(req), currentText, additionalInstructions),
  };
}
