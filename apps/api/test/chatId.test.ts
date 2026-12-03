import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/config.js', () => ({
  config: {
    WAHA_URL: 'http://waha:3000',
    WAHA_API_KEY: 'waha-test-key',
  },
}));

import { canonicalChatId, privateChat } from '../src/waha.js';

describe('normalização de chatId do WAHA', () => {
  it('mantém chats privados por telefone', () => {
    expect(privateChat('556799999999@c.us')).toBe(true);
    expect(canonicalChatId({ chatId: '556799999999@c.us' })).toBe('556799999999@c.us');
    expect(canonicalChatId({ chatId: '556799999999@s.whatsapp.net' })).toBe('556799999999@c.us');
  });

  it('usa _data.Info.Chat quando o payload não traz chatId', () => {
    expect(
      canonicalChatId({
        from: '23700334207001@lid',
        fromMe: false,
        _data: {
          Info: { Chat: '23700334207001@lid', SenderAlt: '556799999999@s.whatsapp.net' },
        },
      }),
    ).toBe('556799999999@c.us');
  });

  it('converte LID recebido para o telefone do remetente', () => {
    expect(privateChat('23700334207001@lid')).toBe(true);
    expect(
      canonicalChatId({
        from: '23700334207001@lid',
        fromMe: false,
        _data: { Info: { SenderAlt: '556799999999@s.whatsapp.net' } },
      }),
    ).toBe('556799999999@c.us');
  });

  it('converte LID enviado para o telefone do destinatário', () => {
    expect(
      canonicalChatId({
        from: '23700334207001@lid',
        fromMe: true,
        _data: { Info: { SenderAlt: '', RecipientAlt: '556788888888@s.whatsapp.net' } },
      }),
    ).toBe('556788888888@c.us');
  });

  it('usa o destino em mensagens enviadas sem LID', () => {
    expect(
      canonicalChatId({
        from: '556711111111@c.us',
        to: '556722222222@c.us',
        fromMe: true,
      }),
    ).toBe('556722222222@c.us');
  });

  it('não trata grupos como chat privado', () => {
    expect(privateChat('120363407974576717@g.us')).toBe(false);
    expect(
      canonicalChatId({
        from: '120363407974576717@g.us',
        _data: { Info: { Chat: '120363407974576717@g.us' } },
      }),
    ).toBe('120363407974576717@g.us');
  });
});
