import { z } from 'zod';
import type { WahaMessage } from '../integrations/waha.js';

export type EvidenceMessage = {
  ref: string;
  id?: string;
  role: 'cliente' | 'conta';
  text: string;
  timestamp: number;
};
export type EvidenceConversation = {
  ref: string;
  chatId: string;
  name: string;
  lastMessageAt: number;
  messages: EvidenceMessage[];
};
export type Evidence = {
  chatId: string;
  name: string;
  question: string;
  answer: string;
  questionMessageId?: string;
  answerMessageId?: string;
};
export type TopicSuggestion = {
  title: string;
  category: string;
  alternativeQuestions: string[];
  keywords: string[];
  answer: string;
  occurrences: number;
  source: Evidence;
  evidence: Evidence[];
};
export type TopicCandidate = TopicSuggestion & { id: string };

export type PrepareEvidenceOptions = {
  /** Início do período em milissegundos. */
  from?: number;
  /** Fim do período em milissegundos. */
  to?: number;
  maxMessages?: number;
  maxChars?: number;
  maxTextChars?: number;
};

const MAX_MESSAGES = 40;
const MAX_CHARS = 8000;
const MAX_TEXT = 500;
const MAX_SUGGESTIONS = 30;
const MAX_EVIDENCE = 3;

const accentless = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const cleanText = (value: string) => accentless(value).replace(/\s+/g, ' ').trim();

const stripPunctuation = (value: string) =>
  cleanText(value)
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const GENERIC =
  /^(oi+|ola|bom dia|boa tarde|boa noite|tudo bem|tudo bom|obrigado|obrigada|valeu|ok|certo|beleza|blz|sim|nao|pode ser|de nada|ate mais|agradeco|perfeito|entendi|show)$/;
const GENERIC_WORDS = new Set([
  'oi',
  'ola',
  'bom',
  'boa',
  'dia',
  'tarde',
  'noite',
  'tudo',
  'bem',
  'obrigado',
  'obrigada',
  'valeu',
  'ok',
  'certo',
  'beleza',
  'blz',
  'sim',
  'nao',
  'pode',
  'ser',
  'de',
  'nada',
  'ate',
  'mais',
  'agradeco',
  'perfeito',
  'entendi',
  'show',
  'ta',
  'tambem',
]);
const GENERIC_TITLES = new Set([
  'duvida',
  'informacao',
  'pergunta',
  'topico',
  'faq',
  'atendimento',
]);
const STOPWORDS = new Set([
  'a',
  'as',
  'o',
  'os',
  'de',
  'da',
  'das',
  'do',
  'dos',
  'e',
  'em',
  'no',
  'na',
  'nos',
  'nas',
  'para',
  'pra',
  'por',
  'com',
  'sem',
  'que',
  'um',
  'uma',
  'meu',
  'minha',
  'se',
  'eu',
  'voce',
  'voces',
  'tem',
  'ter',
]);
const QUESTION_LIKE =
  /(?:\?|\b(qual|quais|quando|quanto|quantos|quantas|como|onde|posso|pode|consigo|consegue|tem|teria|seria|aceita|faz|fazem|entrega|entregam|preco|valor|horario|prazo|endereco|bairro|cep|pagamento|paga|parcela|estoque|disponivel)\b)/;

const messageTimeMs = (timestamp?: number) => {
  const value = Number(timestamp) || 0;
  return value > 1e12 ? value : value * 1000;
};

const textKey = (value: string) => stripPunctuation(value);

export function isGenericText(value: string) {
  const clean = stripPunctuation(value);
  if (!clean) return true;
  if (GENERIC.test(clean)) return true;
  if (clean.split(' ').every((token) => GENERIC_WORDS.has(token))) return true;
  return clean.replace(/\s+/g, '').length < 3;
}

export function isUsefulQuestion(value: string) {
  const clean = cleanText(value);
  if (!clean || isGenericText(value)) return false;
  if (clean.replace(/[^a-z0-9]/g, '').length < 8) return false;
  if (/\d{7,}/.test(clean)) return false;
  return true;
}

export function isUsefulAnswer(value: string) {
  const clean = cleanText(value);
  if (!clean || isGenericText(value)) return false;
  return clean.length >= 15;
}

export function isUsefulTitle(value: string) {
  const clean = cleanText(value);
  if (!clean || isGenericText(value)) return false;
  if (clean.length < 6 || clean.length > 120) return false;
  if (GENERIC_TITLES.has(clean)) return false;
  if (/\d{7,}/.test(clean)) return false;
  return true;
}

export function topicKey(value: string) {
  return stripPunctuation(value);
}

function tokenSet(value: string) {
  return new Set(
    cleanText(value)
      .split(/[^a-z0-9]+/)
      .filter((token) => (token.length > 2 || /\d/.test(token)) && !STOPWORDS.has(token)),
  );
}

export function titleSimilarity(a: string, b: string) {
  const left = tokenSet(a);
  const right = tokenSet(b);
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection++;
  return intersection / (left.size + right.size - intersection);
}

function isDuplicateTitle(title: string, known: Iterable<string>, threshold = 0.8) {
  const key = topicKey(title);
  if (!key) return true;
  for (const other of known) {
    if (topicKey(other) === key) return true;
    if (titleSimilarity(title, other) >= threshold) return true;
  }
  return false;
}

function uniqueStrings(values: string[], limit: number) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const clean = value.trim();
    const key = topicKey(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= limit) break;
  }
  return result;
}

export function resolveCategory(value: string, categories: string[]) {
  if (!categories.length) return value.trim().slice(0, 80);
  const key = topicKey(value);
  if (!key) return '';
  return categories.find((category) => topicKey(category) === key) || '';
}

const messageIsText = (message: WahaMessage) =>
  typeof message.body === 'string' &&
  message.body.trim().length > 0 &&
  !message.hasMedia &&
  (!message.type || message.type === 'chat' || message.type === 'text');

/**
 * Seleciona as mensagens mais úteis da conversa no período: janelas em torno de
 * perguntas do cliente, respostas seguintes da conta e o contexto final.
 * Refs seguem o padrão C1-M1, C1-M2...
 */
export function prepareEvidence(
  chatId: string,
  name: string,
  ref: string,
  messages: WahaMessage[],
  options: PrepareEvidenceOptions = {},
): EvidenceConversation | null {
  const from = options.from;
  const to = options.to;
  const maxMessages = options.maxMessages ?? MAX_MESSAGES;
  const maxChars = options.maxChars ?? MAX_CHARS;
  const maxText = options.maxTextChars ?? MAX_TEXT;
  const clean = messages
    .filter(messageIsText)
    .filter((message) => {
      const time = messageTimeMs(message.timestamp);
      if (from !== undefined && time < from) return false;
      if (to !== undefined && time > to) return false;
      return true;
    })
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  if (!clean.length) return null;

  const selected = new Set<number>();
  clean.forEach((message, index) => {
    if (message.fromMe || !QUESTION_LIKE.test(cleanText(message.body!))) return;
    for (let offset = -1; offset <= 2; offset++) {
      const target = index + offset;
      if (target >= 0 && target < clean.length) selected.add(target);
    }
  });
  for (let index = Math.max(0, clean.length - 6); index < clean.length; index++)
    selected.add(index);
  if (!selected.size) return null;

  let indexes = [...selected].sort((a, b) => a - b);
  if (indexes.length > maxMessages) indexes = indexes.slice(-maxMessages);

  const kept = new Set<number>();
  let chars = 0;
  for (let index = indexes.length - 1; index >= 0; index--) {
    const current = indexes[index];
    const size = (clean[current].body?.trim().length || 0) + 40;
    if (kept.size && chars + size > maxChars) continue;
    kept.add(current);
    chars += size;
  }
  indexes = indexes.filter((index) => kept.has(index));
  if (!indexes.length) return null;

  const prepared = indexes.map((index, position) => {
    const message = clean[index];
    return {
      ref: `${ref}-M${position + 1}`,
      id: message.id,
      role: message.fromMe ? ('conta' as const) : ('cliente' as const),
      text: message.body!.trim().slice(0, maxText),
      timestamp: message.timestamp || 0,
    };
  });
  if (!prepared.some((message) => message.role === 'cliente')) return null;
  if (!prepared.some((message) => message.role === 'conta')) return null;
  const hasPair = prepared.some(
    (message, index) =>
      message.role === 'cliente' &&
      prepared.slice(index + 1).some((answer) => answer.role === 'conta'),
  );
  if (!hasPair) return null;

  return {
    ref,
    chatId,
    name,
    lastMessageAt: prepared[prepared.length - 1].timestamp,
    messages: prepared,
  };
}

const suggestionFields = {
  title: z.string().trim().max(120).default(''),
  category: z.string().trim().max(80).default(''),
  alternativeQuestions: z.array(z.string().trim().max(300)).max(20).default([]),
  keywords: z.array(z.string().trim().max(80)).max(30).default([]),
  answer: z.string().trim().max(6000).default(''),
};

const extractionSchema = z.object({
  suggestions: z
    .array(
      z.object({
        ...suggestionFields,
        questionRef: z.string().default(''),
        answerRef: z.string().default(''),
      }),
    )
    .max(12),
});

const consolidationSchema = z.object({
  topics: z
    .array(
      z.object({
        ...suggestionFields,
        sources: z.array(z.string().trim().min(1)).max(20).default([]),
      }),
    )
    .max(30),
});

export function parseJsonObject(raw: string): unknown {
  const text = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1));
    throw new Error('JSON inválido');
  }
}

function evidenceKey(evidence: Evidence) {
  return `${evidence.chatId}|${evidence.questionMessageId || topicKey(evidence.question)}`;
}

function distinctChats(evidence: Evidence[]) {
  return new Set(evidence.map((item) => item.chatId)).size;
}

function mergeEvidence(current: Evidence[], extra: Evidence[]) {
  const seen = new Set(current.map(evidenceKey));
  const merged = [...current];
  for (const item of extra) {
    const key = evidenceKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

function cloneSuggestion(suggestion: TopicSuggestion): TopicSuggestion {
  return {
    ...suggestion,
    alternativeQuestions: [...suggestion.alternativeQuestions],
    keywords: [...suggestion.keywords],
    evidence: suggestion.evidence.map((item) => ({ ...item })),
    source: { ...suggestion.source },
  };
}

function sameTopic(left: TopicSuggestion, right: TopicSuggestion) {
  if (topicKey(left.title) === topicKey(right.title)) return true;
  if (titleSimilarity(left.title, right.title) >= 0.62) return true;
  const leftQuestion = left.alternativeQuestions[0] || left.source.question;
  const rightQuestion = right.alternativeQuestions[0] || right.source.question;
  if (
    titleSimilarity(left.title, right.title) >= 0.4 &&
    titleSimilarity(leftQuestion, rightQuestion) >= 0.7
  )
    return true;
  return false;
}

function mergeInto(target: TopicSuggestion, extra: TopicSuggestion) {
  target.alternativeQuestions = uniqueStrings(
    [...target.alternativeQuestions, ...extra.alternativeQuestions, extra.source.question],
    8,
  );
  target.keywords = uniqueStrings([...target.keywords, ...extra.keywords], 12);
  target.evidence = mergeEvidence(target.evidence, extra.evidence);
  target.occurrences = distinctChats(target.evidence);
  if (!target.category && extra.category) target.category = extra.category;
  if (extra.answer.trim().length > target.answer.trim().length) target.answer = extra.answer;
  if (!target.source && extra.source) target.source = { ...extra.source };
  target.source = target.evidence[0] || target.source;
}

/** Agrupa candidatos repetidos ou muito parecidos antes da consolidação. */
export function mergeCandidates(candidates: TopicSuggestion[]): TopicSuggestion[] {
  const merged: TopicSuggestion[] = [];
  for (const candidate of candidates) {
    const existing = merged.find((item) => sameTopic(item, candidate));
    if (!existing) merged.push(cloneSuggestion(candidate));
    else mergeInto(existing, candidate);
  }
  return merged;
}

/** Filtro determinístico final: qualidade, títulos existentes, ranking e limite. */
export function finalizeSuggestions(
  suggestions: TopicSuggestion[],
  existingTitles: string[] = [],
  max = MAX_SUGGESTIONS,
): TopicSuggestion[] {
  const known = existingTitles.map((title) => title);
  const merged = mergeCandidates(suggestions).filter((suggestion) => {
    if (!isUsefulTitle(suggestion.title)) return false;
    if (!isUsefulAnswer(suggestion.answer)) return false;
    if (!isUsefulQuestion(suggestion.source?.question || '')) return false;
    if (isDuplicateTitle(suggestion.title, known)) return false;
    return true;
  });
  const seen: string[] = [];
  const result: TopicSuggestion[] = [];
  for (const suggestion of merged.sort(
    (a, b) => b.occurrences - a.occurrences || a.title.localeCompare(b.title, 'pt-BR'),
  )) {
    if (isDuplicateTitle(suggestion.title, seen)) continue;
    seen.push(suggestion.title);
    const evidence = suggestion.evidence.slice(0, MAX_EVIDENCE);
    result.push({
      ...suggestion,
      occurrences: Math.max(suggestion.occurrences, distinctChats(suggestion.evidence)),
      evidence,
      source: evidence[0] || suggestion.source,
      alternativeQuestions: suggestion.alternativeQuestions.slice(0, 8),
      keywords: suggestion.keywords.slice(0, 12),
    });
    if (result.length >= max) break;
  }
  return result;
}

export function parseExtraction(
  raw: string,
  conversations: EvidenceConversation[],
  categories: string[] = [],
  existingTitles: string[] = [],
): TopicSuggestion[] {
  const parsed = extractionSchema.parse(parseJsonObject(raw));
  const result: TopicSuggestion[] = [];
  const known = new Set(existingTitles.map(topicKey));
  for (const item of parsed.suggestions) {
    const source = conversations.find(
      (conversation) =>
        conversation.messages.some((message) => message.ref === item.questionRef) &&
        conversation.messages.some((message) => message.ref === item.answerRef),
    );
    if (!source) continue;
    const question = source.messages.find((message) => message.ref === item.questionRef)!;
    const answer = source.messages.find((message) => message.ref === item.answerRef)!;
    if (
      question.role !== 'cliente' ||
      answer.role !== 'conta' ||
      source.messages.indexOf(answer) <= source.messages.indexOf(question)
    )
      continue;
    if (!isUsefulQuestion(question.text) || !isUsefulAnswer(answer.text)) continue;
    if (!isUsefulTitle(item.title)) continue;
    const key = topicKey(item.title);
    if (!key || known.has(key)) continue;
    known.add(key);
    const evidence: Evidence = {
      chatId: source.chatId,
      name: source.name,
      question: question.text,
      answer: answer.text,
      questionMessageId: question.id,
      answerMessageId: answer.id,
    };
    result.push({
      title: item.title,
      category: resolveCategory(item.category, categories),
      alternativeQuestions: uniqueStrings(item.alternativeQuestions, 8),
      keywords: uniqueStrings(item.keywords, 12),
      answer: item.answer,
      occurrences: 1,
      source: evidence,
      evidence: [evidence],
    });
  }
  return result;
}

/**
 * Consolida a saída da IA usando os IDs dos candidatos enviados no prompt.
 * Referências desconhecidas são descartadas; se o título coincidir com um
 * candidato existente, usamos esse candidato como fonte.
 */
export function parseConsolidation(
  raw: string,
  candidates: TopicCandidate[],
  categories: string[] = [],
  existingTitles: string[] = [],
): TopicSuggestion[] {
  const parsed = consolidationSchema.parse(parseJsonObject(raw));
  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const result: TopicSuggestion[] = [];
  const known = new Set(existingTitles.map(topicKey));
  const seen: string[] = [];
  for (const item of parsed.topics) {
    const matched = item.sources.map((id) => byId.get(id)).filter(Boolean) as TopicCandidate[];
    if (!matched.length) {
      const fallback = candidates.find(
        (candidate) =>
          topicKey(candidate.title) === topicKey(item.title) ||
          titleSimilarity(candidate.title, item.title) >= 0.8,
      );
      if (fallback) matched.push(fallback);
    }
    if (!matched.length) continue;
    if (!isUsefulTitle(item.title) || !isUsefulAnswer(item.answer)) continue;
    const key = topicKey(item.title);
    if (!key || known.has(key)) continue;
    if (isDuplicateTitle(item.title, seen)) continue;
    seen.push(item.title);
    const evidence = matched.reduce<Evidence[]>(
      (current, candidate) => mergeEvidence(current, candidate.evidence),
      [],
    );
    const primary = evidence[0] || matched[0].evidence[0] || matched[0].source;
    if (!primary) continue;
    result.push({
      title: item.title,
      category: resolveCategory(item.category, categories),
      alternativeQuestions: uniqueStrings(item.alternativeQuestions, 8),
      keywords: uniqueStrings(item.keywords, 12),
      answer: item.answer,
      occurrences: distinctChats(evidence),
      source: primary,
      evidence,
    });
  }
  return result;
}

export const knowledgeSuggestionLimits = {
  maxMessages: MAX_MESSAGES,
  maxChars: MAX_CHARS,
  maxText: MAX_TEXT,
  maxSuggestions: MAX_SUGGESTIONS,
  maxEvidence: MAX_EVIDENCE,
};
