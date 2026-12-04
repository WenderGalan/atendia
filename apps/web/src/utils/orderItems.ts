import type { OrderItem } from '@/types/orders';

/** Quantidades numéricas usam "2x"; medidas como "10 kg" não recebem o "x". */
export function formatOrderItemQuantity(quantity: string) {
  const value = String(quantity || '').trim();
  if (!value) return '';
  return /^\d+([.,]\d+)?$/.test(value) ? `${value}x` : value;
}

export function formatOrderItem(
  item: Pick<OrderItem, 'description' | 'quantity' | 'notes'>,
  options: { includeNotes?: boolean } = {},
) {
  const prefix = formatOrderItemQuantity(item.quantity);
  const notes = options.includeNotes !== false && item.notes ? ` (${item.notes})` : '';
  return `${prefix ? `${prefix} ` : ''}${item.description}${notes}`.trim();
}
