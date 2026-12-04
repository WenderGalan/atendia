import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/config.js', () => ({
  config: {
    WAHA_URL: 'http://waha:3000',
    WAHA_API_KEY: 'waha-test-key',
  },
}));

import {
  canonicalChatId,
  contactNameFromMessage,
  messageLocation,
  privateChat,
} from '../../src/integrations/waha.js';

describe('normalização de chatId do WAHA', () => {
  it('extrai o nome do contato do payload do WhatsApp', () => {
    expect(contactNameFromMessage({ _data: { notifyName: '  Rafael   Souza ' } })).toBe(
      'Rafael Souza',
    );
    expect(contactNameFromMessage({ _data: { Info: { PushName: 'Camila' } } })).toBe('Camila');
    expect(contactNameFromMessage({})).toBe('');
    expect(contactNameFromMessage({ _data: { notifyName: { name: 'Rafael' } } })).toBe('Rafael');
    expect(contactNameFromMessage({ _data: { notifyName: {} } })).toBe('');
  });

  it('extrai latitude e longitude de uma localização compartilhada', () => {
    expect(
      messageLocation({
        location: {
          latitude: '-20.4697',
          longitude: '-54.6201',
          live: false,
          name: 'Casa',
          address: 'Rua das Acácias, 120',
        },
      }),
    ).toEqual({
      latitude: -20.4697,
      longitude: -54.6201,
      live: false,
      name: 'Casa',
      address: 'Rua das Acácias, 120',
      url: '',
    });
    expect(
      messageLocation({
        _data: { lat: -20.4697, lng: -54.6201 },
      }),
    ).toMatchObject({ latitude: -20.4697, longitude: -54.6201 });
    expect(messageLocation({ location: { latitude: 'abc', longitude: '-54.6' } })).toBeNull();
    expect(messageLocation({ location: { latitude: '91', longitude: '-54.6' } })).toBeNull();
    expect(messageLocation({})).toBeNull();
  });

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
