import { describe, expect, it } from 'vitest';
import { applyOrderTurn, askedOrderFields } from '../../src/services/orderFlow.js';
import {
  buildOrderSummary,
  defaultOrderReceivedMessage,
  mergeOrderDraft,
  orderDecisionSchema,
  type OrderDraft,
} from '../../src/services/orders.js';

const decision = (input: Record<string, unknown>) => orderDecisionSchema.parse(input);

const base = {
  deliveryEnabled: true,
  pickupEnabled: true,
  receivedMessage: defaultOrderReceivedMessage,
};

const itemDecision = decision({
  intent: 'collect',
  items: [{ description: '10 kg de carne moída', quantity: '10 kg' }],
});

function draftWith(overrides: Record<string, unknown> = {}): OrderDraft {
  return mergeOrderDraft(
    null,
    decision({
      intent: 'collect',
      items: [{ description: 'Ração', quantity: '1' }],
      fulfillment: 'DELIVERY',
      address: {
        street: 'Rua das Flores',
        number: '123',
        city: 'Campo Grande',
      },
      scheduleText: 'o quanto antes',
      ...overrides,
    }),
    'draft-test',
  );
}

describe('fluxo de coleta do pedido', () => {
  it('não repete entrega/retirada quando o cliente responde "entrega"', () => {
    let result = applyOrderTurn({
      draft: null,
      decision: itemDecision,
      question: 'Quero 10 kg de carne moída',
      ...base,
    });
    expect(result.action).toBe('ask');
    expect(result.draft.items).toHaveLength(1);
    expect(result.reply).toContain('entrega');

    result = applyOrderTurn({
      draft: result.draft,
      decision: decision({ intent: 'collect' }),
      question: 'entrega',
      lastReply: result.reply,
      ...base,
    });
    expect(result.draft.fulfillment).toBe('DELIVERY');
    expect(result.missing).toContain('address.street');
    expect(result.reply).not.toMatch(/entrega ou retirada/i);
    expect(result.reply).toMatch(/endereço/i);

    result = applyOrderTurn({
      draft: result.draft,
      decision: decision({
        address: { street: 'Rua das Flores', number: '123', city: 'Campo Grande' },
      }),
      question: 'Rua das Flores, 123, Campo Grande',
      lastReply: result.reply,
      ...base,
    });
    expect(result.missing).toEqual(['schedule']);
    expect(result.reply).toMatch(/quando/i);

    result = applyOrderTurn({
      draft: result.draft,
      decision: decision({ scheduleText: 'o quanto antes' }),
      question: 'O quanto antes',
      lastReply: result.reply,
      ...base,
    });
    expect(result.complete).toBe(true);
    expect(result.action).toBe('summary');
    expect(result.draft.stage).toBe('confirming');
    expect(result.reply).toContain('Posso registrar este pedido?');

    result = applyOrderTurn({
      draft: result.draft,
      decision: decision({ intent: 'collect' }),
      question: 'pode ser',
      lastReply: result.reply,
      ...base,
    });
    expect(result.action).toBe('confirm');
  });

  it('assume a retirada quando a entrega está desabilitada e descarta a cotação', () => {
    const draft = draftWith();
    draft.deliveryQuote = {
      provider: 'uber',
      externalId: 'quote-1',
      feeCents: 1200,
      currency: 'BRL',
      quotedAt: new Date().toISOString(),
    };
    const result = applyOrderTurn({
      draft,
      decision: decision({ intent: 'collect' }),
      question: 'sim',
      lastReply: 'A retirada na loja é a única opção disponível. Posso seguir com a retirada?',
      deliveryEnabled: false,
      pickupEnabled: true,
      receivedMessage: defaultOrderReceivedMessage,
    });
    expect(result.draft.fulfillment).toBe('PICKUP');
    expect(result.draft.deliveryQuote).toBeUndefined();
    expect(result.complete).toBe(true);
    expect(result.reply).toContain('Retirada na loja');
    expect(result.reply).not.toContain('Entrega:');
  });

  it('pede o horário quando o cliente informa apenas o dia', () => {
    const draft = draftWith({ scheduleText: 'pra hoje' });
    const result = applyOrderTurn({
      draft,
      decision: decision({ intent: 'collect' }),
      question: 'pra hoje',
      lastReply: 'Para quando você quer receber?',
      ...base,
    });
    expect(result.complete).toBe(false);
    expect(result.missing).toContain('schedule.time');
    expect(result.action).toBe('ask');
    expect(result.reply).toMatch(/que horas|horário/i);
  });

  it('só confirma depois de apresentar o resumo', () => {
    const draft = draftWith();
    draft.stage = 'confirming';
    const first = applyOrderTurn({
      draft,
      decision: decision({ intent: 'confirm' }),
      question: 'sim',
      lastReply: 'Posso registrar este pedido?',
      ...base,
    });
    expect(first.action).toBe('confirm');
  });

  it('registra o pedido sem a mensagem automática quando o aviso está desligado', () => {
    const draft = draftWith();
    draft.stage = 'confirming';
    const result = applyOrderTurn({
      draft,
      decision: decision({ intent: 'confirm' }),
      question: 'sim',
      lastReply: 'Posso registrar este pedido?',
      ...base,
      receivedMessageEnabled: false,
    });
    expect(result.action).toBe('confirm');
    expect(result.reply).toBe('');
  });

  it('não confirma quando o cliente faz outra pergunta no resumo', () => {
    const draft = draftWith();
    draft.stage = 'confirming';
    const result = applyOrderTurn({
      draft,
      decision: decision({ intent: 'confirm' }),
      message: 'A entrega custa R$ 10.',
      question: 'Quanto custa a entrega?',
      lastReply: 'Posso registrar este pedido?',
      ...base,
    });
    expect(result.action).toBe('summary');
    expect(result.reply).toBe('A entrega custa R$ 10.');
  });

  it('confirma mesmo quando a extração tenta mudar o horário em "pode ser"', () => {
    const draft = draftWith();
    draft.stage = 'confirming';
    const result = applyOrderTurn({
      draft,
      decision: decision({ intent: 'collect', scheduleText: 'Pode ser.' }),
      question: 'Pode ser.',
      lastReply: 'Posso registrar este pedido?',
      ...base,
    });
    expect(result.action).toBe('confirm');
    expect(result.draft.scheduleText).toBe('o quanto antes');
  });

  it('não confirma quando a mesma mensagem muda o endereço', () => {
    const draft = draftWith();
    draft.stage = 'confirming';
    const result = applyOrderTurn({
      draft,
      decision: decision({ intent: 'confirm', address: { street: 'Rua Nova' } }),
      question: 'sim, troca o endereço para Rua Nova',
      lastReply: 'Posso registrar este pedido?',
      ...base,
    });
    expect(result.action).toBe('summary');
    expect(result.draft.address.street).toBe('Rua Nova');
    expect(result.reply).toContain('Rua Nova');
  });

  it('reconhece entrega/retirada quando a extração falha', () => {
    const draft = mergeOrderDraft(
      null,
      decision({ intent: 'collect', items: [{ description: 'Ração' }] }),
      'draft-falha',
    );
    const result = applyOrderTurn({
      draft,
      decision: decision({}),
      question: 'retirada',
      lastReply: 'Você prefere entrega ou retirada na loja?',
      ...base,
    });
    expect(result.draft.fulfillment).toBe('PICKUP');
    expect(result.reply).toContain('quando');
  });

  it('não interpreta uma pergunta sobre entrega como escolha de modalidade', () => {
    const draft = mergeOrderDraft(
      null,
      decision({ intent: 'collect', items: [{ description: 'Ração' }] }),
      'draft-pergunta',
    );
    const result = applyOrderTurn({
      draft,
      decision: decision({}),
      question: 'Vocês fazem entrega?',
      lastReply: 'Você prefere entrega ou retirada na loja?',
      ...base,
    });
    expect(result.draft.fulfillment).toBe('UNKNOWN');
    expect(result.reply).toContain('entrega ou retirada');
  });

  it('cancela e limpa a coleta', () => {
    const result = applyOrderTurn({
      draft: draftWith(),
      decision: decision({ intent: 'cancel' }),
      message: 'Tudo bem, cancelei.',
      question: 'Deixa pra lá',
      ...base,
    });
    expect(result.action).toBe('cancel');
    expect(result.reply).toBe('Tudo bem, cancelei.');
  });

  it('pede CEP e bairro uma única vez quando a Uber está pronta e assume a UF', () => {
    let result = applyOrderTurn({
      draft: null,
      decision: decision({
        intent: 'collect',
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
        scheduleText: 'o quanto antes',
      }),
      question: 'Quero ração, entrega na Rua A, 10, Campo Grande, o quanto antes',
      uberAddressRequired: true,
      ...base,
    });
    expect(result.action).toBe('ask');
    expect(result.recommended).toEqual(['address.postalCode', 'address.neighborhood']);
    expect(result.draft.address.state).toBe('MS');
    expect(result.draft.stage).toBe('collecting');
    expect(result.reply).toContain('CEP');
    expect(result.reply).not.toMatch(/UF|loja|MS/i);

    const replied = result.reply;
    result = applyOrderTurn({
      draft: result.draft,
      decision: decision({}),
      question: 'Não sei',
      lastReply: replied,
      uberAddressRequired: true,
      ...base,
    });
    expect(result.action).toBe('summary');
    expect(result.draft.stage).toBe('confirming');
  });

  it('mantém a UF assumida depois da pergunta de CEP e bairro', () => {
    let result = applyOrderTurn({
      draft: null,
      decision: decision({
        intent: 'collect',
        items: [{ description: 'Carne' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
        scheduleText: 'o quanto antes',
      }),
      question: 'Entrega na Rua A, 10, Campo Grande, o quanto antes',
      uberAddressRequired: true,
      ...base,
    });
    expect(result.action).toBe('ask');
    expect(result.reply).toContain('CEP');
    const cepQuestion = result.reply;

    result = applyOrderTurn({
      draft: result.draft,
      decision: decision({ address: { state: 'MS' } }),
      question: 'Não sei o CEP nem a UF.',
      lastReply: cepQuestion,
      uberAddressRequired: true,
      ...base,
    });
    expect(result.action).toBe('summary');
    expect(result.reply).not.toContain('/MS');
    expect(result.reply).toContain('Campo Grande');
  });

  it('vai direto ao resumo quando o cliente informa CEP, UF e bairro', () => {
    let result = applyOrderTurn({
      draft: null,
      decision: decision({
        intent: 'collect',
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
        scheduleText: 'o quanto antes',
      }),
      question: 'Quero ração, entrega na Rua A, 10, Campo Grande, o quanto antes',
      uberAddressRequired: true,
      ...base,
    });
    const asked = result.reply;
    result = applyOrderTurn({
      draft: result.draft,
      decision: decision({
        address: { state: 'MS', postalCode: '79000-000', neighborhood: 'Centro' },
      }),
      question: 'CEP 79000-000, MS, Centro',
      lastReply: asked,
      uberAddressRequired: true,
      ...base,
    });
    expect(result.recommended).toEqual([]);
    expect(result.action).toBe('summary');
    expect(result.reply).toContain('CEP 79000-000');
  });

  it('não mostra a UF assumida quando o cliente não a informou', () => {
    let result = applyOrderTurn({
      draft: null,
      decision: decision({
        intent: 'collect',
        items: [{ description: 'Carne' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
        scheduleText: 'o quanto antes',
      }),
      question: 'Entrega na Rua A, 10, Campo Grande, o quanto antes',
      ...base,
    });
    expect(result.draft.stateAssumed).toBe(true);
    expect(buildOrderSummary(result.draft)).not.toContain('/MS');

    result = applyOrderTurn({
      draft: result.draft,
      decision: decision({ address: { state: 'MS' } }),
      message: 'Quanto custa?',
      question: 'Quanto custa a entrega?',
      ...base,
    });
    expect(result.draft.stateAssumed).toBe(true);
    expect(buildOrderSummary(result.draft)).not.toContain('/MS');
  });

  it('mostra a UF quando o cliente a informa', () => {
    const result = applyOrderTurn({
      draft: null,
      decision: decision({
        intent: 'collect',
        items: [{ description: 'Carne' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
        scheduleText: 'o quanto antes',
      }),
      question: 'Entrega na Rua A, 10, Campo Grande/MS, o quanto antes',
      ...base,
    });
    expect(result.draft.stateAssumed).toBe(false);
    expect(buildOrderSummary(result.draft)).toContain('/MS');
  });

  it('não pede CEP, UF ou bairro quando a Uber não está pronta', () => {
    const result = applyOrderTurn({
      draft: draftWith(),
      decision: decision({}),
      question: 'pode registrar',
      ...base,
    });
    expect(result.recommended).toEqual([]);
    expect(result.reply).not.toMatch(/CEP|UF|bairro/i);
  });

  it('substitui perguntas de campos já preenchidos ou opcionais', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        intent: 'collect',
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
      }),
      'draft-guarda',
    );
    for (const message of [
      'Você prefere entrega ou retirada?',
      'Qual o bairro?',
      'Qual o CEP?',
      'Qual o endereço completo? Informe rua, número e cidade.',
    ]) {
      const result = applyOrderTurn({
        draft,
        decision: decision({}),
        message,
        question: 'ok',
        ...base,
      });
      expect(result.action).toBe('ask');
      expect(result.missing).toEqual(['schedule']);
      expect(result.reply).toMatch(/quando/i);
    }
  });

  it('não pula a ordem dos campos: endereço antes do horário', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        intent: 'collect',
        items: [{ description: 'Carne' }],
        fulfillment: 'DELIVERY',
      }),
      'draft-ordem',
    );
    const result = applyOrderTurn({
      draft,
      decision: decision({}),
      message: 'Qual dia e horário você gostaria de receber?',
      question: 'Entrega',
      ...base,
    });
    expect(result.missing[0]).toBe('address.street');
    expect(result.reply).toMatch(/endereço/i);
    expect(result.reply).not.toMatch(/horário/i);
  });

  it('não aceita resumo antecipado enquanto faltam campos', () => {
    const draft = mergeOrderDraft(
      null,
      decision({ intent: 'collect', items: [{ description: 'Carne' }] }),
      'draft-resumo',
    );
    const result = applyOrderTurn({
      draft,
      decision: decision({}),
      message:
        'Por favor, confirme se o pedido está correto: 10 kg de carne, entrega a definir, endereço não informado.',
      question: 'Oi, quero 10 quilos de carne.',
      ...base,
    });
    expect(result.action).toBe('ask');
    expect(result.reply).toMatch(/entrega ou retirada/i);
    expect(result.reply).not.toMatch(/Resumo do pedido/i);
  });

  it('mantém respostas informativas no meio da coleta', () => {
    const draft = mergeOrderDraft(
      null,
      decision({ intent: 'collect', items: [{ description: 'Ração' }] }),
      'draft-info',
    );
    const result = applyOrderTurn({
      draft,
      decision: decision({}),
      message: 'Entregamos até as 20h.',
      question: 'Vocês entregam até que horas?',
      ...base,
    });
    expect(result.action).toBe('ask');
    expect(result.reply).toBe('Entregamos até as 20h.');
  });

  it('evita repetir exatamente a última pergunta', () => {
    const draft = mergeOrderDraft(
      null,
      decision({
        intent: 'collect',
        items: [{ description: 'Ração' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
      }),
      'draft-repeticao',
    );
    const lastReply = 'Para quando você quer receber?';
    const result = applyOrderTurn({
      draft,
      decision: decision({}),
      message: lastReply,
      question: 'não sei',
      lastReply,
      ...base,
    });
    expect(result.reply).toMatch(/^Não entendi\./);
  });

  it('extrai os campos perguntados para a guarda de repetição', () => {
    expect(askedOrderFields('Você prefere entrega ou retirada?')).toEqual(['fulfillment']);
    expect(askedOrderFields('Qual o CEP e a UF?')).toEqual(['address.postalCode', 'address.state']);
    expect(askedOrderFields('Qual o endereço completo? Informe rua, número e cidade.')).toEqual([
      'address.street',
      'address.number',
      'address.city',
    ]);
  });

  it('não herda o horário de um pedido anterior em um pedido novo', () => {
    const result = applyOrderTurn({
      draft: null,
      decision: decision({
        intent: 'collect',
        items: [{ description: 'Ração', quantity: '1' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
        scheduleText: 'amanhã de tarde às 17',
        scheduledFor: '2026-12-17T17:00:00-04:00',
      }),
      question: 'Quero 1 ração para entrega',
      ...base,
    });
    expect(result.draft.scheduleText).toBe('');
    expect(result.draft.scheduledFor).toBeUndefined();
    expect(result.missing).toContain('schedule');
    expect(result.action).toBe('ask');
    expect(result.reply).toMatch(/quando/i);
  });

  it('troca o horário do rascunho quando o cliente pede para receber agora', () => {
    const draft = draftWith();
    const result = applyOrderTurn({
      draft,
      decision: decision({
        intent: 'collect',
        scheduleText: 'amanhã de tarde às 17',
        scheduledFor: '2026-12-17T17:00:00-04:00',
      }),
      question: 'Quero pra entrega agora',
      ...base,
    });
    expect(result.draft.scheduleText).toBe('agora');
    expect(result.draft.scheduledFor).toBeUndefined();
    expect(result.action).toBe('summary');
    expect(result.reply).toContain('Quando: agora');
  });

  it('usa "agora" em um pedido novo mesmo se a extração repetir o horário anterior', () => {
    const result = applyOrderTurn({
      draft: null,
      decision: decision({
        intent: 'collect',
        items: [{ description: 'Carne moída', quantity: '10 kg' }],
        fulfillment: 'DELIVERY',
        address: { street: 'Rua A', number: '10', city: 'Campo Grande' },
        scheduleText: 'amanhã de tarde às 17',
        scheduledFor: '2026-12-17T17:00:00-04:00',
      }),
      question: 'Quero 10 kg de carne moída pra entrega agora',
      ...base,
    });
    expect(result.draft.scheduleText).toBe('agora');
    expect(result.draft.scheduledFor).toBeUndefined();
    expect(result.action).toBe('summary');
    expect(result.reply).toContain('Quando: agora');
  });
});
