import { z } from 'zod';
import {
  attendantScheduleSchema,
  emptyAttendantSchedule,
} from '../../services/attendantSchedule.js';
import { orderAddressInput } from '../../services/orders.js';

export const settingsInput = z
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
    handoffNotifyEnabled: z.boolean().optional(),
    orderNotifyEnabled: z.boolean().optional(),
    orderScheduledNotifyEnabled: z.boolean().optional(),
    orderScheduledNotifyMinutes: z.number().int().min(1).max(1440).optional(),
    knowledgeCompletedNotifyEnabled: z.boolean().optional(),
    knowledgeFailedNotifyEnabled: z.boolean().optional(),
    waitingAlertEnabled: z.boolean().optional(),
    waitingAlertMinutes: z.number().int().min(1).max(1440).optional(),
    ordersEnabled: z.boolean().default(false),
    orderDeliveryEnabled: z.boolean().default(true),
    orderPickupEnabled: z.boolean().default(true),
    orderReceivedMessage: z
      .string()
      .max(1000)
      .default(
        'Perfeito! Registrei seu pedido e enviei para um atendente confirmar. Ele responde por aqui.',
      ),
    orderConfirmedMessage: z
      .string()
      .max(1000)
      .default(
        'Seu pedido foi confirmado pelo atendente. Em breve, seguimos com os detalhes por aqui.',
      ),
    orderCanceledMessage: z
      .string()
      .max(1000)
      .default('Seu pedido foi cancelado. Se precisar de algo, é só chamar por aqui.'),
    orderReceivedNotifyEnabled: z.boolean().default(true),
    orderConfirmedNotifyEnabled: z.boolean().default(true),
    orderCanceledNotifyEnabled: z.boolean().default(true),
    deliveryQuoteEnabled: z.boolean().default(false),
    uberCustomerId: z.string().max(200).default(''),
    uberClientId: z.string().max(200).default(''),
    uberClientSecret: z.string().max(300).default(''),
    uberTestMode: z.boolean().default(false),
    uberWebhookSecret: z.string().max(300).default(''),
    deliveryNotifyRequested: z.boolean().default(true),
    deliveryNotifyPickup: z.boolean().default(true),
    deliveryNotifyInTransit: z.boolean().default(true),
    deliveryNotifyDelivered: z.boolean().default(true),
    deliveryNotifyCanceled: z.boolean().default(true),
    deliveryCustomerNotifyRequested: z.boolean().default(false),
    deliveryCustomerNotifyPickup: z.boolean().default(false),
    deliveryCustomerNotifyInTransit: z.boolean().default(false),
    deliveryCustomerNotifyDelivered: z.boolean().default(false),
    deliveryCustomerNotifyCanceled: z.boolean().default(false),
    deliveryRequestedMessage: z
      .string()
      .max(1000)
      .default(
        'Sua entrega foi solicitada e já está sendo organizada. Avisamos por aqui quando houver novidades.',
      ),
    deliveryPickupMessage: z
      .string()
      .max(1000)
      .default(
        'O entregador {{entregador}} está a caminho da loja para coletar seu pedido. Veículo: {{veiculo}}.',
      ),
    deliveryInTransitMessage: z
      .string()
      .max(1000)
      .default(
        'Seu pedido foi coletado e está a caminho. Entregador: {{entregador}}. Veículo: {{veiculo}}. Placa: {{placa}}.',
      ),
    deliveryDeliveredMessage: z
      .string()
      .max(1000)
      .default('Sua entrega chegou! Seu pedido foi finalizado.'),
    deliveryCanceledMessage: z
      .string()
      .max(1000)
      .default('A entrega foi cancelada. A equipe vai continuar o atendimento por aqui.'),
    mercadoPagoEnabled: z.boolean().default(false),
    mercadoPagoAccessToken: z.string().max(500).default(''),
    mercadoPagoWebhookSecret: z.string().max(300).default(''),
    mercadoPagoLinkExpiryMinutes: z.number().int().min(15).max(10080).default(1440),
    paymentNotifyEnabled: z.boolean().optional(),
    paymentCustomerNotifyEnabled: z.boolean().default(true),
    paymentApprovedMessage: z
      .string()
      .max(1000)
      .default(
        'Recebemos o pagamento do pedido #{{numero_pedido}} no valor de {{valor}}. Obrigado!',
      ),
    storeAddress: z.preprocess((value) => value ?? {}, orderAddressInput),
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
    if (data.ordersEnabled && !data.orderDeliveryEnabled && !data.orderPickupEnabled)
      ctx.addIssue({
        code: 'custom',
        message: 'Habilite entrega ou retirada para receber pedidos',
        path: ['ordersEnabled'],
      });
  });
