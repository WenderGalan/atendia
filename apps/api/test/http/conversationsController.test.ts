import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/db/models.js', () => ({
  Conversation: { findOne: vi.fn(), updateOne: vi.fn() },
  CustomerAddress: { findOne: vi.fn() },
  Order: { findOne: vi.fn() },
  userSession: vi.fn(),
  userSettings: vi.fn(),
}));
vi.mock('../../src/integrations/waha.js', () => ({
  privateChat: (value: string) => /@c\.us$|@lid$/.test(value),
  waha: { messages: vi.fn(), media: vi.fn() },
}));
vi.mock('../../src/ai.js', () => ({
  suggest: vi.fn(),
  describeImage: vi.fn(),
  transcribe: vi.fn(),
}));
vi.mock('../../src/services/engine.js', () => ({
  close: vi.fn(),
  emit: vi.fn(),
  enqueue: vi.fn(),
  send: vi.fn(),
  takeover: vi.fn(),
}));
vi.mock('../../src/services/conversations.js', () => ({ missingStateChats: vi.fn() }));
vi.mock('../../src/services/waitingAlerts.js', () => ({ clearAttendantWait: vi.fn() }));

import { suggest, describeImage, transcribe } from '../../src/ai.js';
import {
  Conversation,
  CustomerAddress,
  Order,
  userSession,
  userSettings,
} from '../../src/db/models.js';
import { waha } from '../../src/integrations/waha.js';
import {
  messageContent,
  suggestReply,
} from '../../src/http/controllers/conversations.controller.js';

const chatId = '5511999999999@c.us';
const image = {
  id: 'm-img',
  body: '',
  fromMe: false,
  type: 'image',
  media: { url: 'http://waha:3000/api/files/default/photo.jpg', mimetype: 'image/jpeg' },
};
const audio = {
  id: 'm-audio',
  body: '',
  fromMe: false,
  type: 'audio',
  media: { url: 'http://waha:3000/api/files/default/audio.ogg', mimetype: 'audio/ogg' },
};

beforeEach(() => {
  vi.clearAllMocks();
  const conversation = {
    select: vi.fn(() => ({
      lean: vi.fn(async () => ({ imageDescriptions: [], audioTranscriptions: [] })),
    })),
  };
  vi.mocked(Conversation.findOne).mockReturnValue(conversation as any);
  (vi.mocked(Conversation.updateOne) as any).mockResolvedValue({});
  vi.mocked(CustomerAddress.findOne).mockReturnValue({
    lean: vi.fn(async () => null),
  } as any);
  vi.mocked(Order.findOne).mockReturnValue({
    sort: vi.fn(() => ({ lean: vi.fn(async () => null) })),
  } as any);
  vi.mocked(userSession).mockResolvedValue({ wahaSessionName: 'session-1' } as any);
  vi.mocked(userSettings).mockResolvedValue({ ordersEnabled: false } as any);
  vi.mocked(waha.media).mockResolvedValue({
    bytes: Buffer.from('media'),
    type: 'image/jpeg',
  });
});

describe('ações da conversa com imagem e áudio', () => {
  it('descreve a imagem e devolve o texto para o rascunho de tópico', async () => {
    vi.mocked(waha.messages).mockResolvedValue([image] as any);
    vi.mocked(describeImage).mockResolvedValue('Arroz 5 kg, R$ 19,90.');

    const result = await messageContent({
      userId: 'user-1',
      params: { id: chatId },
      body: { messageId: image.id },
    } as any);

    expect(result).toEqual({
      kind: 'image',
      text: 'Arroz 5 kg, R$ 19,90.',
    });
    expect(describeImage).toHaveBeenCalledWith(Buffer.from('media'), 'image/jpeg', image.body);
  });

  it('transcreve o áudio antes de sugerir a resposta', async () => {
    vi.mocked(waha.messages).mockResolvedValue([audio] as any);
    vi.mocked(waha.media).mockResolvedValue({
      bytes: Buffer.from('audio'),
      type: 'audio/ogg',
    });
    vi.mocked(transcribe).mockResolvedValue('Vocês entregam hoje?');
    vi.mocked(suggest).mockResolvedValue('Sim, entregamos hoje.');

    const result = await suggestReply({
      userId: 'user-1',
      params: { id: chatId },
      body: { messageId: audio.id },
    } as any);

    expect(result).toEqual({ text: 'Sim, entregamos hoje.' });
    expect(transcribe).toHaveBeenCalledWith('user-1', Buffer.from('audio'), 'audio/ogg');
    expect(suggest).toHaveBeenCalledWith(
      'user-1',
      '[Áudio transcrito] Vocês entregam hoje?',
      [
        {
          ...audio,
          body: '[Áudio transcrito] Vocês entregam hoje?',
        },
      ],
      undefined,
    );
  });
});
