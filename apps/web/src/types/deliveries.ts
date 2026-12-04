import type { DeliveryItem, StandaloneDelivery } from '@/types/orders';

export type DeliveryRow = {
  key: string;
  kind: 'order' | 'standalone';
  kindLabel: string;
  raw: DeliveryItem | StandaloneDelivery;
  id: string;
  number: string;
  status: string;
  group: string;
  statusLabel: string;
  statusPill: string;
  tone: string;
  customer: string;
  phone: string;
  detail: string;
  address: string;
  fee?: number | null;
  delivery?: DeliveryItem['delivery'] | StandaloneDelivery | null;
  createdAt: string;
};
