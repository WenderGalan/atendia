import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: { OPENROUTER_API_KEY: 'test-key', OPENROUTER_TEXT_MODEL: 'test-model' },
}));
vi.mock('../../src/db/models.js', () => ({
  Settings: { findOne: vi.fn(async () => ({ temperature: 0.2, reasoningEffort: '' })) },
}));

import { improveKnowledgeAnswer } from '../../src/ai.js';

const response = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

describe('melhoria das informações verificadas', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('envia o texto e o contexto e devolve o texto revisado', async () => {
    const fetchMock = vi.fn(async (_url: string, _options: RequestInit) =>
      response('  A loja abre das 8h às 18h.  '),
    );
    vi.stubGlobal('fetch', fetchMock);
    const text = await improveKnowledgeAnswer('user-1', {
      text: 'abre 8 as 18',
      title: 'Horário de atendimento',
      question: 'Que horas abre?',
    });
    expect(text).toBe('A loja abre das 8h às 18h.');
    const request = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(request.messages[0].content).toContain('informações verificadas');
    expect(request.messages[1].content).toContain('abre 8 as 18');
    expect(request.messages[1].content).toContain('Horário de atendimento');
    expect(request.messages[1].content).toContain('Que horas abre?');
  });

  it('recusa uma resposta vazia', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response('   ')),
    );
    await expect(
      improveKnowledgeAnswer('user-1', { text: 'x', title: '', question: '' }),
    ).rejects.toThrow('Texto melhorado inválido');
  });
});
