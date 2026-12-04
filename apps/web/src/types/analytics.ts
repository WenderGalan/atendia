import type { OrderStatus } from '@/types/orders';

export type ResultsPeriod = 'today' | '7d' | '30d' | 'all';

export type DeliveryStatus =
  'requested' | 'pending' | 'pickup' | 'in_transit' | 'delivered' | 'canceled';

export type HomeOrderPreview = {
  _id: string;
  number?: number;
  chatId: string;
  contactName: string;
  summary: string;
  scheduleText: string;
  scheduledFor?: string | null;
  fulfillment: 'DELIVERY' | 'PICKUP';
  status: OrderStatus;
  totalCents?: number;
  createdAt: string;
};

export type HomeDeliveryPreview = {
  key: string;
  kind: 'order' | 'standalone';
  id: string;
  number?: number;
  status: DeliveryStatus;
  customerName: string;
  phone: string;
  detail: string;
  createdAt: string;
  updatedAt: string;
};

export type HomeOverview = {
  conversations: { waiting: number };
  orders: null | {
    awaitingReview: number;
    confirmed: number;
    toReview: HomeOrderPreview[];
    toDispatch: HomeOrderPreview[];
  };
  deliveries: null | {
    active: number;
    pending: HomeDeliveryPreview[];
  };
};

export type AttendanceDailyPoint = {
  date: string;
  activity: number;
  ai: number;
  handoff: number;
  takeover: number;
};

export type ResultsOrderSummary = {
  received: number;
  completed: number;
  canceled: number;
  awaitingReview: number;
  confirmed: number;
  daily: { date: string; received: number; completed: number }[];
};

export type ResultsDeliverySummary = {
  completed: number;
  canceled: number;
  active: number;
  daily: { date: string; completed: number }[];
};

export type ResultsKnowledgeSummary = {
  topics: number;
  topicsEnabled: number;
  categories: number;
};

export type ResultsPayload = {
  totals: { activity: number; ai: number; human: number };
  daily: AttendanceDailyPoint[];
  orders: ResultsOrderSummary | null;
  deliveries: ResultsDeliverySummary | null;
  knowledge: ResultsKnowledgeSummary;
};
