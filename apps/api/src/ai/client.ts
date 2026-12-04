import { config } from '../config.js';
import { IMAGE_DESCRIPTION_SYSTEM, imageDescriptionUserPrompt } from './prompts.js';
import { decisionResponseFormat, orderResponseFormat } from './schemas.js';

/**
 * Único ponto de acesso ao OpenRouter.
 *
 * Ao adicionar uma chamada, registre a tarefa em AI_TASKS com formato, limite de
 * saída, timeout, temperatura/raciocínio e provedor. O log de uso nunca inclui
 * prompts, mensagens ou respostas.
 */

type Structured = false | 'json' | 'decision' | 'order';

type AiTaskDefaults = {
  structured?: Structured;
  temperature?: number;
  reasoningEffort?: string;
  providerSort?: 'throughput';
  maxCompletionTokens?: number;
  timeoutMs?: number;
};

export const AI_TASKS = {
  decision: { structured: 'decision', maxCompletionTokens: 1024, timeoutMs: 20000 },
  orderExtraction: {
    structured: 'order',
    temperature: 0.1,
    reasoningEffort: 'low',
    providerSort: 'throughput',
    maxCompletionTokens: 800,
    timeoutMs: 15000,
  },
  knowledgeDraft: {
    structured: 'json',
    reasoningEffort: 'low',
    providerSort: 'throughput',
  },
  knowledgeExtraction: {
    structured: 'json',
    reasoningEffort: 'low',
    providerSort: 'throughput',
    maxCompletionTokens: 2400,
    timeoutMs: 45000,
  },
  knowledgeConsolidation: {
    structured: 'json',
    reasoningEffort: 'low',
    providerSort: 'throughput',
    maxCompletionTokens: 6000,
    timeoutMs: 60000,
  },
  knowledgeImprove: {
    reasoningEffort: 'low',
    providerSort: 'throughput',
    maxCompletionTokens: 1800,
    timeoutMs: 20000,
  },
  settingsMessage: {},
  attendantSchedule: { structured: 'json' },
  automaticFooter: {},
} as const satisfies Record<string, AiTaskDefaults>;

export type AiTask = keyof typeof AI_TASKS;

type AiLogger = {
  info: (obj: Record<string, unknown>, message: string) => void;
  warn: (obj: Record<string, unknown>, message: string) => void;
};

let aiLogger: AiLogger | undefined;

/** Liga o log estruturado de uso da IA. Sem logger, as chamadas ficam silenciosas. */
export function setAiLogger(logger?: AiLogger) {
  aiLogger = logger;
}

type OpenRouterUsage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  cost?: number;
  prompt_tokens_details?: { cached_tokens?: number };
};

function logUsage(
  task: string,
  model: string,
  startedAt: number,
  data: { model?: string; usage?: OpenRouterUsage } | undefined,
) {
  aiLogger?.info(
    {
      aiTask: task,
      model,
      servedModel: data?.model,
      durationMs: Date.now() - startedAt,
      promptTokens: data?.usage?.prompt_tokens,
      completionTokens: data?.usage?.completion_tokens,
      totalTokens: data?.usage?.total_tokens,
      cachedTokens: data?.usage?.prompt_tokens_details?.cached_tokens,
      cost: data?.usage?.cost,
    },
    'AI call',
  );
}

function logFailure(
  task: string,
  model: string,
  startedAt: number,
  status: number | undefined,
  reason: string,
) {
  aiLogger?.warn(
    { aiTask: task, model, durationMs: Date.now() - startedAt, status, reason },
    'AI call failed',
  );
}

export async function chatCompletion(input: {
  task: AiTask;
  messages: { role: string; content: string }[];
  temperature?: number;
  reasoningEffort?: string;
  maxCompletionTokens?: number;
  timeoutMs?: number;
  providerSort?: 'throughput';
}) {
  if (!config.OPENROUTER_API_KEY || !config.OPENROUTER_TEXT_MODEL)
    throw new Error('Configure OpenRouter no .env');
  const defaults: AiTaskDefaults = AI_TASKS[input.task];
  const model = config.OPENROUTER_TEXT_MODEL;
  const structured = defaults.structured ?? false;
  const enforceStructured = structured === 'decision' || structured === 'order';
  const reasoningEffort = input.reasoningEffort ?? defaults.reasoningEffort;
  const temperature = input.temperature ?? defaults.temperature;
  const providerSort = input.providerSort ?? defaults.providerSort;
  const maxCompletionTokens = input.maxCompletionTokens ?? defaults.maxCompletionTokens;
  const timeoutMs = input.timeoutMs ?? defaults.timeoutMs ?? (enforceStructured ? 20000 : 60000);
  const request: Record<string, unknown> = {
    model,
    messages: input.messages,
    ...(temperature !== undefined ? { temperature } : {}),
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
  };
  if (structured === 'decision' || structured === 'order') {
    request.response_format =
      structured === 'decision' ? decisionResponseFormat : orderResponseFormat;
    request.plugins = [{ id: 'response-healing' }];
    request.provider = { sort: 'throughput', require_parameters: true };
    request.max_completion_tokens = maxCompletionTokens ?? (structured === 'decision' ? 1024 : 800);
  } else if (structured === 'json') {
    request.response_format = { type: 'json_object' };
    if (providerSort) request.provider = { sort: providerSort };
    if (maxCompletionTokens) request.max_completion_tokens = maxCompletionTokens;
  } else {
    if (providerSort) request.provider = { sort: providerSort };
    if (maxCompletionTokens) request.max_completion_tokens = maxCompletionTokens;
  }
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    logFailure(input.task, model, startedAt, undefined, (error as Error).name);
    if (enforceStructured && (error as Error).name === 'TimeoutError')
      throw Object.assign(new Error('OpenRouter demorou a responder. Tente novamente.'), {
        statusCode: 504,
      });
    throw error;
  }
  if (!response.ok) {
    logFailure(input.task, model, startedAt, response.status, `HTTP ${response.status}`);
    throw new Error(`OpenRouter ${response.status}`);
  }
  const data = (await response.json()) as {
    model?: string;
    usage?: OpenRouterUsage;
    choices?: { finish_reason?: string; message?: { content?: unknown } }[];
  };
  logUsage(input.task, model, startedAt, data);
  const choice = data.choices?.[0];
  const content = choice?.message?.content;
  if (
    enforceStructured &&
    (choice?.finish_reason === 'length' || typeof content !== 'string' || !content.trim())
  ) {
    throw Object.assign(
      new Error(
        choice?.finish_reason === 'length'
          ? 'Resposta estruturada incompleta da IA. Tente novamente.'
          : 'Resposta estruturada vazia da IA. Tente novamente.',
      ),
      { statusCode: 502 },
    );
  }
  return typeof content === 'string' ? content : '';
}

export async function transcribe(_userId: string, bytes: Buffer, mime: string) {
  if (!config.OPENROUTER_API_KEY || !config.OPENROUTER_TRANSCRIPTION_MODEL)
    throw new Error('Modelo de transcrição não configurado no .env');
  const model = config.OPENROUTER_TRANSCRIPTION_MODEL;
  const form = new FormData();
  form.set('model', model);
  const ext = mime.includes('mpeg')
    ? 'mp3'
    : mime.includes('wav')
      ? 'wav'
      : mime.includes('webm')
        ? 'webm'
        : 'ogg';
  form.set('file', new Blob([new Uint8Array(bytes)], { type: mime }), `audio.${ext}`);
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch('https://openrouter.ai/api/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.OPENROUTER_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(90000),
    });
  } catch (error) {
    logFailure('transcription', model, startedAt, undefined, (error as Error).name);
    throw error;
  }
  if (!response.ok) {
    logFailure('transcription', model, startedAt, response.status, `HTTP ${response.status}`);
    throw new Error(`OpenRouter transcrição ${response.status}`);
  }
  const data = (await response.json()) as { text?: string; usage?: OpenRouterUsage };
  logUsage('transcription', model, startedAt, data);
  return String(data.text || '');
}

export async function describeImage(bytes: Buffer, mime: string, caption = '') {
  if (!config.OPENROUTER_API_KEY || !config.OPENROUTER_IMAGE_MODEL)
    throw new Error('Modelo de imagem não configurado no .env');
  const type = mime.split(';')[0].trim().toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type))
    throw new Error('Formato de imagem não suportado');
  if (!bytes.length || bytes.length > 10 * 1024 * 1024)
    throw new Error('Imagem vazia ou maior que 10 MB');
  const model = config.OPENROUTER_IMAGE_MODEL;
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_completion_tokens: 600,
        messages: [
          { role: 'system', content: IMAGE_DESCRIPTION_SYSTEM },
          {
            role: 'user',
            content: [
              { type: 'text', text: imageDescriptionUserPrompt(caption) },
              {
                type: 'image_url',
                image_url: { url: `data:${type};base64,${bytes.toString('base64')}` },
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    logFailure('imageDescription', model, startedAt, undefined, (error as Error).name);
    throw error;
  }
  if (!response.ok) {
    logFailure('imageDescription', model, startedAt, response.status, `HTTP ${response.status}`);
    throw new Error(`OpenRouter imagem ${response.status}`);
  }
  const data = (await response.json()) as {
    model?: string;
    usage?: OpenRouterUsage;
    choices?: { finish_reason?: string; message?: { content?: unknown } }[];
  };
  logUsage('imageDescription', model, startedAt, data);
  const choice = data.choices?.[0];
  const content = choice?.message?.content;
  const description = typeof content === 'string' ? content.trim() : '';
  if (choice?.finish_reason === 'length') throw new Error('Descrição da imagem incompleta');
  if (!description) throw new Error('OpenRouter não descreveu a imagem');
  return description.slice(0, 3000);
}

export async function validateModels(
  key: string,
  textModel: string,
  transcriptionModel: string,
  reasoningEffort = '',
  imageModel = config.OPENROUTER_IMAGE_MODEL,
) {
  const startedAt = Date.now();
  const headers = { Authorization: `Bearer ${key}` };
  const [textResponse, audioResponse, imageResponse] = await Promise.all([
    fetch('https://openrouter.ai/api/v1/models?output_modalities=text', {
      headers,
      signal: AbortSignal.timeout(15000),
    }),
    fetch('https://openrouter.ai/api/v1/models?output_modalities=transcription', {
      headers,
      signal: AbortSignal.timeout(15000),
    }),
    ...(imageModel
      ? [
          fetch('https://openrouter.ai/api/v1/models?input_modalities=image', {
            headers,
            signal: AbortSignal.timeout(15000),
          }),
        ]
      : [Promise.resolve(undefined)]),
  ]);
  if (!textResponse.ok || !audioResponse.ok || (imageResponse && !imageResponse.ok)) {
    logFailure('modelValidation', textModel, startedAt, textResponse.status, 'catalog');
    throw new Error(
      `OpenRouter ${textResponse.status}/${audioResponse.status}/${imageResponse?.status || '-'}`,
    );
  }
  const textModels = ((await textResponse.json()) as any).data as any[];
  const audioModels = ((await audioResponse.json()) as any).data as any[];
  const imageModels = imageResponse ? (((await imageResponse.json()) as any).data as any[]) : [];
  const text = textModels.find(
    (m) =>
      m.id === textModel &&
      m.architecture?.input_modalities?.includes('text') &&
      m.endpoints?.includes('/api/v1/chat/completions'),
  );
  if (textModel && !text) throw new Error('Modelo de texto incompatível');
  const audio = audioModels.find(
    (m) =>
      m.id === transcriptionModel && m.architecture?.output_modalities?.includes('transcription'),
  );
  if (transcriptionModel && !audio) throw new Error('Modelo de transcrição incompatível');
  const image = imageModels.find(
    (m) =>
      m.id === imageModel &&
      m.architecture?.input_modalities?.includes('image') &&
      m.endpoints?.includes('/api/v1/chat/completions'),
  );
  if (imageModel && !image) throw new Error('Modelo de imagem incompatível');
  if (
    reasoningEffort &&
    !text?.supported_parameters?.some((p: string) => p === 'reasoning' || p === 'reasoning_effort')
  )
    throw new Error('Modelo de texto não suporta esforço de raciocínio');
  const result = {
    text: !!text,
    audio: !!audio,
    image: !!image,
    reasoningSupported: !!text?.supported_parameters?.some(
      (p: string) => p === 'reasoning' || p === 'reasoning_effort',
    ),
  };
  aiLogger?.info(
    {
      aiTask: 'modelValidation',
      model: textModel,
      durationMs: Date.now() - startedAt,
      text: result.text,
      audio: result.audio,
      image: result.image,
    },
    'AI call',
  );
  return result;
}
