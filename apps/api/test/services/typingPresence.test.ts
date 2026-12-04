import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTypingPresence } from '../../src/services/typingPresence.js';

const flush = () => vi.advanceTimersByTimeAsync(0);

describe('indicador digitando no WhatsApp', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('inicia o digitando e renova durante a espera até parar', async () => {
    const sendTyping = vi.fn(async () => undefined);
    const typing = createTypingPresence(sendTyping, vi.fn());

    typing.start('user-1', 'session', '556799999999@c.us', 1);
    await flush();
    expect(sendTyping).toHaveBeenLastCalledWith('session', '556799999999@c.us', true);

    await vi.advanceTimersByTimeAsync(10000);
    const typingCalls = sendTyping.mock.calls.filter((call) => call[2] === true);
    expect(typingCalls.length).toBeGreaterThanOrEqual(3);

    typing.stop('user-1', '556799999999@c.us', 1);
    await flush();
    expect(sendTyping).toHaveBeenLastCalledWith('session', '556799999999@c.us', false);
  });

  it('não para o digitando de uma versão mais nova ao descartar job antigo', async () => {
    const sendTyping = vi.fn(async () => undefined);
    const typing = createTypingPresence(sendTyping, vi.fn());

    typing.start('user-1', 'session', '556799999999@c.us', 1);
    typing.start('user-1', 'session', '556799999999@c.us', 2);
    typing.stop('user-1', '556799999999@c.us', 1);
    await flush();

    expect(sendTyping.mock.calls.some((call) => call[2] === false)).toBe(false);

    typing.stop('user-1', '556799999999@c.us', 2);
    await flush();
    expect(sendTyping).toHaveBeenLastCalledWith('session', '556799999999@c.us', false);
  });

  it('encerra o digitando sozinho se o processamento travar', async () => {
    const sendTyping = vi.fn(async () => undefined);
    const typing = createTypingPresence(sendTyping, vi.fn());

    typing.start('user-1', 'session', '556799999999@c.us', 1);
    await vi.advanceTimersByTimeAsync(96000);

    expect(sendTyping).toHaveBeenLastCalledWith('session', '556799999999@c.us', false);
  });

  it('para todos os chats ativos ao encerrar', async () => {
    const sendTyping = vi.fn(async () => undefined);
    const typing = createTypingPresence(sendTyping, vi.fn());

    typing.start('user-1', 'session', '556711111111@c.us', 1);
    typing.start('user-1', 'session', '556722222222@c.us', 1);
    typing.stopAll();
    await flush();

    expect(sendTyping).toHaveBeenCalledWith('session', '556711111111@c.us', false);
    expect(sendTyping).toHaveBeenCalledWith('session', '556722222222@c.us', false);
  });
});
