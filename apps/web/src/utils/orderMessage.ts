function brl(cents: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    Math.max(0, Math.round(cents)) / 100,
  );
}

export function renderOrderConfirmedMessage(
  template: string,
  orderValueCents: number,
  deliveryFeeCents: number,
  options: { deliveryFeeWaived?: boolean; paymentLink?: string } = {},
) {
  const waived = !!options.deliveryFeeWaived;
  const chargedDelivery = waived ? 0 : Math.max(0, deliveryFeeCents);
  const total = Math.max(0, orderValueCents) + chargedDelivery;
  let text = template.trim();
  if (!String(options.paymentLink || '').trim() && /\{\{\s*link_pagamento\s*\}\}/i.test(text)) {
    text = text
      .split(/\r?\n/)
      .filter((line) => !/\{\{\s*link_pagamento\s*\}\}/i.test(line))
      .join('\n')
      .trim();
  }
  const hasPlaceholder = /\{\{\s*(total|valor_pedido|entrega)\s*\}\}/i.test(text);
  const hasPaymentLink = /\{\{\s*link_pagamento\s*\}\}/i.test(text);
  const rendered = text.replace(
    /\{\{\s*(total|valor_pedido|entrega|link_pagamento)\s*\}\}/gi,
    (_, key: string) => {
      const name = key.toLowerCase();
      if (name === 'total') return brl(total);
      if (name === 'valor_pedido') return brl(orderValueCents);
      if (name === 'link_pagamento') return String(options.paymentLink || '').trim();
      return waived ? 'gratuito' : brl(chargedDelivery);
    },
  );
  if (hasPaymentLink && !String(options.paymentLink || '').trim()) {
    return rendered
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  if (hasPlaceholder || total <= 0) return rendered;
  return `${rendered}${rendered ? '\n\n' : ''}Total: ${brl(total)}`;
}

export function renderOrderCanceledMessage(template: string, reason: string) {
  const text = template.trim();
  if (!text) return '';
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    return text
      .split(/\r?\n/)
      .filter((line) => !/\{\{\s*motivo\s*\}\}/i.test(line))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return text.replace(/\{\{\s*motivo\s*\}\}/gi, () => trimmedReason).trim();
}
