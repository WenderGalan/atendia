import { KnowledgeCategory, Settings } from '../db/models.js';
import { ensureCategories } from '../services/categories.js';
import {
  finalizeSuggestions,
  mergeCandidates,
  parseConsolidation,
  parseExtraction,
  type EvidenceConversation,
  type TopicCandidate,
  type TopicSuggestion,
} from '../services/knowledgeSuggestions.js';
import { chatCompletion } from './client.js';
import {
  draftSystemPrompt,
  draftUserPrompt,
  improveKnowledgeAnswerUserPrompt,
  IMPROVE_KNOWLEDGE_ANSWER_SYSTEM,
  knowledgeConsolidationSystemPrompt,
  knowledgeExtractionSystemPrompt,
  knowledgeRetryUserPrompt,
} from './prompts.js';
import { draftSchema } from './schemas.js';

export async function draft(userId: string, question: string, notes: string) {
  const settings = await Settings.findOne({ userId });
  if (!settings) throw new Error('Settings unavailable');
  await ensureCategories(userId);
  const categories = await KnowledgeCategory.find({ userId, enabled: { $ne: false } })
    .select('name')
    .lean();
  const raw = await chatCompletion({
    task: 'knowledgeDraft',
    temperature: settings.temperature,
    messages: [
      {
        role: 'system',
        content: draftSystemPrompt(categories.map((category) => category.name)),
      },
      { role: 'user', content: draftUserPrompt({ question, notes }) },
    ],
  });
  const parsed = draftSchema.parse(JSON.parse(raw.replace(/^```json\s*|\s*```$/g, '')));
  // Sem notas humanas não há fato verificado que sustente uma resposta.
  if (!notes.trim()) return { ...parsed, answer: '' };
  // Se o modelo ignorar as notas no answer, o texto humano ainda sustenta o rascunho.
  return parsed.answer.trim() ? parsed : { ...parsed, answer: notes };
}

export async function improveKnowledgeAnswer(
  userId: string,
  input: { text: string; title: string; question: string },
) {
  const settings = await Settings.findOne({ userId });
  if (!settings) throw new Error('Settings unavailable');
  const raw = await chatCompletion({
    task: 'knowledgeImprove',
    temperature: settings.temperature,
    reasoningEffort: settings.reasoningEffort,
    messages: [
      { role: 'system', content: IMPROVE_KNOWLEDGE_ANSWER_SYSTEM },
      { role: 'user', content: improveKnowledgeAnswerUserPrompt(input) },
    ],
  });
  const text = raw.trim();
  if (!text || text.length > 6000) throw new Error('Texto melhorado inválido. Tente novamente.');
  return text;
}

type KnowledgeAnalysisPhase = 'analyzing' | 'consolidating';

export type KnowledgeAnalysisProgress = {
  phase: KnowledgeAnalysisPhase;
  processed: number;
  total: number;
  candidates?: number;
};

type KnowledgeAnalysisOptions = {
  deadlineAt?: number;
  onProgress?: (progress: KnowledgeAnalysisProgress) => void | Promise<void>;
};

const MAX_BATCH_CONVERSATIONS = 8;
const MAX_BATCH_CHARS = 24000;
const MAX_CANDIDATES = 120;
const MAX_CONSOLIDATION_CANDIDATES = 30;

function analysisBatchCost(conversation: EvidenceConversation) {
  return conversation.messages.reduce((total, message) => total + message.text.length + 60, 200);
}

/** Lotes dinâmicos por tamanho: até 8 conversas ou ~24 mil caracteres. */
function analysisBatches(conversations: EvidenceConversation[]) {
  const batches: EvidenceConversation[][] = [];
  let current: EvidenceConversation[] = [];
  let chars = 0;
  for (const conversation of conversations) {
    const cost = analysisBatchCost(conversation);
    if (
      current.length &&
      (current.length >= MAX_BATCH_CONVERSATIONS || chars + cost > MAX_BATCH_CHARS)
    ) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(conversation);
    chars += cost;
  }
  if (current.length) batches.push(current);
  return batches;
}

export async function suggestKnowledgeTopics(
  userId: string,
  conversations: EvidenceConversation[],
  existingTitles: string[],
  options: KnowledgeAnalysisOptions = {},
) {
  const settings = await Settings.findOne({ userId });
  if (!settings) throw new Error('Settings unavailable');
  await ensureCategories(userId);
  const categories = await KnowledgeCategory.find({ userId, enabled: { $ne: false } })
    .select('name')
    .lean();
  const categoryNames = categories.map((category) => category.name);
  if (!conversations.length)
    return {
      suggestions: [],
      failedBatches: 0,
      batches: 0,
      candidates: 0,
      partial: false,
      consolidationFailed: false,
    };

  const deadline = options.deadlineAt;
  const deadlineSoon = (remainingMs: number) =>
    deadline !== undefined && deadline - Date.now() < remainingMs;
  const report = async (progress: KnowledgeAnalysisProgress) => {
    try {
      await options.onProgress?.(progress);
    } catch {
      // Progresso é informativo: uma falha ao persistir não pode derrubar a análise.
    }
  };
  const batches = analysisBatches(conversations);
  const extractionSystemPrompt = knowledgeExtractionSystemPrompt({
    categoryNames,
    existingTitles,
  });

  const analyzeBatch = async (batch: EvidenceConversation[]) => {
    const data = batch.map((conversation) => ({
      ref: conversation.ref,
      lastMessageAt: conversation.lastMessageAt,
      messages: conversation.messages.map(({ ref, role, text }) => ({ ref, role, text })),
    }));
    const messages = [
      { role: 'system', content: extractionSystemPrompt },
      { role: 'user', content: JSON.stringify(data) },
    ];
    const call = () =>
      chatCompletion({
        task: 'knowledgeExtraction',
        temperature: settings.temperature,
        messages,
      });
    const raw = await call();
    try {
      return parseExtraction(raw, batch, categoryNames, existingTitles);
    } catch {
      messages.push({ role: 'user', content: knowledgeRetryUserPrompt() });
      return parseExtraction(await call(), batch, categoryNames, existingTitles);
    }
  };

  const extracted: TopicSuggestion[] = [];
  let failedBatches = 0;
  let deadlineHit = false;
  const parallelism = 4;
  let processed = 0;
  for (let index = 0; index < batches.length; index += parallelism) {
    if (deadlineSoon(30000)) {
      deadlineHit = true;
      break;
    }
    const group = batches.slice(index, index + parallelism);
    const settled = await Promise.allSettled(group.map(analyzeBatch));
    processed += group.length;
    for (const result of settled) {
      if (result.status === 'rejected') {
        failedBatches++;
        continue;
      }
      extracted.push(...result.value);
    }
    await report({
      phase: 'analyzing',
      processed,
      total: batches.length,
      candidates: extracted.length,
    });
  }
  if (!extracted.length && failedBatches === batches.length) {
    if (deadlineHit)
      return {
        suggestions: [],
        failedBatches,
        batches: batches.length,
        candidates: 0,
        partial: true,
        consolidationFailed: false,
      };
    throw new Error('Não foi possível analisar as conversas com IA');
  }

  const merged = mergeCandidates(extracted).sort(
    (a, b) => b.occurrences - a.occurrences || a.title.localeCompare(b.title, 'pt-BR'),
  );
  const candidates: TopicCandidate[] = merged
    .slice(0, MAX_CANDIDATES)
    .map((candidate, index) => ({ ...candidate, id: `T${index + 1}` }));

  let consolidated: TopicSuggestion[] = [];
  let consolidationFailed = false;
  if (candidates.length && !deadlineSoon(60000)) {
    const chunks: TopicCandidate[][] = [];
    for (let index = 0; index < candidates.length; index += MAX_CONSOLIDATION_CANDIDATES)
      chunks.push(candidates.slice(index, index + MAX_CONSOLIDATION_CANDIDATES));
    await report({
      phase: 'consolidating',
      processed: 0,
      total: chunks.length,
      candidates: candidates.length,
    });
    const consolidationSystemPrompt = knowledgeConsolidationSystemPrompt({
      categoryNames,
      existingTitles,
    });
    for (let index = 0; index < chunks.length; index++) {
      if (deadlineSoon(30000)) {
        consolidationFailed = true;
        break;
      }
      const chunk = chunks[index];
      const data = chunk.map((candidate) => ({
        id: candidate.id,
        title: candidate.title,
        category: candidate.category,
        alternativeQuestions: candidate.alternativeQuestions.slice(0, 4),
        keywords: candidate.keywords.slice(0, 8),
        answer: candidate.answer.slice(0, 1200),
        occurrences: candidate.occurrences,
        evidence: candidate.evidence.slice(0, 2).map(({ question, answer }) => ({
          question: question.slice(0, 600),
          answer: answer.slice(0, 800),
        })),
      }));
      const call = () =>
        chatCompletion({
          task: 'knowledgeConsolidation',
          temperature: settings.temperature,
          messages: [
            { role: 'system', content: consolidationSystemPrompt },
            { role: 'user', content: JSON.stringify(data) },
          ],
        });
      try {
        let raw = await call();
        try {
          consolidated.push(...parseConsolidation(raw, chunk, categoryNames, existingTitles));
        } catch {
          raw = await call();
          consolidated.push(...parseConsolidation(raw, chunk, categoryNames, existingTitles));
        }
      } catch {
        consolidationFailed = true;
      }
      await report({
        phase: 'consolidating',
        processed: index + 1,
        total: chunks.length,
        candidates: candidates.length,
      });
    }
  } else if (candidates.length) {
    consolidationFailed = true;
  }

  const suggestions = finalizeSuggestions(
    consolidationFailed
      ? [...consolidated, ...candidates]
      : consolidated.length
        ? consolidated
        : candidates,
    existingTitles,
  );
  return {
    suggestions,
    failedBatches,
    batches: batches.length,
    candidates: candidates.length,
    partial: deadlineHit || failedBatches > 0 || consolidationFailed,
    consolidationFailed,
  };
}
