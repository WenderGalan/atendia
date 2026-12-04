export const deliveryActiveStatuses = ['requested', 'pending', 'pickup', 'in_transit'] as const;

export const deliveryStatusLabels: Record<string, string> = {
  quote: 'Cotação',
  requested: 'Solicitada',
  pending: 'Aguardando',
  pickup: 'Coletando',
  in_transit: 'Em rota',
  delivered: 'Entregue',
  canceled: 'Cancelada',
};

export const deliveryStatusPills: Record<string, string> = {
  quote: 'status-quote',
  requested: 'status-waiting',
  pending: 'status-waiting',
  pickup: 'status-transit',
  in_transit: 'status-transit',
  delivered: 'status-confirmed',
  canceled: 'status-canceled',
};

export const deliveryStatusTones: Record<string, string> = {
  quote: 'waiting',
  requested: 'waiting',
  pending: 'waiting',
  pickup: 'transit',
  in_transit: 'transit',
  delivered: 'delivered',
  canceled: 'canceled',
};

export function isActiveDeliveryStatus(status: string) {
  return (deliveryActiveStatuses as readonly string[]).includes(status);
}
