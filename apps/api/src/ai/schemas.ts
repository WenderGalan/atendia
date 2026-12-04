import { z } from 'zod';
import { orderDecisionSchema } from '../services/orders.js';

export const actionSchema = z.object({
  action: z.enum(['reply', 'handoff', 'clarify', 'no_reply', 'date_reply', 'order']),
  message: z.preprocess((value) => (value == null ? '' : value), z.string().max(3000)),
  knowledgeIds: z.preprocess((value) => (value == null ? [] : value), z.array(z.string())),
  reason: z.preprocess((value) => (value == null ? '' : value), z.string().max(500)),
  order: z.preprocess((value) => (value == null ? {} : value), orderDecisionSchema),
});

export const orderJsonSchema = {
  type: 'object',
  properties: {
    intent: { type: 'string', enum: ['none', 'collect', 'confirm', 'cancel'] },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          quantity: { type: 'string' },
          notes: { type: 'string' },
        },
        required: ['description', 'quantity', 'notes'],
        additionalProperties: false,
      },
    },
    fulfillment: { type: 'string', enum: ['UNKNOWN', 'DELIVERY', 'PICKUP'] },
    address: {
      type: 'object',
      properties: {
        street: { type: 'string' },
        number: { type: 'string' },
        complement: { type: 'string' },
        neighborhood: { type: 'string' },
        city: { type: 'string' },
        state: { type: 'string' },
        postalCode: { type: 'string' },
        reference: { type: 'string' },
      },
      required: [
        'street',
        'number',
        'complement',
        'neighborhood',
        'city',
        'state',
        'postalCode',
        'reference',
      ],
      additionalProperties: false,
    },
    scheduleText: { type: 'string' },
    scheduledFor: { type: 'string' },
    notes: { type: 'string' },
  },
  required: ['intent', 'items', 'fulfillment', 'address', 'scheduleText', 'scheduledFor', 'notes'],
  additionalProperties: false,
} as const;

export const orderResponseFormat = {
  type: 'json_schema',
  json_schema: { name: 'atendia_order', strict: true, schema: orderJsonSchema },
} as const;

export const decisionResponseFormat = {
  type: 'json_schema',
  json_schema: {
    name: 'atendia_decision',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['reply', 'handoff', 'clarify', 'no_reply', 'date_reply', 'order'],
        },
        message: { type: 'string' },
        knowledgeIds: { type: 'array', items: { type: 'string' } },
        reason: { type: 'string' },
        order: orderJsonSchema,
      },
      required: ['action', 'message', 'knowledgeIds', 'reason', 'order'],
      additionalProperties: false,
    },
  },
} as const;

export const draftSchema = z.object({
  title: z.string(),
  category: z.string(),
  alternativeQuestions: z.array(z.string()),
  keywords: z.array(z.string()),
  answer: z.string(),
});

export const scheduleResponseSchema = z.object({
  days: z.unknown(),
  error: z.string().default(''),
});
