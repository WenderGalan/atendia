import { readFileSync } from 'node:fs';
import mongoose, { type Model } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  AutomationJob,
  KnowledgeTopic,
  Order,
  StandaloneDelivery,
  UserNotification,
} from '../../src/db/models.js';

const documentPath = new URL('../../../../docs/BANCO-DE-DADOS.md', import.meta.url);

const indexFields = (model: Model<any>) =>
  model.schema.indexes().map(([fields]) => fields as Record<string, number>);

describe('documentação do banco', () => {
  it('documenta todas as coleções registradas no Mongoose', () => {
    const markdown = readFileSync(documentPath, 'utf8');
    const documented = [...markdown.matchAll(/^### `([a-z0-9_]+)`$/gm)]
      .map((match) => match[1])
      .sort();
    const collections = mongoose
      .modelNames()
      .map((name) => mongoose.model(name).collection.name)
      .sort();

    expect(new Set(documented).size).toBe(documented.length);
    expect(documented).toEqual(collections);
  });

  it('mantém os índices de consulta documentados', () => {
    expect(indexFields(Order)).toContainEqual({ userId: 1, createdAt: -1 });
    expect(indexFields(Order)).toContainEqual({ 'delivery.externalId': 1 });
    expect(indexFields(StandaloneDelivery)).toContainEqual({ externalId: 1 });
    expect(indexFields(AutomationJob)).toContainEqual({
      userId: 1,
      conversationId: 1,
      status: 1,
    });
    expect(indexFields(UserNotification)).toContainEqual({ userId: 1, readAt: 1 });
    expect(indexFields(KnowledgeTopic)).toContainEqual({ userId: 1, updatedAt: -1 });

    expect(Order.schema.indexes()).toContainEqual([
      { 'delivery.externalId': 1 },
      expect.objectContaining({ sparse: true }),
    ]);
  });
});
