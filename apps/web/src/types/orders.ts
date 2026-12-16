export type OrderStatus = 'AWAITING_REVIEW' | 'CONFIRMED' | 'COMPLETED' | 'CANCELED';

export type OrderItem = {
  description: string;
  quantity: string;
  notes: string;
};

export type OrderAddress = {
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
  reference: string;
};

export type DeliveryQuote = {
  provider: 'uber';
  externalId: string;
  feeCents: number;
  currency: string;
  etaMinutes?: number | null;
  distanceMeters?: number | null;
  expiresAt?: string | null;
  quotedAt: string;
};

export type Order = {
  _id: string;
  number?: number;
  chatId: string;
  contactName?: string;
  status: OrderStatus;
  origin: 'whatsapp' | 'simulation';
  items: OrderItem[];
  fulfillment: 'DELIVERY' | 'PICKUP';
  address: OrderAddress;
  scheduleText: string;
  scheduledFor?: string | null;
  notes: string;
  summary: string;
  quote?: DeliveryQuote | null;
  orderValueCents?: number;
  deliveryFeeCents?: number;
  deliveryFeeWaived?: boolean;
  totalCents?: number;
  packageWeightKg?: number | null;
  paymentConfirmedAt?: string | null;
  payment?: import('./payments').PaymentSummary | null;
  delivery?: {
    provider: 'uber';
    externalId: string;
    status: 'requested' | 'pending' | 'pickup' | 'in_transit' | 'delivered' | 'canceled';
    trackingUrl?: string | null;
    courierName?: string | null;
    courierPhone?: string | null;
    courierVehicle?: string | null;
    courierPlate?: string | null;
    requestedAt: string;
    updatedAt: string;
    deliveredAt?: string | null;
  } | null;
  createdAt: string;
  confirmedAt?: string | null;
  completedAt?: string | null;
  canceledAt?: string | null;
  cancelReason?: string | null;
};

export type DeliveryItem = {
  _id: string;
  number?: number;
  chatId: string;
  contactName?: string;
  status: OrderStatus;
  fulfillment?: 'DELIVERY' | 'PICKUP';
  items?: OrderItem[];
  address?: OrderAddress;
  summary: string;
  quote?: DeliveryQuote | null;
  delivery?: Order['delivery'];
  orderValueCents?: number;
  deliveryFeeCents?: number;
  deliveryFeeWaived?: boolean;
  totalCents?: number;
  packageWeightKg?: number | null;
  paymentConfirmedAt?: string | null;
  cancelReason?: string | null;
  createdAt: string;
};

export type StandaloneDelivery = {
  _id: string;
  number?: number;
  provider: 'uber';
  status: 'requested' | 'pending' | 'pickup' | 'in_transit' | 'delivered' | 'canceled';
  trackingUrl?: string | null;
  courierName?: string | null;
  courierVehicle?: string | null;
  courierPlate?: string | null;
  quote: DeliveryQuote;
  recipientName?: string;
  recipientPhone?: string;
  packageDescription: string;
  packageQuantity: number;
  weightKg: number;
  dimensions?: string;
  dropoffAddress?: OrderAddress;
  cancelReason?: string | null;
  requestedAt: string;
  updatedAt: string;
  deliveredAt?: string | null;
  createdAt?: string;
};

export type DeliveryProviders = {
  uber: { enabled: boolean; configured: boolean };
  ninetyNine: { enabled: boolean; comingSoon: boolean };
};

export type OrderInput = {
  items: OrderItem[];
  fulfillment: 'DELIVERY' | 'PICKUP';
  address: OrderAddress;
  scheduleText: string;
  notes: string;
};
