import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: { OPENROUTER_API_KEY: 'test-key', OPENROUTER_TEXT_MODEL: 'test-model' },
}));
vi.mock('../../src/services/categories.js', () => ({ ensureCategories: vi.fn(async () => {}) }));
vi.mock('../../src/db/models.js', () => ({
  Settings: { findOne: vi.fn(async () => ({ temperature: 0.2, reasoningEffort: 'high' })) },
  KnowledgeCategory: {
    find: vi.fn(() => ({
      select: vi.fn(() => ({ lean: vi.fn(async () => [{ name: 'Horários' }]) })),
    })),
  },
}));

import { draft } from '../../src/ai.js';

afterEach(() => vi.unstubAllGlobals());

it('usa raciocínio leve e roteamento rápido somente para gerar o rascunho', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    title: 'Horário',
                    category: 'Horários',
                    alternativeQuestions: [],
                    keywords: [],
                    answer: 'Das 8h às 18h.',
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        ),
    ),
  );

  const result = await draft('user-1', 'Qual é o horário?', 'Das 8h às 18h.');
  const request = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);

  expect(result.category).toBe('Horários');
  expect(request.reasoning_effort).toBe('low');
  expect(request.provider).toEqual({ sort: 'throughput' });
  expect(request.response_format).toEqual({ type: 'json_object' });
});
