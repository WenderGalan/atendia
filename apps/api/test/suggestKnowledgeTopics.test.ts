import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config.js', () => ({
  config: { OPENROUTER_API_KEY: 'test-key', OPENROUTER_TEXT_MODEL: 'test-model' },
}));
vi.mock('../src/models.js', () => ({
  Settings: { findOne: vi.fn(async () => ({ temperature: 0.2, reasoningEffort: '' })) },
  KnowledgeCategory: {
    find: vi.fn(() => ({ select: () => ({ lean: async () => [{ name: 'Outros' }] }) })),
  },
}));
vi.mock('../src/categories.js', () => ({ ensureCategories: vi.fn(async () => {}) }));

import { suggestKnowledgeTopics } from '../src/ai.js';
import { prepareEvidence } from '../src/knowledgeSuggestions.js';

describe('análise de mais de 20 conversas', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('mantém todas as sugestões válidas e limita chamadas simultâneas à IA', async () => {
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
    let active = 0,
      maxActive = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options: RequestInit) => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        const request = JSON.parse(options.body as string);
        const batch = JSON.parse(request.messages[1].content) as Array<{
          ref: string;
          messages: Array<{ ref: string; role: string; text: string }>;
        }>;
        const suggestions = batch.slice(0, 3).map((chat) => ({
          title: `Retirada ${chat.ref}`,
          category: 'Outros',
          alternativeQuestions: [],
          keywords: [],
          answer: chat.messages[1].text,
          questionRef: chat.messages[0].ref,
          answerRef: chat.messages[1].ref,
        }));
        active--;
        return new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify({ suggestions }) } }] }),
          { status: 200 },
        );
      }),
    );
    const result = await suggestKnowledgeTopics('user-1', conversations, []);
    expect(result.suggestions).toHaveLength(15);
    expect(result.failedBatches).toBe(0);
    expect(maxActive).toBe(4);
  });

  it('retorna parcial sem chamar a IA quando o prazo já terminou', async () => {
    const conversation = prepareEvidence('1@c.us', 'Cliente 1', 'C1', [
      { id: 'answer', body: 'Retire na loja.', fromMe: true, timestamp: 2, type: 'chat' },
      { id: 'question', body: 'Posso retirar?', fromMe: false, timestamp: 1, type: 'chat' },
    ])!;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const result = await suggestKnowledgeTopics('user-1', [conversation], [], {
      deadline: Date.now(),
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.suggestions).toEqual([]);
    expect(result.failedBatches).toBe(1);
  });
});
