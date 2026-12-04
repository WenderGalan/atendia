import mongoose from 'mongoose';
import { AnalyticsEvent } from '../db/models.js';

export type AnalyticsKind = 'activity' | 'ai_reply' | 'handoff' | 'human_takeover';
type ConversationRef = { _id: unknown; metricsCycleId?: string | null };
type GroupedRow = { _id: { cycleId: string; kind: AnalyticsKind; day: string } };

export const ACTIVE_DELIVERY_STATUSES = ['requested', 'pending', 'pickup', 'in_transit'] as const;

export type BucketRow = { _id: string; count: number };
export type StatusRow = { _id: string; count: number };

export type OrdersSummary = {
  received: number;
  completed: number;
  canceled: number;
  awaitingReview: number;
  confirmed: number;
  daily: { date: string; received: number; completed: number }[];
};

export type DeliveriesSummary = {
  completed: number;
  canceled: number;
  active: number;
  daily: { date: string; completed: number }[];
};

const sumRows = (rows: BucketRow[]) => rows.reduce((total, row) => total + (row.count || 0), 0);

export function summarizeOrders(
  received: BucketRow[],
  completed: BucketRow[],
  canceled: BucketRow[],
  statuses: StatusRow[],
): OrdersSummary {
  const daily = new Map<string, { received: number; completed: number }>();
  const add = (rows: BucketRow[], field: 'received' | 'completed') => {
    for (const row of rows) {
      const entry = daily.get(row._id) || { received: 0, completed: 0 };
      entry[field] += row.count || 0;
      daily.set(row._id, entry);
    }
  };
  add(received, 'received');
  add(completed, 'completed');
  const statusCount = (status: string) => statuses.find((row) => row._id === status)?.count || 0;
  return {
    received: sumRows(received),
    completed: sumRows(completed),
    canceled: sumRows(canceled),
    awaitingReview: statusCount('AWAITING_REVIEW'),
    confirmed: statusCount('CONFIRMED'),
    daily: [...daily.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, entry]) => ({ date, ...entry })),
  };
}

export function summarizeDeliveries(
  orderCompleted: BucketRow[],
  standaloneCompleted: BucketRow[],
  orderCanceled: number,
  standaloneCanceled: number,
  orderActive: number,
  standaloneActive: number,
): DeliveriesSummary {
  const daily = new Map<string, number>();
  for (const row of [...orderCompleted, ...standaloneCompleted])
    daily.set(row._id, (daily.get(row._id) || 0) + (row.count || 0));
  return {
    completed: sumRows(orderCompleted) + sumRows(standaloneCompleted),
    canceled: orderCanceled + standaloneCanceled,
    active: orderActive + standaloneActive,
    daily: [...daily.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, completed]) => ({ date, completed })),
  };
}

export async function recordAnalyticsEvent(
  userId: string,
  conversation: ConversationRef,
  kind: AnalyticsKind,
  eventKey: string,
) {
  const conversationId = String(conversation._id);
  const uniqueKey = `${conversationId}:${eventKey}`;
  await AnalyticsEvent.updateOne(
    { userId, eventKey: uniqueKey },
    {
      $setOnInsert: {
        userId,
        conversationId: conversation._id,
        cycleId: conversation.metricsCycleId || conversationId,
        kind,
        eventKey: uniqueKey,
        occurredAt: new Date(),
      },
    },
    { upsert: true },
  );
}

export function summarizeAnalytics(rows: GroupedRow[]) {
  const all = new Set<string>(),
    ai = new Set<string>(),
    human = new Set<string>();
  const byDay = new Map<
    string,
    {
      date: string;
      activity: Set<string>;
      ai: Set<string>;
      handoff: Set<string>;
      takeover: Set<string>;
    }
  >();
  for (const {
    _id: { cycleId, kind, day },
  } of rows) {
    all.add(cycleId);
    if (kind === 'ai_reply') ai.add(cycleId);
    if (kind === 'handoff' || kind === 'human_takeover') human.add(cycleId);
    let entry = byDay.get(day);
    if (!entry) {
      entry = {
        date: day,
        activity: new Set(),
        ai: new Set(),
        handoff: new Set(),
        takeover: new Set(),
      };
      byDay.set(day, entry);
    }
    entry.activity.add(cycleId);
    if (kind === 'ai_reply') entry.ai.add(cycleId);
    if (kind === 'handoff') entry.handoff.add(cycleId);
    if (kind === 'human_takeover') entry.takeover.add(cycleId);
  }
  return {
    totals: { activity: all.size, ai: ai.size, human: human.size },
    daily: [...byDay.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(({ date, activity, ai, handoff, takeover }) => ({
        date,
        activity: activity.size,
        ai: ai.size,
        handoff: handoff.size,
        takeover: takeover.size,
      })),
  };
}

export async function dashboardAnalytics(
  userId: string,
  from: Date,
  to: Date,
  timeZone: string,
  bucket: 'day' | 'month' = 'day',
) {
  const rows = await AnalyticsEvent.aggregate<GroupedRow>([
    {
      $match: { userId: new mongoose.Types.ObjectId(userId), occurredAt: { $gte: from, $lt: to } },
    },
    {
      $group: {
        _id: {
          cycleId: '$cycleId',
          kind: '$kind',
          day: {
            $dateToString: {
              format: bucket === 'month' ? '%Y-%m' : '%Y-%m-%d',
              date: '$occurredAt',
              timezone: timeZone,
            },
          },
        },
      },
    },
  ]);
  return summarizeAnalytics(rows);
}
