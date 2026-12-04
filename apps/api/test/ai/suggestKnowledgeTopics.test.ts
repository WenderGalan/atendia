import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: { OPENROUTER_API_KEY: 'test-key', OPENROUTER_TEXT_MODEL: 'test-model' },
}));
vi.mock('../../src/db/models.js', () => ({
  Settings: { findOne: vi.fn(async () => ({ temperature: 0.2, reasoningEffort: '' })) },
  KnowledgeCategory: {
    find: vi.fn(() => ({ select: () => ({ lean: async () => [{ name: 'Outros' }] }) })),
  },
}));
vi.mock('../../src/services/categories.js', () => ({ ensureCategories: vi.fn(async () => {}) }));

import { suggestKnowledgeTopics } from '../../src/ai.js';
import { prepareEvidence } from '../../src/services/knowledgeSuggestions.js';

const conversations = Array.from({ length: 25 }, (_, index) =>
  prepareEvidence(`${index}@c.us`, `Cliente ${index}`, `C${index + 1}`, [
    {
      id: `answer-${index}`,
      body: `Retire o pedido ${index} na loja.`,
      fromMe: true,
      timestamp: 2,
      type: 'chat',
    },
    {
      id: `question-${index}`,
      body: `Posso retirar o pedido ${index}?`,
      fromMe: false,
      timestamp: 1,
      type: 'chat',
    },
  ])!,
);

const response = (content: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), {
    status: 200,
  });

describe('análise de conversas em duas etapas', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('monta lotes dinâmicos, consolida e limita chamadas simultâneas à IA', async () => {
    let active = 0;
    let maxActive = 0;
    let extractionCalls = 0;
    let consolidationCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options: RequestInit) => {
        active++;
        maxActive = Math.max(maxActive, active);
        try {
          await new Promise((resolve) => setTimeout(resolve, 5));
          const request = JSON.parse(options.body as string);
          const system = String(request.messages[0].content || '');
          const payload = JSON.parse(request.messages[1].content) as any;
          if (system.includes('Você consolida')) {
            consolidationCalls++;
            return response({
              topics: (payload as Array<{ id: string }>).map((candidate) => ({
                title: `Retirada ${candidate.id}`,
                category: 'Outros',
                alternativeQuestions: [],
                keywords: [],
                answer: 'Retire o pedido na loja.',
                sources: [candidate.id],
              })),
            });
          }
          extractionCalls++;
          const batch = payload as Array<{
            ref: string;
            messages: Array<{ ref: string; role: string; text: string }>;
          }>;
          return response({
            suggestions: batch.slice(0, 3).map((chat) => ({
              title: `Retirada ${chat.ref}`,
              category: 'Outros',
              alternativeQuestions: [],
              keywords: [],
              answer: chat.messages[1].text,
              questionRef: chat.messages[0].ref,
              answerRef: chat.messages[1].ref,
            })),
          });
        } finally {
          active--;
        }
      }),
    );
    const result = await suggestKnowledgeTopics('user-1', conversations, []);
    expect(extractionCalls).toBe(4);
    expect(consolidationCalls).toBe(1);
    expect(result.suggestions).toHaveLength(10);
    expect(result.candidates).toBe(10);
    expect(result.failedBatches).toBe(0);
    expect(result.partial).toBe(false);
    expect(maxActive).toBe(4);
  });

  it('retorna parcial sem chamar a IA quando o prazo já terminou', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const result = await suggestKnowledgeTopics('user-1', conversations, [], {
      deadlineAt: Date.now(),
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.suggestions).toEqual([]);
    expect(result.failedBatches).toBe(0);
    expect(result.partial).toBe(true);
  });

  it('usa o merge determinístico quando a consolidação falha', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options: RequestInit) => {
        const request = JSON.parse(options.body as string);
        const system = String(request.messages[0].content || '');
        if (system.includes('Você consolida')) return response({ invalid: true });
        const batch = JSON.parse(request.messages[1].content) as Array<{
          ref: string;
          messages: Array<{ ref: string; role: string; text: string }>;
        }>;
        return response({
          suggestions: batch.slice(0, 3).map((chat) => ({
            title: `Retirada ${chat.ref}`,
            category: 'Outros',
            alternativeQuestions: [],
            keywords: [],
            answer: chat.messages[1].text,
            questionRef: chat.messages[0].ref,
            answerRef: chat.messages[1].ref,
          })),
        });
      }),
    );
    const result = await suggestKnowledgeTopics('user-1', conversations, []);
    expect(result.suggestions).toHaveLength(10);
    expect(result.consolidationFailed).toBe(true);
    expect(result.partial).toBe(true);
  });
});
