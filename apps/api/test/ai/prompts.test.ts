import { describe, expect, it } from 'vitest';
import {
  decisionSystemPrompt,
  decisionUserPrompt,
  draftSystemPrompt,
  imageDescriptionUserPrompt,
  knowledgeConsolidationSystemPrompt,
  knowledgeExtractionSystemPrompt,
  orderExtractionSystemPrompt,
  orderRules,
  PROMPT_LIMITS,
  prepareExistingTitlesForPrompt,
  prepareHistoryForPrompt,
  prepareQuestionForPrompt,
  prepareTopicsForPrompt,
  settingsMessageUserPrompt,
} from '../../src/ai/prompts.js';
import { emptyOrderDraft } from '../../src/services/orders.js';

const topic = (id: string, answer: string, source = 'faq') => ({
  _id: id,
  title: `Tópico ${id}`,
  source,
  answer,
});

describe('limites e preparação de contexto dos prompts', () => {
  it('limita o histórico total e mantém a mensagem mais recente', () => {
    const history = Array.from({ length: 20 }, (_, index) => ({
      id: `m${index}`,
      fromMe: index % 2 === 0,
      body: `${index}:`.padEnd(900, 'x'),
    }));
    const prepared = prepareHistoryForPrompt(history, { includeId: true });
    const total = prepared.reduce((sum, message) => sum + message.text.length, 0);
    expect(total).toBeLessThanOrEqual(PROMPT_LIMITS.historyMaxChars);
    expect(prepared.at(-1)?.id).toBe('m19');
    expect(prepared.at(-1)?.text.startsWith('19:')).toBe(true);
    expect(prepared[0].text.length).toBeLessThanOrEqual(PROMPT_LIMITS.historyMessageMaxChars);
  });

  it('limita a pergunta preservando o final', () => {
    const question = `${'a'.repeat(5000)}PERGUNTA FINAL`;
    const prepared = prepareQuestionForPrompt(question);
    expect(prepared.length).toBeLessThanOrEqual(PROMPT_LIMITS.questionMaxChars);
    expect(prepared.endsWith('PERGUNTA FINAL')).toBe(true);
    expect(prepared.startsWith('…')).toBe(true);
  });

  it('limita respostas de tópicos, mas preserva o tópico de instruções adicionais', () => {
    const prepared = prepareTopicsForPrompt([
      topic('t1', 'x'.repeat(5000)),
      topic('t2', 'y'.repeat(5000), 'additional_instructions'),
      ...Array.from({ length: 6 }, (_, index) => topic(`extra${index}`, 'z')),
    ]);
    expect(prepared).toHaveLength(PROMPT_LIMITS.topicMaxCount);
    expect(prepared[0].answer).toHaveLength(PROMPT_LIMITS.topicAnswerMaxChars);
    expect(prepared[1].answer).toHaveLength(PROMPT_LIMITS.additionalInstructionsTopicMaxChars);
  });

  it('reduz a amostra de títulos já cadastrados', () => {
    const titles = Array.from({ length: 100 }, (_, index) => `Título ${index} `.repeat(20));
    expect(prepareExistingTitlesForPrompt(titles)).toHaveLength(PROMPT_LIMITS.existingTitlesMax);
  });
});

describe('catálogo de prompts', () => {
  it('mantém o prefixo estável antes de data/hora e tópicos', () => {
    const first = decisionSystemPrompt({
      timeZone: 'America/Campo_Grande',
      currentDate: '04/12/2026',
      currentTime: '10:00',
      additionalInstructions: '',
      orderSection: '',
      topics: [topic('t1', 'Primeiro')],
    });
    const second = decisionSystemPrompt({
      timeZone: 'America/Campo_Grande',
      currentDate: '05/12/2026',
      currentTime: '11:30',
      additionalInstructions: '',
      orderSection: '',
      topics: [topic('t2', 'Segundo')],
    });
    const firstDynamic = first.indexOf('Data e hora atuais');
    const secondDynamic = second.indexOf('Data e hora atuais');
    expect(firstDynamic).toBeGreaterThan(1000);
    expect(firstDynamic).toBe(secondDynamic);
    expect(first.slice(0, firstDynamic)).toBe(second.slice(0, secondDynamic));
    expect(first.indexOf('Tópicos:')).toBeGreaterThan(firstDynamic);
  });

  it('não repete instruções adicionais quando o tópico já está no contexto', () => {
    const instructions = 'Você é o Troquinho, assistente dos supermercados Sem Troco.';
    const prompt = decisionSystemPrompt({
      timeZone: 'America/Campo_Grande',
      currentDate: '04/12/2026',
      currentTime: '10:00',
      additionalInstructions: '',
      orderSection: '',
      topics: [topic('t1', instructions, 'additional_instructions')],
    });
    expect(prompt.split(instructions)).toHaveLength(2);
  });

  it('mantém os dados do pedido existente apenas na mensagem do usuário', () => {
    const summary = 'Resumo exclusivo do pedido antigo';
    const orderContext = {
      enabled: true,
      deliveryEnabled: true,
      pickupEnabled: true,
      draft: null,
      savedAddress: null,
      existingOrder: {
        id: 'order-1',
        status: 'CONFIRMED' as const,
        summary,
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    };
    const rules = orderRules(orderContext, 'America/Campo_Grande');
    expect(rules).toContain('PEDIDOS:');
    expect(rules).not.toContain(summary);
    expect(rules).toContain('Nunca copie o horário de um pedido anterior');
    expect(rules).toContain('sem arredondar e sem converter para outro fuso');
    const user = decisionUserPrompt({
      history: [],
      question: 'Qual o status do meu pedido?',
      clarificationCount: 0,
      orderDraft: null,
      orderContext,
      missingOrder: [],
      uberMissing: [],
    });
    expect(user).toContain(summary);
  });

  it('não oferece entrega nem cotação quando a entrega está desabilitada', () => {
    const rules = orderRules(
      {
        enabled: true,
        deliveryEnabled: false,
        pickupEnabled: true,
        draft: null,
        savedAddress: null,
        deliveryQuoteEnabled: true,
        deliveryQuoteConfigured: true,
        defaultCity: 'Campo Grande',
      },
      'America/Campo_Grande',
    );
    expect(rules).toContain('A entrega está desabilitada');
    expect(rules).toContain('nunca use fulfillment DELIVERY');
    expect(rules).toContain('nunca use DELIVERY');
    expect(rules).not.toContain('fulfillment deve ser DELIVERY para entrega');
    expect(rules).toContain('A cotação de entrega está desabilitada ou não configurada');
    expect(rules).not.toContain('peça uma única vez o CEP e o bairro');
    expect(rules).not.toContain('A loja entrega somente em');
    expect(rules).not.toContain('Para entrega, peça rua, número e cidade');
    expect(rules).toContain('Para retirada, não peça endereço');
    const extraction = orderExtractionSystemPrompt({
      timeZone: 'America/Campo_Grande',
      currentDate: '04/12/2026',
      currentTime: '10:00',
      deliveryEnabled: false,
      pickupEnabled: true,
    });
    expect(extraction).toContain('A entrega está desabilitada nesta conta');
    expect(extraction).toContain('nunca use fulfillment DELIVERY');
  });

  it('não envia a cotação da entrega ao modelo quando a entrega está desabilitada', () => {
    const draft = emptyOrderDraft('draft-quote');
    draft.fulfillment = 'DELIVERY';
    draft.deliveryQuote = {
      provider: 'uber',
      externalId: 'quote-1',
      feeCents: 1234,
      currency: 'BRL',
      quotedAt: '2026-12-04T10:00:00.000Z',
    };
    const base = {
      history: [],
      question: 'sim',
      clarificationCount: 0,
      orderDraft: draft,
      missingOrder: ['fulfillment'],
      uberMissing: [],
    };
    const disabled = decisionUserPrompt({
      ...base,
      orderContext: {
        enabled: true,
        deliveryEnabled: false,
        pickupEnabled: true,
        draft,
        savedAddress: null,
      },
    });
    expect(disabled).not.toContain('deliveryQuote');
    expect(disabled).not.toContain('1234');
    const enabled = decisionUserPrompt({
      ...base,
      orderContext: {
        enabled: true,
        deliveryEnabled: true,
        pickupEnabled: true,
        draft,
        savedAddress: null,
      },
    });
    expect(enabled).toContain('deliveryQuote');
    expect(enabled).toContain('1234');
  });

  it('preserva entradas dinâmicas essenciais dos builders', () => {
    const orderExtraction = orderExtractionSystemPrompt({
      timeZone: 'America/Campo_Grande',
      currentDate: '04/12/2026',
      currentTime: '10:00',
      deliveryEnabled: true,
      pickupEnabled: true,
    });
    expect(orderExtraction).toContain('Você extrai dados');
    expect(orderExtraction).toContain('nunca copie o horário de um pedido anterior');
    expect(orderExtraction).toContain('sem arredondar e sem converter para outro fuso');
    expect(draftSystemPrompt(['Outros'])).toContain('"Outros"');
    const extraction = knowledgeExtractionSystemPrompt({
      categoryNames: ['Outros'],
      existingTitles: ['Entrega'],
    });
    expect(extraction).toContain('Títulos já cadastrados');
    expect(extraction).toContain('não é o texto final');
    expect(extraction).toContain('sem copiar a mensagem original');
    expect(extraction).toContain('não invente');
    const consolidation = knowledgeConsolidationSystemPrompt({
      categoryNames: ['Outros'],
      existingTitles: ['Entrega'],
    });
    expect(consolidation).toContain('não copie as mensagens originais');
    expect(consolidation).toContain('reescreva perguntas malformadas');
    expect(consolidation).toContain('Não invente');
    expect(imageDescriptionUserPrompt('Legenda do cliente')).toContain('Legenda do cliente');
    expect(
      JSON.parse(settingsMessageUserPrompt({ purpose: 'teste', additionalInstructions: 'tom' })),
    ).toEqual({ finalidade: 'teste', instrucoesAdicionais: 'tom' });
  });
});
