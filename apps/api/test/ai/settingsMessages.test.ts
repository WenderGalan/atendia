import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: { OPENROUTER_API_KEY: 'test-key', OPENROUTER_TEXT_MODEL: 'test-model' },
}));
vi.mock('../../src/db/models.js', () => ({
  Settings: { findOne: vi.fn(async () => ({ temperature: 0.2, reasoningEffort: '' })) },
}));

import {
  generateSettingsMessage,
  improveAutomaticReplyFooter,
  settingsMessageFields,
} from '../../src/ai.js';

describe('geração de mensagens das configurações', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ choices: [{ message: { content: '  Mensagem pronta.  ' } }] }),
            { status: 200 },
          ),
      ),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('gera cada finalidade usando as instruções atuais, inclusive quando vazias', async () => {
    const purposes = new Set<string>();
    for (const field of settingsMessageFields) {
      expect(await generateSettingsMessage('user-1', field, 'Use um tom acolhedor.')).toBe(
        'Mensagem pronta.',
      );
      const request = JSON.parse(
        (vi.mocked(fetch).mock.calls.at(-1)?.[1] as RequestInit).body as string,
      );
      expect(request.messages[1].content).toContain('Use um tom acolhedor.');
      purposes.add(JSON.parse(request.messages[1].content).finalidade);
    }
    expect(purposes.size).toBe(settingsMessageFields.length);
    expect(await generateSettingsMessage('user-1', 'unavailableMessage', '')).toBe(
      'Mensagem pronta.',
    );
    const request = JSON.parse(
      (vi.mocked(fetch).mock.calls.at(-1)?.[1] as RequestInit).body as string,
    );
    expect(JSON.parse(request.messages[1].content).instrucoesAdicionais).toBe('');
  });

  it('recusa texto vazio ou acima do limite do campo', async () => {
    for (const content of ['   ', 'x'.repeat(1001)]) {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }),
        ),
      );
      await expect(generateSettingsMessage('user-1', 'handoffMessage', '')).rejects.toThrow(
        'Mensagem gerada inválida',
      );
    }
  });

  it('melhora o rodapé com o texto atual e a identidade das instruções adicionais', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              choices: [{ message: { content: 'Sou o Troquinho e estou em treinamento.' } }],
            }),
            { status: 200 },
          ),
      ),
    );
    const text = await improveAutomaticReplyFooter(
      'user-1',
      'Estou em treinamento.',
      'Você é o Troquinho, assistente virtual dos supermercados Sem Troco.',
    );
    expect(text).toBe('Sou o Troquinho e estou em treinamento.');
    const request = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);
    expect(JSON.parse(request.messages[1].content)).toEqual({
      rodapeAtual: 'Estou em treinamento.',
      instrucoesAdicionais: 'Você é o Troquinho, assistente virtual dos supermercados Sem Troco.',
    });
    expect(request.messages[0].content).toContain('Não invente nome');
  });

  it('recusa um rodapé melhorado vazio ou acima de 500 caracteres', async () => {
    for (const content of ['  ', 'x'.repeat(501)]) {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }),
        ),
      );
      await expect(improveAutomaticReplyFooter('user-1', '', '')).rejects.toThrow(
        'Rodapé gerado inválido',
      );
    }
  });
});
