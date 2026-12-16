import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/db/models.js', () => ({
  Conversation: { findOne: vi.fn(), updateOne: vi.fn() },
}));
vi.mock('../../src/ai.js', () => ({
  describeImage: vi.fn(),
  transcribe: vi.fn(),
}));
vi.mock('../../src/integrations/waha.js', () => ({
  waha: { media: vi.fn() },
}));

import { describeImage, transcribe } from '../../src/ai.js';
import { Conversation } from '../../src/db/models.js';
import { waha } from '../../src/integrations/waha.js';
import { messageContentKind, resolveMessageContent } from '../../src/services/messageContent.js';

const cache = (value: { imageDescriptions?: unknown[]; audioTranscriptions?: unknown[] } = {}) => ({
  select: vi.fn(() => ({ lean: vi.fn(async () => value) })),
});

const image = {
  id: 'm-img',
  body: 'Esse preço está certo?',
  type: 'image',
  media: { url: 'http://waha:3000/api/files/default/photo.jpg', mimetype: 'image/jpeg' },
};

const audio = {
  id: 'm-audio',
  body: '',
  type: 'ptt',
  media: { url: 'http://waha:3000/api/files/default/audio.ogg', mimetype: 'audio/ogg' },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(Conversation.findOne).mockReturnValue(cache() as any);
  (vi.mocked(Conversation.updateOne) as any).mockResolvedValue({});
  vi.mocked(waha.media).mockResolvedValue({
    bytes: Buffer.from('media'),
    type: 'image/jpeg',
  });
});

describe('conteúdo de imagens e áudios das mensagens', () => {
  it('identifica imagem, áudio e texto recebidos do cliente', () => {
    expect(messageContentKind(image)).toBe('image');
    expect(messageContentKind(audio)).toBe('audio');
    expect(messageContentKind({ body: 'Oi', type: 'chat' })).toBe('text');
    expect(
      messageContentKind({ body: '', type: 'document', media: { mimetype: 'audio/mpeg' } }),
    ).toBe('audio');
  });

  it('descreve a imagem, devolve texto para revisão e guarda a descrição no cache', async () => {
    vi.mocked(describeImage).mockResolvedValue('Arroz 5 kg, R$ 19,90.');

    const content = await resolveMessageContent('user-1', 'chat-1', image);

    expect(content).toEqual({
      kind: 'image',
      body: 'Esse preço está certo?',
      mediaText: 'Arroz 5 kg, R$ 19,90.',
      text: 'Esse preço está certo?\nArroz 5 kg, R$ 19,90.',
      promptText:
        'Esse preço está certo?\n[Descrição da imagem enviada pelo cliente, não verificada: Arroz 5 kg, R$ 19,90.]',
    });
    expect(describeImage).toHaveBeenCalledWith(
      Buffer.from('media'),
      'image/jpeg',
      'Esse preço está certo?',
    );
    expect(Conversation.updateOne).toHaveBeenCalledWith(
      { userId: 'user-1', chatId: 'chat-1' },
      {
        $push: {
          imageDescriptions: {
            $each: [{ messageId: 'm-img', description: 'Arroz 5 kg, R$ 19,90.' }],
            $slice: -10,
          },
        },
      },
    );
  });

  it('reaproveita descrição em cache sem chamar a IA', async () => {
    vi.mocked(Conversation.findOne).mockReturnValue(
      cache({
        imageDescriptions: [{ messageId: 'm-img', description: 'Descrição em cache.' }],
      }) as any,
    );

    const content = await resolveMessageContent('user-1', 'chat-1', image);

    expect(content.mediaText).toBe('Descrição em cache.');
    expect(describeImage).not.toHaveBeenCalled();
    expect(waha.media).not.toHaveBeenCalled();
    expect(Conversation.updateOne).not.toHaveBeenCalled();
  });

  it('usa só o cache para o histórico e não inicia IA para mídias antigas', async () => {
    const content = await resolveMessageContent('user-1', 'chat-1', image, {
      cache: { images: new Map(), audio: new Map() },
      cachedOnly: true,
    });

    expect(content.mediaText).toBe('');
    expect(content.promptText).toBe('Esse preço está certo?');
    expect(describeImage).not.toHaveBeenCalled();
    expect(Conversation.updateOne).not.toHaveBeenCalled();
  });

  it('transcreve o áudio, guarda a transcrição no cache e marca o texto', async () => {
    vi.mocked(waha.media).mockResolvedValue({
      bytes: Buffer.from('audio'),
      type: 'audio/ogg',
    });
    vi.mocked(transcribe).mockResolvedValue('Oi, posso pagar no crédito?');

    const content = await resolveMessageContent('user-1', 'chat-1', audio);

    expect(content).toMatchObject({
      kind: 'audio',
      mediaText: 'Oi, posso pagar no crédito?',
      text: 'Oi, posso pagar no crédito?',
      promptText: '[Áudio transcrito] Oi, posso pagar no crédito?',
    });
    expect(transcribe).toHaveBeenCalledWith('user-1', Buffer.from('audio'), 'audio/ogg');
    expect(Conversation.updateOne).toHaveBeenCalledWith(
      { userId: 'user-1', chatId: 'chat-1' },
      {
        $push: {
          audioTranscriptions: {
            $each: [{ messageId: 'm-audio', text: 'Oi, posso pagar no crédito?' }],
            $slice: -10,
          },
        },
      },
    );
  });

  it('traduz a falta de modelo de imagem para uma mensagem amigável', async () => {
    vi.mocked(describeImage).mockRejectedValue(
      new Error('Modelo de imagem não configurado no .env'),
    );

    await expect(resolveMessageContent('user-1', 'chat-1', image)).rejects.toMatchObject({
      message: 'A leitura de imagens está indisponível. Configure o modelo de imagem no servidor.',
      statusCode: 400,
    });
  });

  it('não chama IA nem consulta o cache para texto comum', async () => {
    const content = await resolveMessageContent('user-1', 'chat-1', {
      id: 'm-text',
      body: 'Oi, tudo bem?',
      type: 'chat',
    });

    expect(content.kind).toBe('text');
    expect(content.text).toBe('Oi, tudo bem?');
    expect(Conversation.findOne).not.toHaveBeenCalled();
    expect(describeImage).not.toHaveBeenCalled();
    expect(transcribe).not.toHaveBeenCalled();
  });
});
