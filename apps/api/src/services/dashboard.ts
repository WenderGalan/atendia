import mongoose from 'mongoose';
import {
  ACTIVE_DELIVERY_STATUSES,
  dashboardAnalytics,
  summarizeDeliveries,
  summarizeOrders,
  type BucketRow,
  type StatusRow,
} from './analytics.js';
import {
  Conversation,
  KnowledgeCategory,
  KnowledgeTopic,
  Order,
  StandaloneDelivery,
  userSettings,
} from '../db/models.js';

const asObjectId = (userId: string) => new mongoose.Types.ObjectId(userId);

const isoOrEmpty = (value: unknown) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
};

type DateBucket = 'day' | 'month';

function dateBucketStage(
  field: string,
  from: Date,
  to: Date,
  timeZone: string,
  bucket: DateBucket,
) {
  return [
    { $match: { [field]: { $gte: from, $lt: to } } },
    {
      $group: {
        _id: {
          $dateToString: {
            format: bucket === 'month' ? '%Y-%m' : '%Y-%m-%d',
            date: `$${field}`,
            timezone: timeZone,
          },
        },
        count: { $sum: 1 },
      },
    },
  ];
}

async function orderResults(
  userId: string,
  from: Date,
  to: Date,
  timeZone: string,
  bucket: DateBucket,
) {
  const rows = await Order.aggregate<{
    received: BucketRow[];
    completed: BucketRow[];
    canceled: BucketRow[];
    status: StatusRow[];
  }>([
    { $match: { userId: asObjectId(userId) } },
    {
      $facet: {
        received: dateBucketStage('createdAt', from, to, timeZone, bucket),
        completed: dateBucketStage('completedAt', from, to, timeZone, bucket),
        canceled: dateBucketStage('canceledAt', from, to, timeZone, bucket),
        status: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
      },
    },
  ]);
  const facet = rows[0] || { received: [], completed: [], canceled: [], status: [] };
  return summarizeOrders(facet.received, facet.completed, facet.canceled, facet.status);
}

async function deliveryResults(
  userId: string,
  from: Date,
  to: Date,
  timeZone: string,
  bucket: DateBucket,
) {
  const userIdObject = asObjectId(userId);
  const format = bucket === 'month' ? '%Y-%m' : '%Y-%m-%d';
  const fromIso = from.toISOString();
  const toIso = to.toISOString();
  const [
    orderCompleted,
    standaloneCompleted,
    orderCanceled,
    standaloneCanceled,
    orderActive,
    standaloneActive,
  ] = await Promise.all([
    Order.aggregate<BucketRow>([
      {
        $match: {
          userId: userIdObject,
          'delivery.status': 'delivered',
          completedAt: { $gte: from, $lt: to },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format, date: '$completedAt', timezone: timeZone } },
          count: { $sum: 1 },
        },
      },
    ]),
    StandaloneDelivery.aggregate<BucketRow>([
      { $match: { userId: userIdObject, status: 'delivered' } },
      {
        $addFields: {
          deliveredDate: {
            $dateFromString: {
              dateString: '$deliveredAt',
              onError: null,
              onNull: null,
            },
          },
        },
      },
      { $match: { deliveredDate: { $gte: from, $lt: to } } },
      {
        $group: {
          _id: { $dateToString: { format, date: '$deliveredDate', timezone: timeZone } },
          count: { $sum: 1 },
        },
      },
    ]),
    Order.countDocuments({
      userId: userIdObject,
      'delivery.status': 'canceled',
      'delivery.updatedAt': { $gte: fromIso, $lt: toIso },
    }),
    StandaloneDelivery.countDocuments({
      userId: userIdObject,
      status: 'canceled',
      updatedAt: { $gte: fromIso, $lt: toIso },
    }),
    Order.countDocuments({
      userId: userIdObject,
      'delivery.status': { $in: ACTIVE_DELIVERY_STATUSES },
    }),
    StandaloneDelivery.countDocuments({
      userId: userIdObject,
      status: { $in: ACTIVE_DELIVERY_STATUSES },
    }),
  ]);
  return summarizeDeliveries(
    orderCompleted,
    standaloneCompleted,
    orderCanceled,
    standaloneCanceled,
    orderActive,
    standaloneActive,
  );
}

async function knowledgeResults(userId: string) {
  const userIdObject = asObjectId(userId);
  const [topics, topicsEnabled, categories] = await Promise.all([
    KnowledgeTopic.countDocuments({ userId: userIdObject }),
    KnowledgeTopic.countDocuments({ userId: userIdObject, enabled: true }),
    KnowledgeCategory.countDocuments({ userId: userIdObject }),
  ]);
  return { topics, topicsEnabled, categories };
}

async function homeOrders(userId: string) {
  const userIdObject = asObjectId(userId);
  const previewFields =
    'number chatId contactName summary scheduleText scheduledFor fulfillment status totalCents createdAt';
  const [awaitingReview, confirmed, toReview, toDispatch] = await Promise.all([
    Order.countDocuments({ userId: userIdObject, status: 'AWAITING_REVIEW' }),
    Order.countDocuments({ userId: userIdObject, status: 'CONFIRMED' }),
    Order.find({ userId: userIdObject, status: 'AWAITING_REVIEW' })
      .sort({ createdAt: -1 })
      .limit(4)
      .select(previewFields)
      .lean(),
    Order.aggregate<Record<string, unknown>>([
      { $match: { userId: userIdObject, status: 'CONFIRMED' } },
      { $addFields: { sortAt: { $ifNull: ['$scheduledFor', '$createdAt'] } } },
      { $sort: { sortAt: 1 } },
      { $limit: 4 },
      {
        $project: {
          number: 1,
          chatId: 1,
          contactName: 1,
          summary: 1,
          scheduleText: 1,
          scheduledFor: 1,
          fulfillment: 1,
          status: 1,
          totalCents: 1,
          createdAt: 1,
        },
      },
    ]),
  ]);
  const mapOrder = (order: Record<string, any>) => ({
    _id: String(order._id),
    number: order.number,
    chatId: order.chatId,
    contactName: order.contactName || '',
    summary: order.summary || '',
    scheduleText: order.scheduleText || '',
    scheduledFor: order.scheduledFor ? isoOrEmpty(order.scheduledFor) : null,
    fulfillment: order.fulfillment,
    status: order.status,
    totalCents: order.totalCents || 0,
    createdAt: isoOrEmpty(order.createdAt),
  });
  return {
    awaitingReview,
    confirmed,
    toReview: toReview.map(mapOrder),
    toDispatch: toDispatch.map(mapOrder),
  };
}

async function homeDeliveries(userId: string) {
  const userIdObject = asObjectId(userId);
  const activeFilter = { $in: ACTIVE_DELIVERY_STATUSES };
  const [orderActive, standaloneActive, orderRows, standaloneRows] = await Promise.all([
    Order.countDocuments({ userId: userIdObject, 'delivery.status': activeFilter }),
    StandaloneDelivery.countDocuments({ userId: userIdObject, status: activeFilter }),
    Order.find({ userId: userIdObject, 'delivery.status': activeFilter })
      .sort({ 'delivery.updatedAt': -1 })
      .limit(4)
      .select('number chatId contactName summary delivery fulfillment status createdAt')
      .lean(),
    StandaloneDelivery.find({ userId: userIdObject, status: activeFilter })
      .sort({ updatedAt: -1 })
      .limit(4)
      .select('number recipientName recipientPhone packageDescription status updatedAt createdAt')
      .lean(),
  ]);
  const pending = [
    ...orderRows.map((order: any) => ({
      key: `order-${String(order._id)}`,
      kind: 'order' as const,
      id: String(order._id),
      number: order.number,
      status: order.delivery?.status || 'requested',
      customerName: order.contactName || '',
      phone: order.chatId || '',
      detail: String(order.summary || '').split('\n')[0] || '',
      createdAt: isoOrEmpty(order.createdAt),
      updatedAt: isoOrEmpty(order.delivery?.updatedAt),
    })),
    ...standaloneRows.map((delivery: any) => ({
      key: `standalone-${String(delivery._id)}`,
      kind: 'standalone' as const,
      id: String(delivery._id),
      number: delivery.number,
      status: delivery.status,
      customerName: delivery.recipientName || '',
      phone: delivery.recipientPhone || '',
      detail: delivery.packageDescription || '',
      createdAt: isoOrEmpty(delivery.createdAt),
      updatedAt: isoOrEmpty(delivery.updatedAt),
    })),
  ]
    .sort(
      (left, right) =>
        new Date(right.updatedAt || right.createdAt).getTime() -
        new Date(left.updatedAt || left.createdAt).getTime(),
    )
    .slice(0, 4);
  return { active: orderActive + standaloneActive, pending };
}

export async function getHomeSummary(userId: string) {
  const settings = await userSettings(userId);
  const [waiting, orders, deliveries] = await Promise.all([
    Conversation.countDocuments({ userId: asObjectId(userId), state: 'WAITING_HUMAN' }),
    settings.ordersEnabled ? homeOrders(userId) : null,
    settings.deliveryQuoteEnabled ? homeDeliveries(userId) : null,
  ]);
  return { conversations: { waiting }, orders, deliveries };
}

export async function getDashboardSummary(
  userId: string,
  from: Date,
  to: Date,
  timeZone: string,
  bucket: DateBucket,
) {
  const settings = await userSettings(userId);
  const [analytics, orders, deliveries, knowledge] = await Promise.all([
    dashboardAnalytics(userId, from, to, timeZone, bucket),
    settings.ordersEnabled ? orderResults(userId, from, to, timeZone, bucket) : null,
    settings.deliveryQuoteEnabled ? deliveryResults(userId, from, to, timeZone, bucket) : null,
    knowledgeResults(userId),
  ]);
  return { ...analytics, orders, deliveries, knowledge };
}
