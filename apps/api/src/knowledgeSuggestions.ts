import { z } from 'zod';
import type { WahaMessage } from './waha.js';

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
  messages: EvidenceMessage[];
};
export type TopicSuggestion = {
  title: string;
  category: string;
  alternativeQuestions: string[];
  keywords: string[];
  answer: string;
  source: {
    chatId: string;
    name: string;
    question: string;
    answer: string;
    questionMessageId?: string;
    answerMessageId?: string;
  };
};

const normalized = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const suggestionSchema = z.object({
  suggestions: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        category: z.string().trim().max(80),
        alternativeQuestions: z.array(z.string().trim().max(300)).max(20),
        keywords: z.array(z.string().trim().max(80)).max(30),
        answer: z.string().trim().min(1).max(6000),
        questionRef: z.string(),
        answerRef: z.string(),
      }),
    )
    .max(12),
});

export function prepareEvidence(
  chatId: string,
  name: string,
  ref: string,
  messages: WahaMessage[],
): EvidenceConversation | null {
  const clean = messages
    .filter(
      (m) =>
        typeof m.body === 'string' &&
        m.body.trim() &&
        !m.hasMedia &&
        (!m.type || m.type === 'chat' || m.type === 'text'),
    )
    .slice(0, 20)
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  const prepared = clean.map((m, i) => ({
    ref: `${ref}-M${i + 1}`,
    id: m.id,
    role: m.fromMe ? ('conta' as const) : ('cliente' as const),
    text: m.body!.trim().slice(0, 500),
    timestamp: m.timestamp || 0,
  }));
  if (!prepared.some((m) => m.role === 'cliente') || !prepared.some((m) => m.role === 'conta'))
    return null;
  return { ref, chatId, name, messages: prepared };
}

export function parseSuggestions(
  raw: string,
  conversations: EvidenceConversation[],
  existingTitles: string[],
): TopicSuggestion[] {
  const parsed = suggestionSchema.parse(JSON.parse(raw.replace(/^```json\s*|\s*```$/g, '')));
  const known = new Set(existingTitles.map(normalized));
  const result: TopicSuggestion[] = [];
  for (const item of parsed.suggestions) {
    const key = normalized(item.title);
    if (!key || known.has(key)) continue;
    const source = conversations.find(
      (c) =>
        c.messages.some((m) => m.ref === item.questionRef) &&
        c.messages.some((m) => m.ref === item.answerRef),
    );
    if (!source) continue;
    const question = source.messages.find((m) => m.ref === item.questionRef)!;
    const answer = source.messages.find((m) => m.ref === item.answerRef)!;
    if (
      question.role !== 'cliente' ||
      answer.role !== 'conta' ||
      source.messages.indexOf(answer) <= source.messages.indexOf(question)
    )
      continue;
    known.add(key);
    result.push({
      title: item.title,
      category: item.category,
      alternativeQuestions: item.alternativeQuestions,
      keywords: item.keywords,
      answer: item.answer,
      source: {
        chatId: source.chatId,
        name: source.name,
        question: question.text,
        answer: answer.text,
        questionMessageId: question.id,
        answerMessageId: answer.id,
      },
    });
  }
  return result;
}
