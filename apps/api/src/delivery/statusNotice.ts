export type DeliveryNoticeContext = {
  externalId?: string;
  customerName?: string;
  courierName?: string;
  courierVehicle?: string;
  courierPlate?: string;
  trackingUrl?: string;
};

type DeliveryEvent = {
  teamKey: string;
  customerKey: string;
  messageKey: string;
  label: string;
  defaultMessage: string;
};

export const DELIVERY_DEFAULT_MESSAGES = {
  requested:
    'Sua entrega foi solicitada e já está sendo organizada. Avisamos por aqui quando houver novidades.',
  pickup:
    'O entregador {{entregador}} está a caminho da loja para coletar seu pedido. Veículo: {{veiculo}}.',
  in_transit:
    'Seu pedido foi coletado e está a caminho. Entregador: {{entregador}}. Veículo: {{veiculo}}. Placa: {{placa}}.',
  delivered: 'Sua entrega chegou! Seu pedido foi finalizado.',
  canceled: 'A entrega foi cancelada. A equipe vai continuar o atendimento por aqui.',
};

const EVENTS: Record<string, DeliveryEvent> = {
  requested: {
    teamKey: 'deliveryNotifyRequested',
    customerKey: 'deliveryCustomerNotifyRequested',
    messageKey: 'deliveryRequestedMessage',
    label: 'Solicitada',
    defaultMessage: DELIVERY_DEFAULT_MESSAGES.requested,
  },
  pickup: {
    teamKey: 'deliveryNotifyPickup',
    customerKey: 'deliveryCustomerNotifyPickup',
    messageKey: 'deliveryPickupMessage',
    label: 'Entregador a caminho da loja',
    defaultMessage: DELIVERY_DEFAULT_MESSAGES.pickup,
  },
  in_transit: {
    teamKey: 'deliveryNotifyInTransit',
    customerKey: 'deliveryCustomerNotifyInTransit',
    messageKey: 'deliveryInTransitMessage',
    label: 'Coletado e em rota',
    defaultMessage: DELIVERY_DEFAULT_MESSAGES.in_transit,
  },
  delivered: {
    teamKey: 'deliveryNotifyDelivered',
    customerKey: 'deliveryCustomerNotifyDelivered',
    messageKey: 'deliveryDeliveredMessage',
    label: 'Entregue',
    defaultMessage: DELIVERY_DEFAULT_MESSAGES.delivered,
  },
  canceled: {
    teamKey: 'deliveryNotifyCanceled',
    customerKey: 'deliveryCustomerNotifyCanceled',
    messageKey: 'deliveryCanceledMessage',
    label: 'Cancelada',
    defaultMessage: DELIVERY_DEFAULT_MESSAGES.canceled,
  },
};

export function renderDeliveryMessage(template: string, context: DeliveryNoticeContext) {
  const values: Record<string, string> = {
    entregador: context.courierName?.trim() || 'Entregador',
    veiculo: context.courierVehicle?.trim() || 'veículo não informado',
    placa: context.courierPlate?.trim() || 'placa não informada',
    acompanhamento: context.trackingUrl?.trim() || 'acompanhe o status pelo painel de entregas',
    rastreio: context.trackingUrl?.trim() || 'acompanhe o status pelo painel de entregas',
    cliente: context.customerName?.trim() || 'cliente',
    destinatario: context.customerName?.trim() || 'destinatário',
  };
  return template.replace(
    /\{\{\s*(entregador|veiculo|placa|acompanhamento|rastreio|cliente|destinatario)\s*\}\}/gi,
    (_, key: string) => values[key.toLowerCase()] || '',
  );
}

function teamBody(event: DeliveryEvent, context: DeliveryNoticeContext) {
  const customer = context.customerName?.trim() || 'Cliente';
  const courier = context.courierName?.trim() || 'Entregador não informado';
  const vehicle = [context.courierVehicle, context.courierPlate].filter(Boolean).join(' · ');
  switch (event.label) {
    case 'Solicitada':
      return `Entrega de ${customer} solicitada.`;
    case 'Entregador a caminho da loja':
      return `Entregador ${courier} a caminho da loja.${vehicle ? ` Veículo: ${vehicle}.` : ''}`;
    case 'Coletado e em rota':
      return `Pedido de ${customer} coletado e em rota. Entregador: ${courier}.${
        vehicle ? ` Veículo: ${vehicle}.` : ''
      }`;
    case 'Entregue':
      return `Entrega de ${customer} concluída.`;
    default:
      return `Entrega de ${customer} cancelada.`;
  }
}

export function deliveryNotices(
  settings: any,
  status: string,
  context: DeliveryNoticeContext,
  chatId: string,
  url: string,
) {
  const event = EVENTS[status];
  if (!event) return null;
  const customerEnabled = settings?.[event.customerKey] === true;
  const teamEnabled = settings?.[event.teamKey] !== false;
  const template = String(settings?.[event.messageKey] || '').trim() || event.defaultMessage;
  const customerMessage = customerEnabled ? renderDeliveryMessage(template, context) : null;
  const team = teamEnabled
    ? {
        title: `Entrega: ${event.label}`,
        body: teamBody(event, context),
        chatId,
        tag: `delivery-${context.externalId || chatId}-${status}`,
        url,
        link: url,
      }
    : null;
  if (!customerMessage && !team) return null;
  return { chatId, customerMessage, team };
}
