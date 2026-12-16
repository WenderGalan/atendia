import type { FastifyBaseLogger } from 'fastify';
import { config } from '../config.js';
import { KnowledgeSuggestionRun, KnowledgeTopic, userSession, userSettings } from '../db/models.js';
import { waha, privateChat } from '../integrations/waha.js';
import { suggestKnowledgeTopics } from '../ai.js';
import { prepareEvidence, topicKey } from './knowledgeSuggestions.js';
import {
  businessDateOnly,
  formatPeriodLabel,
  parseKnowledgePeriod,
  type KnowledgePeriod,
} from './knowledgePeriod.js';
import {
  createNotification,
  knowledgeAnalysisFailedNotification,
  knowledgeSuggestionsNotification,
  sendNotificationToUser,
  teamNotificationEnabled,
  type PushPayload,
  type TeamNotificationKind,
} from './notifications.js';
import { emit } from './engine.js';

const MAX_LISTED_CHATS = 5000;
const MAX_ANALYZED_CHATS = 1000;
const MESSAGE_PAGE_SIZE = 100;
const MAX_MESSAGE_PAGES = 2;
const CHAT_CONCURRENCY = 6;
const PAGE_SIZE = 100;
const RUN_DEADLINE_MS = 30 * 60 * 1000;
const STALE_RUN_MS = 5 * 60 * 1000;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const KEEP_RUNS = 10;
const WORKER_INTERVAL_MS = 3000;

type RunStats = {
  totalChats: number;
  eligibleChats: number;
  scannedChats: number;
  analyzedChats: number;
  failedChats: number;
  batches: number;
  candidates: number;
  truncated: boolean;
  partial: boolean;
};
type RunProgress = { phase: string; processed: number; total: number };
type Logger = FastifyBaseLogger | undefined;

const defaultStats = (): RunStats => ({
  totalChats: 0,
  eligibleChats: 0,
  scannedChats: 0,
  analyzedChats: 0,
  failedChats: 0,
  batches: 0,
  candidates: 0,
  truncated: false,
  partial: false,
});

let workerTimer: ReturnType<typeof setInterval> | undefined;
let workerBusy = false;
let workerLog: Logger;

function normalizePrivateChatId(raw: unknown) {
  const value = String(raw || '');
  if (/@s\.whatsapp\.net$/.test(value)) return value.replace(/@s\.whatsapp\.net$/, '@c.us');
  return privateChat(value) ? value : '';
}

function chatLastActivity(chat: any) {
  const raw = Number(
    chat?.lastMessage?.timestamp ??
      chat?.timestamp ??
      chat?._chat?.timestamp ??
      chat?._chat?.lastMessage?.timestamp ??
      0,
  );
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.floor(raw > 1e12 ? raw / 1000 : raw);
}

function chatName(chat: any, index: number) {
  const name = String(chat?.name || chat?.pushname || chat?.pushName || '').trim();
  if (!name || name === '[object Object]') return `Conversa ${index + 1}`;
  return name.slice(0, 80);
}

function friendlyAnalysisError(error: unknown) {
  const message = String((error as Error)?.message || error || '');
  if (message.includes('Configure OpenRouter'))
    return 'Configure a IA no servidor para analisar as conversas.';
  if (message.includes('Conecte o WhatsApp'))
    return 'Conecte o WhatsApp para analisar as conversas.';
  if (message.includes('ler as mensagens'))
    return 'Não foi possível ler as mensagens do WhatsApp. Verifique a conexão e tente novamente.';
  if (/WAHA/.test(message))
    return 'Não foi possível ler as conversas do WhatsApp. Verifique a conexão e tente novamente.';
  if (/OpenRouter|IA|estruturada|JSON/.test(message))
    return 'A IA não conseguiu concluir a análise. Tente novamente em alguns minutos.';
  return 'Não foi possível concluir a análise das conversas.';
}

export function serializeKnowledgeRun(run: any) {
  const stats = { ...defaultStats(), ...(run?.stats || {}) };
  const dismissed = new Set((run?.dismissedTitles || []).map((title: string) => topicKey(title)));
  const suggestions = (run?.suggestions || []).filter(
    (suggestion: any) => !dismissed.has(topicKey(String(suggestion?.title || ''))),
  );
  return {
    id: String(run?._id || ''),
    status: run?.status || 'queued',
    from: run?.from ? businessDateOnly(new Date(run.from), config.BUSINESS_TIME_ZONE) : '',
    to: run?.to ? businessDateOnly(new Date(run.to), config.BUSINESS_TIME_ZONE) : '',
    stats,
    progress: {
      phase: 'queued',
      processed: 0,
      total: 0,
      ...(run?.progress || {}),
    },
    suggestions: run?.status === 'completed' ? suggestions : [],
    error: run?.error || '',
    createdAt: run?.createdAt || null,
    startedAt: run?.startedAt || null,
    finishedAt: run?.finishedAt || null,
  };
}

export async function latestKnowledgeRun(userId: string) {
  return KnowledgeSuggestionRun.findOne({ userId }).sort({ createdAt: -1 });
}

export async function findKnowledgeRun(userId: string, runId: string) {
  return KnowledgeSuggestionRun.findOne({ _id: runId, userId });
}

export async function dismissKnowledgeSuggestion(userId: string, runId: string, title: string) {
  const run = await findKnowledgeRun(userId, runId);
  if (!run) return false;
  if (run.status !== 'completed')
    throw Object.assign(new Error('A análise ainda não está pronta para revisão.'), {
      statusCode: 409,
    });
  const key = topicKey(String(title || ''));
  if (!key) return true;
  await KnowledgeSuggestionRun.updateOne(
    { _id: run._id, userId },
    { $addToSet: { dismissedTitles: key } },
  );
  return true;
}

/**
 * Cria a execução em segundo plano. Reaproveita uma execução ativa do usuário,
 * garantida pelo índice único de activeKey.
 */
export async function createKnowledgeSuggestionRun(
  userId: string,
  input: { from: unknown; to: unknown },
) {
  const period = parseKnowledgePeriod(input.from, input.to, config.BUSINESS_TIME_ZONE);
  const active = await KnowledgeSuggestionRun.findOne({ userId, activeKey: String(userId) });
  if (active) return { run: active, existing: true };
  const finished = await KnowledgeSuggestionRun.find({
    userId,
    status: { $in: ['completed', 'failed'] },
  })
    .sort({ createdAt: -1 })
    .skip(KEEP_RUNS)
    .select('_id')
    .lean();
  if (finished.length)
    await KnowledgeSuggestionRun.deleteMany({ _id: { $in: finished.map((run) => run._id) } });
  try {
    const run = await KnowledgeSuggestionRun.create({
      userId,
      status: 'queued',
      from: period.from,
      to: period.to,
      stats: defaultStats(),
      progress: { phase: 'queued', processed: 0, total: 0 },
      activeKey: String(userId),
    });
    return { run, existing: false };
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      const current = await KnowledgeSuggestionRun.findOne({
        userId,
        activeKey: String(userId),
      });
      if (current) return { run: current, existing: true };
    }
    throw error;
  }
}

async function persistProgress(
  runId: unknown,
  phase: string,
  processed: number,
  total: number,
  stats?: RunStats,
) {
  const progress: RunProgress = { phase, processed, total };
  const update: Record<string, unknown> = { progress, heartbeatAt: new Date() };
  if (stats) update.stats = stats;
  await KnowledgeSuggestionRun.updateOne({ _id: runId, status: 'running' }, { $set: update }).catch(
    () => {},
  );
}

async function listChats(sessionName: string) {
  const chats: any[] = [];
  let truncated = false;
  for (let offset = 0; offset < MAX_LISTED_CHATS; offset += PAGE_SIZE) {
    const page = await waha.chats(sessionName, PAGE_SIZE, offset);
    chats.push(...page);
    if (page.length < PAGE_SIZE) break;
    if (offset + PAGE_SIZE >= MAX_LISTED_CHATS) truncated = true;
  }
  return { chats, truncated };
}

async function fetchChatMessages(sessionName: string, chatId: string, period: KnowledgePeriod) {
  const collect = async (withFilters: boolean) => {
    const all: Awaited<ReturnType<typeof waha.messages>> = [];
    for (let page = 0; page < MAX_MESSAGE_PAGES; page++) {
      const messages = await waha.messages(
        sessionName,
        chatId,
        MESSAGE_PAGE_SIZE,
        page * MESSAGE_PAGE_SIZE,
        withFilters
          ? {
              from: period.from.getTime(),
              to: period.to.getTime(),
              downloadMedia: false,
            }
          : { downloadMedia: false },
      );
      all.push(...messages);
      if (messages.length < MESSAGE_PAGE_SIZE) break;
    }
    return all;
  };
  try {
    return await collect(true);
  } catch (error) {
    if (!String(error).includes('WAHA 400')) throw error;
    return collect(false);
  }
}

async function notifyRun(
  userId: string,
  runId: string,
  payload: PushPayload,
  kind: TeamNotificationKind,
) {
  try {
    const settings = await userSettings(userId);
    if (!teamNotificationEnabled(settings, kind)) return;
    const notification = await createNotification(userId, payload, 'knowledge');
    emit(userId, 'notification.created', notification);
    void sendNotificationToUser(userId, payload, (error, status) =>
      workerLog?.warn({ err: error, status, runId }, 'Knowledge analysis push failed'),
    ).catch((error) =>
      workerLog?.warn({ err: error, runId }, 'Knowledge analysis push could not be sent'),
    );
  } catch (error) {
    workerLog?.warn({ err: error, runId }, 'Knowledge analysis notification failed');
  }
}

async function failRun(run: any, error: unknown) {
  const finishedAt = new Date();
  const message = friendlyAnalysisError(error);
  const updated = await KnowledgeSuggestionRun.findOneAndUpdate(
    { _id: run._id, status: 'running' },
    {
      $set: {
        status: 'failed',
        error: message,
        finishedAt,
        heartbeatAt: finishedAt,
        expiresAt: new Date(finishedAt.getTime() + RETENTION_MS),
      },
      $unset: { activeKey: 1 },
    },
    { new: true },
  );
  workerLog?.warn(
    { error: (error as Error)?.message || String(error), runId: String(run._id) },
    'Knowledge analysis failed',
  );
  if (!updated) return;
  emit(String(run.userId), 'knowledge.analysis.updated', serializeKnowledgeRun(updated));
  await notifyRun(
    String(run.userId),
    String(run._id),
    knowledgeAnalysisFailedNotification(String(run._id), message),
    'knowledge-failed',
  );
}

async function completeRun(run: any, stats: RunStats, suggestions: any[]) {
  const finishedAt = new Date();
  const updated = await KnowledgeSuggestionRun.findOneAndUpdate(
    { _id: run._id, status: 'running' },
    {
      $set: {
        status: 'completed',
        suggestions,
        stats,
        progress: {
          phase: 'done',
          processed: stats.batches,
          total: stats.batches,
        },
        finishedAt,
        heartbeatAt: finishedAt,
        expiresAt: new Date(finishedAt.getTime() + RETENTION_MS),
        error: '',
      },
      $unset: { activeKey: 1 },
    },
    { new: true },
  );
  if (!updated) return;
  const periodLabel = formatPeriodLabel(
    businessDateOnly(new Date(run.from), config.BUSINESS_TIME_ZONE),
    businessDateOnly(new Date(run.to), config.BUSINESS_TIME_ZONE),
  );
  workerLog?.info(
    {
      runId: String(run._id),
      analyzedChats: stats.analyzedChats,
      suggestions: suggestions.length,
      partial: stats.partial,
    },
    'Knowledge analysis completed',
  );
  emit(String(run.userId), 'knowledge.analysis.updated', serializeKnowledgeRun(updated));
  await notifyRun(
    String(run.userId),
    String(run._id),
    knowledgeSuggestionsNotification({
      runId: String(run._id),
      periodLabel,
      analyzedChats: stats.analyzedChats,
      suggestions: suggestions.length,
      partial: stats.partial,
      truncated: stats.truncated,
    }),
    'knowledge-completed',
  );
}

async function executeRun(run: any) {
  const startedAt = Date.now();
  const deadlineAt = startedAt + RUN_DEADLINE_MS;
  const userId = String(run.userId);
  const period: KnowledgePeriod = {
    from: new Date(run.from),
    to: new Date(run.to),
    fromDate: businessDateOnly(new Date(run.from), config.BUSINESS_TIME_ZONE),
    toDate: businessDateOnly(new Date(run.to), config.BUSINESS_TIME_ZONE),
  };
  const stats: RunStats = { ...defaultStats(), ...(run.stats || {}) };
  try {
    if (!config.OPENROUTER_API_KEY || !config.OPENROUTER_TEXT_MODEL)
      throw new Error('Configure OpenRouter no .env');
    const session = await userSession(userId);
    const live = await waha.getSession(session.wahaSessionName).catch((error) => {
      if (String(error).includes('WAHA 404'))
        throw new Error('Conecte o WhatsApp para analisar as conversas.');
      throw error;
    });
    if (live?.status !== 'WORKING')
      throw new Error('Conecte o WhatsApp para analisar as conversas.');

    await persistProgress(run._id, 'collecting', 0, 0, stats);
    const listed = await listChats(session.wahaSessionName);
    stats.totalChats = listed.chats.length;
    const fromSeconds = Math.floor(period.from.getTime() / 1000);
    const eligible = listed.chats
      .map((chat, index) => ({
        chat,
        index,
        chatId: normalizePrivateChatId(chat?.id || chat?.chatId),
        lastActivity: chatLastActivity(chat),
      }))
      .filter((item) => item.chatId && item.lastActivity >= fromSeconds)
      .sort((a, b) => b.lastActivity - a.lastActivity);
    stats.eligibleChats = eligible.length;
    stats.truncated = listed.truncated || eligible.length > MAX_ANALYZED_CHATS;
    const selected = eligible.slice(0, MAX_ANALYZED_CHATS);
    await persistProgress(run._id, 'collecting', 0, selected.length, stats);

    const evidence = [];
    let scanned = 0;
    for (let index = 0; index < selected.length; index += CHAT_CONCURRENCY) {
      if (deadlineAt - Date.now() < 60000) {
        stats.failedChats += selected.length - index;
        stats.partial = true;
        break;
      }
      const group = selected.slice(index, index + CHAT_CONCURRENCY);
      const results = await Promise.allSettled(
        group.map(async (item, position) => {
          const messages = await fetchChatMessages(session.wahaSessionName, item.chatId, period);
          return prepareEvidence(
            item.chatId,
            chatName(item.chat, index + position),
            `C${index + position + 1}`,
            messages,
            { from: period.from.getTime(), to: period.to.getTime() },
          );
        }),
      );
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) evidence.push(result.value);
        else if (result.status === 'rejected') stats.failedChats++;
      }
      scanned += group.length;
      stats.scannedChats = scanned;
      stats.analyzedChats = evidence.length;
      await persistProgress(run._id, 'collecting', scanned, selected.length, stats);
    }
    stats.analyzedChats = evidence.length;
    stats.scannedChats = scanned;

    if (!evidence.length) {
      if (selected.length && stats.failedChats >= selected.length && !stats.partial)
        throw new Error('Não foi possível ler as mensagens das conversas no WhatsApp.');
      await completeRun(run, stats, []);
      return;
    }

    const existing = await KnowledgeTopic.find({ userId }).select('title').lean();
    await userSettings(userId);
    await persistProgress(run._id, 'analyzing', 0, 0, stats);
    const result = await suggestKnowledgeTopics(
      userId,
      evidence,
      existing.map((topic) => topic.title),
      {
        deadlineAt,
        onProgress: async (progress) => {
          if (progress.phase === 'analyzing') {
            stats.candidates = progress.candidates ?? stats.candidates;
            await persistProgress(run._id, 'analyzing', progress.processed, progress.total, stats);
          } else {
            await persistProgress(
              run._id,
              'consolidating',
              progress.processed,
              progress.total,
              stats,
            );
          }
        },
      },
    );
    stats.batches = result.batches;
    stats.candidates = result.candidates;
    stats.partial = stats.partial || result.partial;
    await completeRun(run, stats, result.suggestions);
  } catch (error) {
    await failRun(run, error);
  }
}

async function recoverStaleRuns(immediate = false) {
  const filter = immediate
    ? { status: 'running' }
    : {
        status: 'running',
        $or: [
          { heartbeatAt: { $lt: new Date(Date.now() - STALE_RUN_MS) } },
          { heartbeatAt: { $exists: false } },
        ],
      };
  const stale = await KnowledgeSuggestionRun.find(filter).limit(20);
  for (const run of stale) {
    const finishedAt = new Date();
    const message = 'A análise foi interrompida. Tente novamente.';
    const updated = await KnowledgeSuggestionRun.findOneAndUpdate(
      { _id: run._id, status: 'running' },
      {
        $set: {
          status: 'failed',
          error: message,
          finishedAt,
          heartbeatAt: finishedAt,
          expiresAt: new Date(finishedAt.getTime() + RETENTION_MS),
        },
        $unset: { activeKey: 1 },
      },
      { new: true },
    );
    if (!updated) continue;
    emit(String(run.userId), 'knowledge.analysis.updated', serializeKnowledgeRun(updated));
    await notifyRun(
      String(run.userId),
      String(run._id),
      knowledgeAnalysisFailedNotification(String(run._id), message),
      'knowledge-failed',
    );
  }
}

async function tick() {
  if (workerBusy) return;
  workerBusy = true;
  try {
    await recoverStaleRuns();
    const run = await KnowledgeSuggestionRun.findOneAndUpdate(
      { status: 'queued' },
      {
        $set: {
          status: 'running',
          startedAt: new Date(),
          heartbeatAt: new Date(),
          error: '',
        },
      },
      { sort: { createdAt: 1 }, new: true },
    );
    if (run) await executeRun(run);
  } catch (error) {
    workerLog?.error(
      { error: (error as Error)?.message || String(error) },
      'Knowledge analysis worker failed',
    );
  } finally {
    workerBusy = false;
  }
}

export function startKnowledgeAnalysisWorker(logger?: FastifyBaseLogger) {
  workerLog = logger;
  if (workerTimer) return;
  void recoverStaleRuns(true).catch((error) =>
    workerLog?.warn({ err: error }, 'Knowledge analysis recovery failed'),
  );
  workerTimer = setInterval(() => void tick(), WORKER_INTERVAL_MS);
  workerTimer.unref();
}

export function stopKnowledgeAnalysisWorker() {
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = undefined;
}
