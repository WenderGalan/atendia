import { describeImage, transcribe } from '../ai.js';
import { Conversation } from '../db/models.js';
import { waha, type WahaMessage } from '../integrations/waha.js';

export type MessageContentKind = 'text' | 'image' | 'audio' | 'other';

export type MessageMediaCache = {
  images: Map<string, string>;
  audio: Map<string, string>;
};

function mediaMime(message: Pick<WahaMessage, 'media'>) {
  return String(message.media?.mimetype || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

export function messageContentKind(
  message: Pick<WahaMessage, 'body' | 'type' | 'media'>,
): MessageContentKind {
  const type = String(message.type || '').toLowerCase();
  const mime = mediaMime(message);
  if (type === 'image' || mime.startsWith('image/')) return 'image';
  if (type === 'audio' || type === 'ptt' || mime.startsWith('audio/')) return 'audio';
  return String(message.body || '').trim() ? 'text' : 'other';
}

export async function loadConversationMediaCache(
  userId: string,
  chatId: string,
): Promise<MessageMediaCache> {
  const conversation = await Conversation.findOne({ userId, chatId })
    .select('imageDescriptions audioTranscriptions')
    .lean();
  const cache: MessageMediaCache = { images: new Map(), audio: new Map() };
  for (const item of (conversation as any)?.imageDescriptions || []) {
    if (item?.messageId && item?.description)
      cache.images.set(String(item.messageId), String(item.description));
  }
  for (const item of (conversation as any)?.audioTranscriptions || []) {
    if (item?.messageId && item?.text) cache.audio.set(String(item.messageId), String(item.text));
  }
  return cache;
}

async function rememberMedia(
  userId: string,
  chatId: string,
  kind: 'image' | 'audio',
  messageId: string,
  text: string,
) {
  if (!messageId || !text) return;
  if (kind === 'image') {
    await Conversation.updateOne(
      { userId, chatId },
      {
        $push: {
          imageDescriptions: { $each: [{ messageId, description: text }], $slice: -10 },
        },
      },
    );
    return;
  }
  await Conversation.updateOne(
    { userId, chatId },
    {
      $push: {
        audioTranscriptions: { $each: [{ messageId, text }], $slice: -10 },
      },
    },
  );
}

function mediaError(kind: 'image' | 'audio', error: unknown) {
  const message = String((error as Error)?.message || '');
  if (kind === 'image') {
    if (message.includes('Modelo de imagem não configurado'))
      return Object.assign(
        new Error(
          'A leitura de imagens está indisponível. Configure o modelo de imagem no servidor.',
        ),
        { statusCode: 400 },
      );
    if (message.includes('Formato de imagem não suportado'))
      return Object.assign(new Error('Formato de imagem não suportado.'), { statusCode: 400 });
    if (message.includes('Imagem vazia ou maior que 10 MB'))
      return Object.assign(new Error('A imagem precisa ter até 10 MB.'), { statusCode: 400 });
    if (message.includes('Descrição da imagem incompleta'))
      return Object.assign(
        new Error('A imagem não pôde ser descrita por completo. Tente novamente.'),
        { statusCode: 422 },
      );
  } else if (message.includes('Modelo de transcrição não configurado')) {
    return Object.assign(
      new Error(
        'A transcrição de áudio está indisponível. Configure o modelo de transcrição no servidor.',
      ),
      { statusCode: 400 },
    );
  }
  if (message.includes('Mídia excede o tamanho permitido'))
    return Object.assign(new Error('A mídia enviada é maior que o limite suportado.'), {
      statusCode: 413,
    });
  return error;
}

async function extractMediaText(userId: string, message: WahaMessage, kind: 'image' | 'audio') {
  if (!message.media?.url) {
    throw Object.assign(
      new Error('Não foi possível acessar a mídia enviada pelo cliente. Tente novamente.'),
      { statusCode: 409 },
    );
  }
  try {
    if (kind === 'image') {
      const media = await waha.media(message.media.url, 10 * 1024 * 1024);
      return await describeImage(
        media.bytes,
        String(message.media.mimetype || media.type || ''),
        message.body || '',
      );
    }
    const media = await waha.media(message.media.url);
    const text = (
      await transcribe(userId, media.bytes, String(message.media.mimetype || media.type || ''))
    ).trim();
    if (!text) {
      throw Object.assign(new Error('Não foi possível transcrever o áudio. Tente novamente.'), {
        statusCode: 422,
      });
    }
    return text;
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode) throw error;
    throw mediaError(kind, error);
  }
}

/**
 * Descreve imagens e transcreve áudios quando necessário, reaproveitando o cache da conversa.
 * `text` é o conteúdo sem marcação para revisão no painel; `promptText` mantém as marcações
 * de conteúdo não verificado usadas pela IA.
 */
export async function resolveMessageContent(
  userId: string,
  chatId: string,
  message: WahaMessage,
  options: { cache?: MessageMediaCache; cachedOnly?: boolean } = {},
) {
  const kind = messageContentKind(message);
  const body = String(message.body || '').trim();
  if (kind !== 'image' && kind !== 'audio') {
    return { kind, body, mediaText: '', text: body, promptText: body };
  }

  const cache = options.cache || (await loadConversationMediaCache(userId, chatId));
  const bucket = kind === 'image' ? cache.images : cache.audio;
  const messageId = message.id ? String(message.id) : '';
  let mediaText = messageId ? bucket.get(messageId) || '' : '';
  if (!mediaText && !options.cachedOnly) {
    mediaText = await extractMediaText(userId, message, kind);
    if (messageId) {
      bucket.set(messageId, mediaText);
      await rememberMedia(userId, chatId, kind, messageId, mediaText);
    }
  }
  const text = [body, mediaText].filter(Boolean).join('\n');
  const marker =
    kind === 'image'
      ? `[Descrição da imagem enviada pelo cliente, não verificada: ${mediaText}]`
      : `[Áudio transcrito] ${mediaText}`;
  const promptText = mediaText ? [body, marker].filter(Boolean).join('\n') : body;
  return { kind, body, mediaText, text, promptText };
}
