import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { config } from '../../config.js';
import { AutomationJob, Conversation, Settings, userSettings } from '../../db/models.js';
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
import { id } from '../context.js';
import { settingsInput } from '../schemas/settings.schema.js';

export async function getSettings(req: FastifyRequest) {
  const s = (await userSettings(id(req))).toObject() as any;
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
    waitingAlertEnabled: enabledWaitingAlert,
    waitingAlertMinutes: waitingAlertMinutesInput,
    ...settingsUpdate
  } = data;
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
