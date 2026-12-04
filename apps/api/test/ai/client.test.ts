import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: {
    OPENROUTER_API_KEY: 'test-key',
    OPENROUTER_TEXT_MODEL: 'test-model',
  },
}));

import { AI_TASKS, chatCompletion, setAiLogger } from '../../src/ai/client.js';

const response = (content: unknown, extra: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({
      model: 'test-model',
      usage: {
        prompt_tokens: 10,
        completion_tokens: 5,
        total_tokens: 15,
        cost: 0.001,
        prompt_tokens_details: { cached_tokens: 4 },
      },
      choices: [{ finish_reason: 'stop', message: { content } }],
      ...extra,
    }),
    { status: 200 },
  );

const bodyOf = (call: number) =>
  JSON.parse((vi.mocked(fetch).mock.calls[call][1] as RequestInit).body as string);

afterEach(() => {
  setAiLogger(undefined);
  vi.unstubAllGlobals();
});

describe('cliente único da IA', () => {
  it('aplica os defaults da tarefa e mantém o formato estruturado', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response('{"ok":true}')),
    );
    await chatCompletion({
      task: 'orderExtraction',
      messages: [{ role: 'user', content: 'Quero uma ração.' }],
    });
    const body = bodyOf(0);
    expect(body.model).toBe('test-model');
    expect(body.temperature).toBe(0.1);
    expect(body.reasoning_effort).toBe('low');
    expect(body.provider).toEqual({ sort: 'throughput', require_parameters: true });
    expect(body.max_completion_tokens).toBe(800);
    expect(body.response_format.json_schema.name).toBe('atendia_order');
    expect(body.plugins).toContainEqual({ id: 'response-healing' });
    expect(AI_TASKS.decision.maxCompletionTokens).toBe(1024);
    expect(AI_TASKS.decision.timeoutMs).toBe(20000);
  });

  it('usa json_object e roteamento rápido nas tarefas de conhecimento', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response('{"ok":true}')),
    );
    await chatCompletion({
      task: 'knowledgeDraft',
      temperature: 0.2,
      messages: [{ role: 'user', content: 'Conteúdo' }],
    });
    const body = bodyOf(0);
    expect(body.reasoning_effort).toBe('low');
    expect(body.provider).toEqual({ sort: 'throughput' });
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('registra tokens e custo sem registrar o conteúdo da mensagem', async () => {
    const logger = { info: vi.fn(), warn: vi.fn() };
    setAiLogger(logger);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response('resposta secreta do cliente')),
    );
    await chatCompletion({
      task: 'decision',
      messages: [{ role: 'user', content: 'conteúdo secreto do cliente' }],
    });
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        aiTask: 'decision',
        promptTokens: 10,
        completionTokens: 5,
        cachedTokens: 4,
        cost: 0.001,
      }),
      'AI call',
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('conteúdo secreto');
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('resposta secreta');
  });

  it('registra a falha sem conteúdo e preserva a mensagem de erro', async () => {
    const logger = { info: vi.fn(), warn: vi.fn() };
    setAiLogger(logger);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('conteúdo secreto do provedor', { status: 429 })),
    );
    await expect(
      chatCompletion({
        task: 'decision',
        messages: [{ role: 'user', content: 'conteúdo secreto do cliente' }],
      }),
    ).rejects.toThrow('OpenRouter 429');
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ aiTask: 'decision', status: 429 }),
      'AI call failed',
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('conteúdo secreto');
  });
});
