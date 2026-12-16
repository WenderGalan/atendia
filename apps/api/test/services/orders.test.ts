import { describe, expect, it } from 'vitest';
import {
  alignScheduledFor,
  applyDefaultCity,
  applyLocationAddress,
  applyDefaultState,
  buildOrderCanceledMessage,
  buildOrderConfirmedMessage,
  buildOrderNotification,
  buildOrderSearchFilter,
  buildOrderSummary,
  canQuoteDelivery,
  customerScheduleFromMessage,
  formatDeliveryQuoteLine,
  formatScheduledFor,
  hasDeliveryAddress,
  hasUberAddress,
  isOrderDraftFresh,
  looksLikeAffirmative,
  looksLikeConfirmation,
  looksLikeOrderIntent,
  looksLikeOrderStatus,
  messageMentionsSchedule,
  mergeOrderDraft,
  missingOrderFields,
  normalizeFulfillment,
  orderDeliveryFeeCents,
  orderFollowUpMessage,
  orderPayableCents,
  orderReceivedMessage,
  orderStatusLabel,
  orderDecisionSchema,
  orderUpdateSchema,
  parseFulfillmentAnswer,
  parseScheduleClock,
  parseScheduledFor,
  scheduleNeedsTime,
  seedSavedAddress,
  uberAddressFields,
} from '../../src/services/orders.js';

const decision = (input: Record<string, unknown>) => orderDecisionSchema.parse(input);

describe('rascunho de pedido', () => {
  it('acumula itens e endereço entre mensagens e mantém o mesmo id', () => {
    const first = mergeOrderDraft(
      null,
      decision({
        intent: 'collect',
        items: [{ description: 'Ração Golden 15 kg', quantity: '2' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua das Flores', number: '123' },
        scheduleText: 'amanhã às 18h',
        scheduledFor: '2026-12-04T18:00:00-04:00',
      }),
      'draft-1',
    );
    expect(first.id).toBe('draft-1');
    expect(first.items).toEqual([{ description: 'Ração Golden 15 kg', quantity: '2', notes: '' }]);
    expect(first.address.street).toBe('Rua das Flores');
    expect(first.scheduledFor?.toISOString()).toBe('2026-12-04T22:00:00.000Z');

    const second = mergeOrderDraft(
      first,
      decision({
        intent: 'collect',
        address: { neighborhood: 'Centro', city: 'Campo Grande' },
      }),
      'draft-1',
    );
    expect(second.id).toBe('draft-1');
    expect(second.items).toHaveLength(1);
    expect(second.address).toMatchObject({
      street: 'Rua das Flores',
      number: '123',
      neighborhood: 'Centro',
      city: 'Campo Grande',
    });
    expect(second.scheduleText).toBe('amanhã às 18h');
  });

  it('limpa a data normalizada quando o cliente muda o horário', () => {
    const first = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Banho', quantity: '1' }],
        fulfillment: 'PICKUP',
        scheduleText: 'amanhã às 10h',
        scheduledFor: '2026-12-04T10:00:00-04:00',
      }),
      'draft-2',
    );
    expect(first.scheduledFor).toBeInstanceOf(Date);
    const second = mergeOrderDraft(
      first,
      decision({ scheduleText: 'sexta às 15h', scheduledFor: '' }),
      'draft-2',
    );
    expect(second.scheduleText).toBe('sexta às 15h');
    expect(second.scheduledFor).toBeUndefined();
  });

  it('só aceita data com fuso explícito', () => {
    expect(parseScheduledFor('2026-12-04T18:00:00-04:00')).toBeInstanceOf(Date);
    expect(parseScheduledFor('2026-12-04T18:00:00Z')).toBeInstanceOf(Date);
    expect(parseScheduledFor('2026-12-04T18:00:00')).toBeUndefined();
    expect(parseScheduledFor('amanhã')).toBeUndefined();
  });

  it('corrige o horário normalizado quando a IA usa outro fuso', () => {
    const corrected = alignScheduledFor(
      'amanhã de tarde às 17',
      '2026-12-17T17:00:00-03:00',
      'America/Campo_Grande',
    );
    expect(corrected?.toISOString()).toBe('2026-12-17T21:00:00.000Z');
    expect(formatScheduledFor(corrected, 'America/Campo_Grande')).toBe('17/12/2026 às 17:00');
    const unchanged = alignScheduledFor(
      'amanhã de tarde às 17',
      '2026-12-17T21:00:00.000Z',
      'America/Campo_Grande',
    );
    expect(unchanged?.toISOString()).toBe('2026-12-17T21:00:00.000Z');
    const merged = mergeOrderDraft(
      null,
      decision({
        scheduleText: 'amanhã de tarde às 17',
        scheduledFor: '2026-12-17T16:00:00-04:00',
      }),
      'draft-fuso',
      { timeZone: 'America/Campo_Grande' },
    );
    expect(formatScheduledFor(merged.scheduledFor, 'America/Campo_Grande')).toBe(
      '17/12/2026 às 17:00',
    );
  });

  it('lê a hora dita pelo cliente e reconhece pedidos imediatos', () => {
    expect(parseScheduleClock('amanhã de tarde às 17')).toEqual({ hour: 17, minute: 0 });
    expect(parseScheduleClock('sexta às 9:30')).toEqual({ hour: 9, minute: 30 });
    expect(parseScheduleClock('hoje às 5 da tarde')).toEqual({ hour: 17, minute: 0 });
    expect(parseScheduleClock('o quanto antes')).toBeNull();
    expect(messageMentionsSchedule('Quero 10 kg de ração')).toBe(false);
    expect(messageMentionsSchedule('Boa tarde, quero 10 kg de ração')).toBe(false);
    expect(messageMentionsSchedule('quero pra entrega amanhã de tarde')).toBe(true);
    expect(customerScheduleFromMessage('Quero pra entrega agora')).toBe('agora');
    expect(customerScheduleFromMessage('Pode ser o quanto antes.')).toBe('o quanto antes');
    expect(customerScheduleFromMessage('agora sim, pode ser')).toBeNull();
  });

  it('calcula os campos faltantes de entrega e de retirada', () => {
    const base = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração', quantity: '2' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10' },
        scheduleText: 'hoje às 19h',
      }),
      'draft-3',
    );
    expect(missingOrderFields(base, true, true)).toEqual(['address.city']);
    const pickup = { ...base, fulfillment: 'PICKUP' as const };
    expect(missingOrderFields(pickup, true, true)).toEqual([]);
  });

  it('preenche a modalidade quando só uma opção está habilitada', () => {
    const draft = mergeOrderDraft(null, decision({}), 'draft-4');
    expect(normalizeFulfillment(draft, true, false)).toBe('DELIVERY');
    expect(normalizeFulfillment(draft, false, true)).toBe('PICKUP');
    expect(normalizeFulfillment(draft, true, true)).toBe('UNKNOWN');
  });

  it('mantém a escolha do cliente e sinaliza modalidade desabilitada', () => {
    const draft = mergeOrderDraft(
      null,
      decision({ fulfillment: 'DELIVERY', items: [{ description: 'Ração' }] }),
      'draft-5',
    );
    expect(normalizeFulfillment(draft, false, true)).toBe('DELIVERY');
    expect(missingOrderFields(draft, false, true)).toContain('fulfillment');
  });

  it('não cota entrega quando a entrega está desabilitada', () => {
    const address = {
      street: 'Rua A',
      number: '10',
      complement: '',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '79000-000',
      reference: '',
    };
    expect(
      canQuoteDelivery({
        fulfillment: 'DELIVERY',
        deliveryEnabled: true,
        deliveryQuoteEnabled: true,
        deliveryQuoteConfigured: true,
        address,
      }),
    ).toBe(true);
    expect(
      canQuoteDelivery({
        fulfillment: 'DELIVERY',
        deliveryEnabled: false,
        deliveryQuoteEnabled: true,
        deliveryQuoteConfigured: true,
        address,
      }),
    ).toBe(false);
    expect(
      canQuoteDelivery({
        fulfillment: 'PICKUP',
        deliveryEnabled: true,
        deliveryQuoteEnabled: true,
        deliveryQuoteConfigured: true,
        address,
      }),
    ).toBe(false);
    expect(
      canQuoteDelivery({
        fulfillment: 'DELIVERY',
        deliveryEnabled: true,
        deliveryQuoteEnabled: true,
        deliveryQuoteConfigured: true,
        address: { ...address, postalCode: '' },
      }),
    ).toBe(false);
  });

  it('assume a UF da loja, com MS como padrão, sem sobrescrever a escolha', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
      }),
      'draft-state',
    );
    applyDefaultState(draft, undefined);
    expect(draft.address.state).toBe('MS');
    const other = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Corumbá', state: 'BA' },
      }),
      'draft-state-2',
    );
    applyDefaultState(other, 'MS');
    expect(other.address.state).toBe('BA');
  });

  it('aplica o endereço obtido de uma localização compartilhada', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: {
          street: 'Rua Antiga',
          number: '10',
          complement: 'Apto 2',
          reference: 'Portão azul',
          city: 'Campo Grande',
        },
      }),
      'draft-localizacao',
    );
    draft.deliveryQuote = {
      provider: 'uber',
      externalId: 'quote-1',
      feeCents: 1000,
      currency: 'BRL',
      quotedAt: new Date().toISOString(),
    };
    expect(
      applyLocationAddress(draft, {
        street: 'Rua Nova',
        number: '',
        neighborhood: 'Centro',
        city: 'Campo Grande',
        state: 'MS',
        postalCode: '79000-000',
      }),
    ).toBe(true);
    expect(draft.address).toMatchObject({
      street: 'Rua Nova',
      number: '',
      complement: '',
      reference: '',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '79000-000',
    });
    expect(draft.deliveryQuote).toBeUndefined();
    expect(draft.stateAssumed).toBe(false);
    expect(applyLocationAddress(draft, {})).toBe(false);
  });

  it('preserva número e complemento quando a localização é da mesma rua', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: {
          street: 'Rua das Acácias',
          number: '120',
          complement: 'Apto 4',
          reference: 'Portão azul',
          city: 'Campo Grande',
        },
      }),
      'draft-localizacao-mesma-rua',
    );
    expect(
      applyLocationAddress(draft, {
        street: 'Rua das Acácias',
        neighborhood: 'Centro',
        city: 'Campo Grande',
        state: 'MS',
      }),
    ).toBe(true);
    expect(draft.address.number).toBe('120');
    expect(draft.address.complement).toBe('Apto 4');
    expect(draft.address.reference).toBe('Portão azul');
    expect(
      applyLocationAddress(draft, {
        street: 'Rua das Acácias',
        number: '150',
        neighborhood: 'Centro',
        city: 'Campo Grande',
        state: 'MS',
      }),
    ).toBe(true);
    expect(draft.address.number).toBe('150');
    expect(draft.address.complement).toBe('');
    expect(draft.address.reference).toBe('');
  });

  it('assume a cidade da loja quando o cliente não informa', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', neighborhood: 'Centro' },
      }),
      'draft-city',
    );
    expect(missingOrderFields(draft, true, true)).toContain('address.city');
    applyDefaultCity(draft, 'Campo Grande');
    expect(draft.address.city).toBe('Campo Grande');
    expect(missingOrderFields(draft, true, true)).not.toContain('address.city');
    applyDefaultCity(draft, 'Outra Cidade');
    expect(draft.address.city).toBe('Campo Grande');
  });

  it('reaproveita o endereço salvo quando o cliente não informa outro', () => {
    const saved = {
      street: 'Rua das Acácias',
      number: '120',
      complement: 'Apto 4',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '',
      reference: '',
    };
    const draft = mergeOrderDraft(
      null,
      decision({ items: [{ description: 'Ração' }], fulfillment: 'DELIVERY' }),
      'draft-8',
    );
    seedSavedAddress(
      draft,
      saved,
      decision({ items: [{ description: 'Ração' }], fulfillment: 'DELIVERY' }),
    );
    expect(draft.address).toMatchObject({
      street: 'Rua das Acácias',
      number: '120',
      neighborhood: 'Centro',
      city: 'Campo Grande',
    });
    expect(missingOrderFields(draft, true, true)).not.toContain('address.street');
  });

  it('considera completo o endereço com rua, número e cidade; bairro é opcional', () => {
    expect(
      hasDeliveryAddress({
        street: 'Rua A',
        number: '10',
        complement: '',
        neighborhood: 'Centro',
        city: 'Campo Grande',
        state: '',
        postalCode: '',
        reference: '',
      }),
    ).toBe(true);
    expect(
      hasDeliveryAddress({
        street: 'Rua A',
        number: '10',
        complement: '',
        neighborhood: '',
        city: 'Campo Grande',
        state: '',
        postalCode: '',
        reference: '',
      }),
    ).toBe(true);
    expect(
      hasDeliveryAddress({
        street: 'Rua A',
        number: '',
        complement: '',
        neighborhood: '',
        city: '',
        state: '',
        postalCode: '',
        reference: '',
      }),
    ).toBe(false);
  });

  it('não mistura o endereço salvo quando o cliente informa um novo', () => {
    const saved = {
      street: 'Rua das Acácias',
      number: '120',
      complement: '',
      neighborhood: 'Centro',
      city: 'Campo Grande',
      state: 'MS',
      postalCode: '',
      reference: '',
    };
    const incoming = decision({
      items: [{ description: 'Ração' }],
      fulfillment: 'DELIVERY',
      address: { street: 'Rua Nova', number: '50' },
    });
    const draft = mergeOrderDraft(null, incoming, 'draft-9');
    seedSavedAddress(draft, saved, incoming);
    expect(draft.address.street).toBe('Rua Nova');
    expect(draft.address.number).toBe('50');
    expect(draft.address.neighborhood).toBe('');
  });

  it('monta um resumo legível sem valores', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        items: [
          { description: 'Ração Golden', quantity: '2', notes: 'sem sachê' },
          { description: 'Petisco', quantity: '1' },
        ],
        fulfillment: 'DELIVERY',
        address: {
          street: 'Rua das Flores',
          number: '123',
          neighborhood: 'Centro',
          city: 'Campo Grande',
        },
        scheduleText: 'amanhã às 18h',
        notes: 'Deixar na portaria',
      }),
      'draft-6',
    );
    const summary = buildOrderSummary(draft);
    const measured = mergeOrderDraft(
      null,
      decision({ items: [{ description: 'moída', quantity: '10 kg' }] }),
      'draft-10',
    );
    expect(buildOrderSummary(measured)).toContain('Itens: 10 kg moída');
    expect(buildOrderSummary(measured)).not.toContain('kgx');
    expect(summary).toContain('2x Ração Golden (sem sachê)');
    expect(summary).toContain('Entrega: Rua das Flores, 123');
    expect(summary).toContain('Quando: amanhã às 18h');
    expect(summary).toContain('Observações: Deixar na portaria');
    expect(summary).not.toMatch(/R\$/);
  });

  it('documenta a data e o horário normalizados no resumo', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração', quantity: '2' }],
        fulfillment: 'PICKUP',
        scheduleText: 'amanhã às 18h',
        scheduledFor: '2026-12-05T18:00:00-04:00',
      }),
      'draft-data',
    );
    expect(draft.scheduledFor).toBeInstanceOf(Date);
    expect(formatScheduledFor(draft.scheduledFor, 'America/Campo_Grande')).toBe(
      '05/12/2026 às 18:00',
    );
    expect(buildOrderSummary(draft, { timeZone: 'America/Campo_Grande' })).toContain(
      'Quando: amanhã às 18h (05/12/2026 às 18:00)',
    );
  });

  it('pede o horário quando o cliente informa somente o dia', () => {
    const dayOnly = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração' }],
        fulfillment: 'PICKUP',
        scheduleText: 'pra hoje',
      }),
      'draft-dia',
    );
    expect(scheduleNeedsTime('pra hoje')).toBe(true);
    expect(scheduleNeedsTime('hoje às 19h')).toBe(false);
    expect(scheduleNeedsTime('o quanto antes')).toBe(false);
    expect(scheduleNeedsTime('amanhã de manhã')).toBe(true);
    expect(missingOrderFields(dayOnly, true, true)).toContain('schedule.time');
    expect(orderFollowUpMessage('schedule.time', true, true, 'PICKUP')).toContain('horas');
    const complete = mergeOrderDraft(
      dayOnly,
      decision({
        scheduleText: 'pra hoje às 19h',
        scheduledFor: '2026-12-04T19:00:00-04:00',
      }),
      'draft-dia',
    );
    expect(missingOrderFields(complete, true, true)).not.toContain('schedule.time');
  });

  it('marca rascunho antigo como expirado', () => {
    const draft = mergeOrderDraft(null, decision({}), 'draft-7');
    expect(isOrderDraftFresh(draft)).toBe(true);
    draft.updatedAt = new Date(Date.now() - 25 * 3600000);
    expect(isOrderDraftFresh(draft)).toBe(false);
  });
});

describe('UF assumida no resumo', () => {
  it('não mostra a UF quando ela foi assumida e mostra quando o cliente informou', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
        scheduleText: 'o quanto antes',
      }),
      'draft-uf',
    );
    applyDefaultState(draft, 'MS');
    expect(draft.stateAssumed).toBe(true);
    expect(buildOrderSummary(draft)).not.toContain('/MS');
    const explicit = mergeOrderDraft(draft, decision({ address: { state: 'MS' } }), 'draft-uf');
    expect(explicit.stateAssumed).toBe(false);
    expect(buildOrderSummary(explicit)).toContain('/MS');
  });
});

describe('edição e notificação do pedido', () => {
  it('exige itens e endereço completo para entrega', () => {
    expect(() =>
      orderUpdateSchema.parse({
        items: [{ description: '' }],
        fulfillment: 'DELIVERY',
        address: { street: '', number: '', neighborhood: '', city: '' },
        scheduleText: 'amanhã',
      }),
    ).toThrow();
    expect(() =>
      orderUpdateSchema.parse({
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', neighborhood: 'Centro', city: 'Campo Grande' },
        scheduleText: 'amanhã',
      }),
    ).not.toThrow();
    expect(() =>
      orderUpdateSchema.parse({
        items: [{ description: 'Ração' }],
        fulfillment: 'PICKUP',
        address: {},
        scheduleText: 'amanhã',
      }),
    ).not.toThrow();
  });

  it('só reconhece uma confirmação explícita do cliente', () => {
    expect(looksLikeConfirmation('Sim, está correto. Pode registrar.')).toBe(true);
    expect(looksLikeConfirmation('isso mesmo')).toBe(true);
    expect(looksLikeConfirmation('pode ser entrega')).toBe(false);
    expect(looksLikeConfirmation('quero mudar o endereço')).toBe(false);
  });

  it('usa a mensagem configurada no registro e substitui o resumo', () => {
    const summary = 'Itens: 2x Ração';
    expect(orderReceivedMessage('', summary)).toContain('Registrei seu pedido');
    expect(orderReceivedMessage('Anotado!\n\n{{resumo}}', summary)).toBe(`Anotado!\n\n${summary}`);
    expect(orderReceivedMessage('Pode deixar, já registrei.', summary)).toBe(
      'Pode deixar, já registrei.',
    );
    expect(orderReceivedMessage('{{resumo}}', 'Total R$ 10,00')).toBe('Total R$ 10,00');
  });

  it('reconhece perguntas de andamento e descreve os status do pedido', () => {
    expect(looksLikeOrderStatus('Como está meu pedido?')).toBe(true);
    expect(looksLikeOrderStatus('Qual o status do meu pedido?')).toBe(true);
    expect(looksLikeOrderStatus('O pedido já saiu?')).toBe(true);
    expect(looksLikeOrderStatus('Quero fazer um pedido')).toBe(false);
    expect(orderStatusLabel('CONFIRMED')).toContain('aguardando');
    expect(orderStatusLabel('COMPLETED')).toBe('finalizado');
    expect(orderStatusLabel('CANCELED')).toBe('cancelado');
  });

  it('inclui o total na mensagem de confirmação', () => {
    const withTotal = buildOrderConfirmedMessage('Pedido confirmado.', 1000, 500);
    expect(withTotal).toContain('15,00');
    const withPlaceholder = buildOrderConfirmedMessage('Total: {{total}}', 1000, 500);
    expect(withPlaceholder).toContain('15,00');
    expect(withPlaceholder.match(/15,00/g)).toHaveLength(1);
  });

  it('mostra "gratuito" no lugar do valor da entrega quando ela é isenta', () => {
    expect(
      buildOrderConfirmedMessage('Entrega: {{entrega}} | Total: {{total}}', 1000, 500, {
        deliveryFeeWaived: true,
      }),
    ).toMatch(/^Entrega: gratuito \| Total: R\$\s10,00$/);
    expect(buildOrderConfirmedMessage('Entrega: {{entrega}}', 1000, 500)).toMatch(
      /^Entrega: R\$\s5,00$/,
    );
    const appended = buildOrderConfirmedMessage('Pedido confirmado.', 1000, 500, {
      deliveryFeeWaived: true,
    });
    expect(appended).toMatch(/Total: R\$\s10,00/);
    expect(appended).not.toContain('15,00');
    expect(
      orderDeliveryFeeCents({
        fulfillment: 'DELIVERY',
        deliveryFeeCents: 0,
        deliveryFeeWaived: true,
        quote: { feeCents: 500 },
      }),
    ).toBe(0);
    expect(
      orderDeliveryFeeCents({
        fulfillment: 'DELIVERY',
        deliveryFeeCents: 500,
        quote: { feeCents: 500 },
      }),
    ).toBe(500);
    expect(
      orderDeliveryFeeCents({
        fulfillment: 'DELIVERY',
        deliveryFeeCents: 0,
        quote: { feeCents: 500 },
      }),
    ).toBe(500);
    expect(
      orderDeliveryFeeCents({
        fulfillment: 'PICKUP',
        deliveryFeeCents: 500,
        quote: { feeCents: 500 },
      }),
    ).toBe(0);
  });

  it('preenche o motivo na mensagem de cancelamento', () => {
    expect(buildOrderCanceledMessage('Pedido cancelado. Motivo: {{motivo}}', 'Sem estoque')).toBe(
      'Pedido cancelado. Motivo: Sem estoque',
    );
    expect(buildOrderCanceledMessage('Pedido cancelado.\nMotivo: {{motivo}}', '')).toBe(
      'Pedido cancelado.',
    );
    expect(buildOrderCanceledMessage('Motivo: {{motivo}}', '')).toBe('');
    expect(buildOrderCanceledMessage('Pedido cancelado.\nMotivo: {{motivo}}', 'Sem estoque')).toBe(
      'Pedido cancelado.\nMotivo: Sem estoque',
    );
    expect(buildOrderCanceledMessage('Pedido cancelado.', 'Sem estoque')).toBe('Pedido cancelado.');
    expect(buildOrderCanceledMessage('Motivo: {{motivo}}', 'Custo de R$ 10')).toBe(
      'Motivo: Custo de R$ 10',
    );
    expect(buildOrderCanceledMessage('', 'Sem estoque')).toBe('');
  });

  it('não expõe endereço nem itens no push', () => {
    const payload = buildOrderNotification({
      _id: 'order-1',
      chatId: '556799999999@c.us',
    });
    expect(payload.title).toBe('Novo pedido para confirmar');
    expect(payload.body).toContain('556799999999');
    expect(payload.body).not.toContain('Rua');
    expect(payload.body).not.toContain('Ração');
    const named = buildOrderNotification(
      { _id: 'order-1', chatId: '556799999999@c.us' },
      'Rafael Souza',
    );
    expect(named.body).toContain('Rafael Souza');
    expect(named.body).not.toContain('556799999999');
    expect(payload.url).toBe('/?chat=556799999999%40c.us#inbox');
    expect(payload.tag).toBe('order-order-1');
  });
});

describe('busca de pedidos', () => {
  it('não filtra quando a busca está vazia', () => {
    expect(buildOrderSearchFilter('')).toBeUndefined();
    expect(buildOrderSearchFilter('   ')).toBeUndefined();
    expect(buildOrderSearchFilter('#')).toBeUndefined();
  });

  it('encontra pelo número amigável, com ou sem #', () => {
    expect(buildOrderSearchFilter('12')).toMatchObject({
      $or: expect.arrayContaining([{ number: 12 }]),
    });
    expect(buildOrderSearchFilter('#12')).toMatchObject({
      $or: expect.arrayContaining([{ number: 12 }]),
    });
  });

  it('encontra pelo ID completo do pedido', () => {
    const id = '507f1f77bcf86cd799439011';
    expect(buildOrderSearchFilter(id)).toMatchObject({
      $or: expect.arrayContaining([{ _id: id }]),
    });
  });

  it('busca em telefone, contato, itens e endereço e escapa regex', () => {
    const filter = buildOrderSearchFilter('Rua (Centro)') as { $or: Record<string, unknown>[] };
    expect(filter.$or).toEqual(
      expect.arrayContaining([
        { chatId: { $regex: 'Rua \\(Centro\\)', $options: 'i' } },
        { contactName: { $regex: 'Rua \\(Centro\\)', $options: 'i' } },
        { 'items.description': { $regex: 'Rua \\(Centro\\)', $options: 'i' } },
        { 'address.street': { $regex: 'Rua \\(Centro\\)', $options: 'i' } },
      ]),
    );
  });
});

describe('endereço para a Uber', () => {
  const address = {
    street: 'Rua A',
    number: '10',
    complement: '',
    neighborhood: 'Centro',
    city: 'Campo Grande',
    state: 'MS',
    postalCode: '79000-000',
    reference: '',
  };

  it('só considera pronto com rua, número, cidade, UF e CEP válido', () => {
    expect(hasUberAddress(address)).toBe(true);
    expect(hasUberAddress({ ...address, state: '' })).toBe(true);
    expect(hasUberAddress({ ...address, postalCode: '' })).toBe(false);
    expect(hasUberAddress({ ...address, postalCode: '7900' })).toBe(false);
    expect(hasUberAddress({ ...address, city: '' })).toBe(false);
  });

  it('lista UF, CEP e bairro como recomendados apenas para entrega', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
      }),
      'draft-uber',
    );
    expect(uberAddressFields(draft)).toEqual(['address.postalCode', 'address.neighborhood']);
    expect(uberAddressFields({ ...draft, fulfillment: 'PICKUP' })).toEqual([]);
  });

  it('não pede bairro no endereço base e pede CEP/UF quando a Uber está pronta', () => {
    expect(orderFollowUpMessage('address.street', true, true, 'DELIVERY')).not.toContain('bairro');
    expect(orderFollowUpMessage('address.street', true, true, 'DELIVERY')).toContain('localização');
    expect(orderFollowUpMessage('address.postalCode', true, true, 'DELIVERY')).toContain('CEP');
    expect(orderFollowUpMessage('address.state', true, true, 'DELIVERY')).toContain('UF');
    expect(orderFollowUpMessage('uberAddress', true, true, 'DELIVERY')).toContain('bairro');
  });
});

describe('respostas curtas do cliente', () => {
  it('reconhece entrega e retirada sem confundir perguntas nem negações', () => {
    expect(parseFulfillmentAnswer('entrega')).toBe('DELIVERY');
    expect(parseFulfillmentAnswer('Pode entregar em casa')).toBe('DELIVERY');
    expect(parseFulfillmentAnswer('quero retirar na loja')).toBe('PICKUP');
    expect(parseFulfillmentAnswer('mando buscar')).toBe('PICKUP');
    expect(parseFulfillmentAnswer('entrega ou retirada?')).toBeNull();
    expect(parseFulfillmentAnswer('não quero entrega')).toBeNull();
    expect(parseFulfillmentAnswer('vocês entregam?')).toBeNull();
  });

  it('reconhece confirmações naturais', () => {
    expect(looksLikeAffirmative('pode ser')).toBe(true);
    expect(looksLikeAffirmative('ok, pode ser')).toBe(true);
    expect(looksLikeAffirmative('beleza')).toBe(true);
    expect(looksLikeAffirmative('quanto custa?')).toBe(false);
  });
});

describe('intenção de pedido', () => {
  it('reconhece quantidades e verbos de compra sem confundir status', () => {
    expect(looksLikeOrderIntent('Quero 10 quilos de carne moída')).toBe(true);
    expect(looksLikeOrderIntent('Quero pedir 2 rações')).toBe(true);
    expect(looksLikeOrderIntent('Me vê 1 litro de leite')).toBe(true);
    expect(looksLikeOrderIntent('Me vê o horário de funcionamento')).toBe(false);
    expect(looksLikeOrderIntent('Preciso de ajuda com o cadastro')).toBe(false);
    expect(looksLikeOrderIntent('Qual o valor de 10 quilos?')).toBe(false);
    expect(looksLikeOrderIntent('Meu pedido já saiu?')).toBe(false);
  });
});

describe('linha da cotação', () => {
  it('formata valor e prazo em português', () => {
    const line = formatDeliveryQuoteLine({
      provider: 'uber',
      externalId: 'quote-1',
      feeCents: 2190,
      currency: 'BRL',
      etaMinutes: 57,
      quotedAt: new Date().toISOString(),
    });
    expect(line).toContain('R$');
    expect(line).toContain('21,90');
    expect(line).toContain('57 min');
  });
});

describe('total pagável do pedido', () => {
  it('considera o valor do pedido e a entrega, mas não aceita total zero', () => {
    expect(orderPayableCents(0, 1250)).toBe(1250);
    expect(orderPayableCents(5000, 1250)).toBe(6250);
    expect(orderPayableCents(0, 0)).toBe(0);
  });
});
