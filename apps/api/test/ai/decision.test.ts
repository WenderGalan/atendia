import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: {
    OPENROUTER_API_KEY: 'test-key',
    OPENROUTER_TEXT_MODEL: 'openai/gpt-oss-120b',
    BUSINESS_TIME_ZONE: 'America/Campo_Grande',
  },
}));
vi.mock('../../src/db/models.js', () => ({
  Settings: {
    findOne: vi.fn(async () => ({
      temperature: 0.2,
      reasoningEffort: '',
      additionalInstructions: '',
      noAnswerAction: 'CLARIFY_THEN_HANDOFF',
    })),
  },
  KnowledgeTopic: {
    find: vi.fn(() => ({
      lean: vi.fn(async () => [
        {
          _id: 'topic-1',
          title: 'Entrega',
          categories: [],
          alternativeQuestions: [],
          keywords: [],
          answer: 'Entregamos em casa.',
        },
      ]),
    })),
  },
  KnowledgeCategory: {
    find: vi.fn(() => ({ select: vi.fn(() => ({ lean: vi.fn(async () => []) })) })),
  },
}));

import { decide, parseDecisionContent, relevantTopics } from '../../src/ai.js';
import { KnowledgeTopic, KnowledgeCategory } from '../../src/db/models.js';
import { emptyOrderDraft } from '../../src/services/orders.js';

describe('decisão estruturada da IA', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  finish_reason: 'stop',
                  message: {
                    content: JSON.stringify({
                      action: 'reply',
                      message: 'Sim, entregamos em casa.',
                      knowledgeIds: ['topic-1'],
                    }),
                  },
                },
              ],
            }),
            { status: 200 },
          ),
      ),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('aceita campos vazios omitidos e cercas de código sem liberar fonte inválida', () => {
    expect(
      parseDecisionContent('```json\n{"action":"handoff","reason":"Sem informação"}\n```'),
    ).toEqual({ action: 'handoff', message: '', knowledgeIds: [], reason: 'Sem informação' });
    expect(() => parseDecisionContent('texto sem JSON')).toThrow('Resposta estruturada inválida');
  });

  it('pede esquema estrito a um provedor rápido e valida a resposta', async () => {
    const decision = await decide('user-1', 'Vocês fazem entrega?', [], 0);
    expect(decision.action).toBe('reply');
    expect(decision.knowledgeIds).toEqual(['topic-1']);
    const request = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);
    expect(request.response_format.type).toBe('json_schema');
    expect(request.response_format.json_schema.strict).toBe(true);
    expect(request.provider).toEqual({ sort: 'throughput', require_parameters: true });
    expect(request.plugins).toContainEqual({ id: 'response-healing' });
  });

  it('encontra a identidade do assistente para a pergunta quem é você', async () => {
    vi.mocked(KnowledgeTopic.find).mockReturnValueOnce({
      lean: async () => [
        {
          _id: 'identity-1',
          title: 'Sobre o assistente e o comércio',
          source: 'additional_instructions',
          categories: [],
          alternativeQuestions: ['Quem é você?'],
          keywords: ['identidade do assistente'],
          answer: 'Você é o Troquinho, assistente virtual dos supermercados Sem Troco.',
        },
      ],
    } as any);
    const topics = await relevantTopics('user-1', 'Quem é você?');
    expect(topics.map((t) => String(t._id))).toEqual(['identity-1']);
  });

  it('não usa tópicos de uma categoria inativa nas respostas', async () => {
    vi.mocked(KnowledgeTopic.find).mockReturnValueOnce({
      lean: async () => [
        {
          _id: 'topic-1',
          title: 'Entrega',
          categories: ['Entrega'],
          alternativeQuestions: [],
          keywords: [],
          answer: 'Entregamos em casa.',
        },
      ],
    } as any);
    vi.mocked(KnowledgeCategory.find).mockReturnValueOnce({
      select: () => ({ lean: async () => [{ name: 'Entrega' }] }),
    } as any);
    expect(await relevantTopics('user-1', 'Vocês fazem entrega?')).toEqual([]);
  });

  it('mantém tópicos com mais de uma categoria quando ao menos uma está ativa', async () => {
    vi.mocked(KnowledgeTopic.find).mockReturnValueOnce({
      lean: async () => [
        {
          _id: 'topic-1',
          title: 'Entrega',
          categories: ['Entrega', 'Outros'],
          alternativeQuestions: [],
          keywords: [],
          answer: 'Entregamos em casa.',
        },
      ],
    } as any);
    vi.mocked(KnowledgeCategory.find).mockReturnValueOnce({
      select: () => ({ lean: async () => [{ name: 'Entrega' }] }),
    } as any);
    const topics = await relevantTopics('user-1', 'Vocês fazem entrega?');
    expect(topics.map((topic) => String(topic._id))).toEqual(['topic-1']);
  });

  it('encontra fatos que aparecem apenas na resposta cadastrada', async () => {
    vi.mocked(KnowledgeTopic.find).mockReturnValueOnce({
      lean: async () => [
        {
          _id: 'topic-1',
          title: 'Trocas',
          categories: [],
          alternativeQuestions: [],
          keywords: [],
          answer: 'Para trocar um produto, apresente o comprovante e o item sem uso.',
        },
      ],
    } as any);
    const topics = await relevantTopics('user-1', 'Preciso levar o comprovante?');
    expect(topics.map((topic) => String(topic._id))).toEqual(['topic-1']);
  });

  it('instrui o modelo a adaptar os fatos à pergunta, sem copiar o tópico inteiro', async () => {
    await decide('user-1', 'Vocês fazem entrega?', [], 0);
    const request = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);
    const instruction = request.messages[0].content;
    expect(instruction).toContain('fonte de fatos, não uma resposta pronta');
    expect(instruction).toContain('somente os fatos pertinentes');
    expect(instruction).toContain('menor conjunto de fatos que resolve a pergunta');
    expect(instruction).toContain('não copie a resposta inteira');
    expect(request.messages[1].content).toContain('Vocês fazem entrega?');
  });

  it('responde ao horário atual com ressalva quando só o cliente informou os períodos', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T20:00:00Z'));
    const question =
      'Hoje o mercado funciona das 06:00 às 12:30 e das 15:00 às 20:00. Que horas são agora para confirmar se estamos abertos?';
    const decision = await decide('user-1', question, [], 0);
    expect(decision.action).toBe('time_reply');
    expect(decision.message).toContain('Agora são 16:00');
    expect(decision.message).toContain('estaria aberto');
    expect(decision.message).toContain('horários oficiais');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('usa horário informado anteriormente pelo cliente somente no mesmo dia', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T20:00:00Z'));
    const history = [
      {
        fromMe: false,
        body: 'Hoje funcionamos das 06:00 às 12:30 e das 15:00 às 20:00.',
        timestamp: Date.parse('2026-12-02T19:55:00Z') / 1000,
      },
    ];
    const decision = await decide('user-1', 'Estamos abertos agora?', history, 0);
    expect(decision.action).toBe('time_reply');
    expect(decision.message).toContain('estaria aberto');
    const old = [{ ...history[0], timestamp: Date.parse('2026-12-01T19:55:00Z') / 1000 }];
    const stale = await decide('user-1', 'Estamos abertos agora?', old, 0);
    expect(stale.message).toContain('Não tenho um horário de funcionamento cadastrado');
  });

  it('usa o horário cadastrado para confirmar a abertura sem chamar o modelo', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T20:00:00Z'));
    vi.mocked(KnowledgeTopic.find).mockReturnValueOnce({
      lean: async () => [
        {
          _id: 'topic-1',
          title: 'Horário de funcionamento',
          categories: [],
          alternativeQuestions: [],
          keywords: [],
          answer: 'Das 06:00 às 12:30 e das 15:00 às 20:00',
        },
      ],
    } as any);
    const decision = await decide('user-1', 'Estamos abertos agora?', [], 0);
    expect(decision.action).toBe('reply');
    expect(decision.message).toContain('Agora são 16:00');
    expect(decision.message).toContain('estamos abertos');
    expect(decision.knowledgeIds).toEqual(['topic-1']);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('fornece a hora ao modelo quando o tópico tem regras por dia', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T20:00:00Z'));
    vi.mocked(KnowledgeTopic.find).mockReturnValueOnce({
      lean: async () => [
        {
          _id: 'topic-1',
          title: 'Horário de funcionamento',
          categories: [],
          alternativeQuestions: [],
          keywords: [],
          answer: 'De segunda a sexta, das 06:00 às 12:30 e das 15:00 às 20:00',
        },
      ],
    } as any);
    await decide('user-1', 'Estamos abertos agora?', [], 0);
    const request = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);
    expect(request.messages[0].content).toContain('16:00');
    expect(request.messages[0].content).toContain('Horário de funcionamento');
  });

  it('não confirma preço de imagem usando tópico sem dados de preço', async () => {
    const question =
      'Este preço da promoção está certo? [Descrição da imagem enviada pelo cliente, não verificada: Arroz 5 kg, R$ 19,90.]';
    vi.mocked(KnowledgeTopic.find).mockReturnValueOnce({
      lean: async () => [
        {
          _id: 'topic-1',
          title: 'Arroz',
          categories: [],
          alternativeQuestions: [],
          keywords: [],
          answer: 'Temos arroz de 5 kg.',
        },
      ],
    } as any);
    const decision = await decide('user-1', question, [], 0);
    expect(decision.action).toBe('handoff');
    expect(decision.reason).toContain('Preço ou promoção sem confirmação');
  });

  it('identifica resposta truncada sem aceitar texto parcial', async () => {
    const payload = {
      choices: [{ finish_reason: 'length', message: { content: '{\"action\":\"reply\"' } }],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })),
    );
    await expect(decide('user-1', 'Vocês fazem entrega?', [], 0)).rejects.toThrow(
      'Resposta estruturada incompleta',
    );
  });

  it('inclui o rascunho de pedido no prompt e aceita a ação order', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  action: 'order',
                  message: 'Qual o endereço completo para a entrega?',
                  knowledgeIds: [],
                  reason: '',
                  order: {
                    intent: 'collect',
                    items: [{ description: 'Ração', quantity: '2', notes: '' }],
                    fulfillment: 'DELIVERY',
                    address: {
                      street: 'Rua das Flores',
                      number: '',
                      complement: '',
                      neighborhood: '',
                      city: '',
                      state: '',
                      postalCode: '',
                      reference: '',
                    },
                    scheduleText: '',
                    scheduledFor: '',
                    notes: '',
                  },
                }),
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const draft = emptyOrderDraft('draft-1');
    draft.items = [{ description: 'Ração', quantity: '2', notes: '' }];
    draft.fulfillment = 'DELIVERY';
    draft.address.street = 'Rua das Flores';
    const decision = await decide('user-1', 'Quero encomendar ração', [], 0, {
      enabled: true,
      deliveryEnabled: true,
      pickupEnabled: true,
      draft,
      savedAddress: null,
    });
    expect(decision.action).toBe('order');
    const requests = vi
      .mocked(fetch)
      .mock.calls.map(
        (call) => JSON.parse((call[1] as RequestInit).body as string) as Record<string, any>,
      );
    const extraction = requests.find((request) =>
      String(request.messages[0].content).includes('Você extrai dados'),
    );
    const conversation = requests.find((request) =>
      String(request.messages[0].content).includes('PEDIDOS'),
    );
    expect(extraction?.messages[1].content).toContain('Rua das Flores');
    expect(conversation?.messages[1].content).toContain('o número do endereço');
    expect(conversation?.max_completion_tokens).toBe(1600);
    expect(conversation?.response_format.json_schema.schema.required).toContain('order');
  });

  it('pede CEP, UF e bairro no prompt apenas com a cotação Uber pronta', async () => {
    const draft = emptyOrderDraft('draft-uber');
    draft.items = [{ description: 'Ração', quantity: '1', notes: '' }];
    draft.fulfillment = 'DELIVERY';
    draft.address = {
      street: 'Rua A',
      number: '10',
      complement: '',
      neighborhood: '',
      city: 'Campo Grande',
      state: '',
      postalCode: '',
      reference: '',
    };
    await decide('user-1', 'Quero ração', [], 0, {
      enabled: true,
      deliveryEnabled: true,
      pickupEnabled: true,
      draft,
      savedAddress: null,
      deliveryQuoteEnabled: true,
      deliveryQuoteConfigured: true,
    });
    const requests = vi
      .mocked(fetch)
      .mock.calls.map(
        (call) => JSON.parse((call[1] as RequestInit).body as string) as Record<string, any>,
      );
    const conversation = requests.find((request) =>
      String(request.messages[0].content).includes('PEDIDOS'),
    );
    expect(conversation?.messages[0].content).toContain('peça uma única vez o CEP e o bairro');
    expect(conversation?.messages[0].content).toContain('Não explique regras internas');
    expect(conversation?.messages[0].content).toContain('CEP');
    expect(conversation?.messages[1].content).toContain('Dados recomendados');
    const extraction = requests.find((request) =>
      String(request.messages[0].content).includes('Você extrai dados'),
    );
    expect(extraction?.temperature).toBe(0.1);
    vi.mocked(fetch).mockClear();
    await decide('user-1', 'Quero ração', [], 0, {
      enabled: true,
      deliveryEnabled: true,
      pickupEnabled: true,
      draft,
      savedAddress: null,
      deliveryQuoteEnabled: false,
      deliveryQuoteConfigured: false,
    });
    const withoutQuote = vi
      .mocked(fetch)
      .mock.calls.map(
        (call) => JSON.parse((call[1] as RequestInit).body as string) as Record<string, any>,
      )
      .find((request) => String(request.messages[0].content).includes('PEDIDOS'));
    expect(String(withoutQuote?.messages?.[0]?.content || '')).toContain('Não peça CEP');
  });

  it('avisa a extração quando a entrega está desabilitada', async () => {
    const draft = emptyOrderDraft('draft-pickup');
    draft.items = [{ description: 'Ração', quantity: '1', notes: '' }];
    await decide('user-1', 'Quero ração', [], 0, {
      enabled: true,
      deliveryEnabled: false,
      pickupEnabled: true,
      draft,
      savedAddress: null,
    });
    const requests = vi
      .mocked(fetch)
      .mock.calls.map(
        (call) => JSON.parse((call[1] as RequestInit).body as string) as Record<string, any>,
      );
    const extraction = requests.find((request) =>
      String(request.messages[0].content).includes('Você extrai dados'),
    );
    expect(extraction?.messages[0].content).toContain('A entrega está desabilitada nesta conta');
    expect(extraction?.messages[0].content).toContain('nunca use fulfillment DELIVERY');
  });

  it('converte uma ação order em handoff quando pedidos estão desabilitados', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  action: 'order',
                  message: 'Quer encomendar?',
                  knowledgeIds: [],
                  reason: '',
                  order: { intent: 'collect' },
                }),
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const decision = await decide('user-1', 'Quero encomendar', [], 0);
    expect(decision.action).toBe('handoff');
    expect(decision.reason).toContain('Pedidos desabilitados');
  });
});
