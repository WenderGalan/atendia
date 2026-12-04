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

const responseWith = (answer: string) =>
  new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              title: 'Encomenda',
              category: 'Horários',
              alternativeQuestions: ['Como encomendar?'],
              keywords: ['encomenda'],
              answer,
            }),
          },
        },
      ],
    }),
    { status: 200 },
  );

const requestBody = () =>
  JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);

const userMessage = () => requestBody().messages.find((m: any) => m.role === 'user').content;

afterEach(() => vi.unstubAllGlobals());

it('gera o rascunho apenas com as notas verificadas', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => responseWith('Encomendas com 48h de antecedência.')),
  );

  const result = await draft('user-1', '', 'Encomendas com 48h de antecedência.');

  expect(userMessage()).toContain('Pergunta do cliente: (não informada)');
  expect(userMessage()).toContain('Informações ou notas verificadas: Encomendas com 48h');
  expect(result.answer).toBe('Encomendas com 48h de antecedência.');
});

it('mantém as notas no answer quando o modelo devolve a resposta vazia', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => responseWith('')),
  );

  const result = await draft('user-1', '', 'Encomendas com 48h de antecedência.');

  expect(result.answer).toBe('Encomendas com 48h de antecedência.');
});

it('não inventa resposta quando só a pergunta do cliente é informada', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => responseWith('Resposta inventada pela IA.')),
  );

  const result = await draft('user-1', 'Como funciona a encomenda?', '');

  expect(userMessage()).toContain('Informações ou notas verificadas: (não informadas)');
  expect(result.title).toBe('Encomenda');
  expect(result.answer).toBe('');
});
