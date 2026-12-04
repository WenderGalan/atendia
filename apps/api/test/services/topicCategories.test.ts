import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  bulkWrite: vi.fn(),
}));

vi.mock('../../src/db/models.js', () => ({
  mongoose: { Types: { ObjectId: class ObjectId {} } },
  KnowledgeCategory: {},
  User: {},
  KnowledgeTopic: {
    collection: { find: mocks.find, bulkWrite: mocks.bulkWrite },
  },
}));

import { migrateTopicCategories } from '../../src/services/categories.js';

describe('migração das categorias dos tópicos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.bulkWrite.mockResolvedValue({});
  });

  it('converte a categoria única antiga em uma lista e remove o campo legado', async () => {
    mocks.find.mockReturnValue({
      toArray: async () => [{ _id: 'topic-1', category: '  Entrega ' }, { _id: 'topic-2' }],
    });

    expect(await migrateTopicCategories()).toBe(2);

    const [operations] = mocks.bulkWrite.mock.calls[0];
    expect(operations[0].updateOne.update).toEqual({
      $set: { categories: ['Entrega'] },
      $unset: { category: '' },
    });
    expect(operations[1].updateOne.update).toEqual({
      $set: { categories: [] },
      $unset: { category: '' },
    });
  });

  it('não grava nada quando os tópicos já usam a lista de categorias', async () => {
    mocks.find.mockReturnValue({ toArray: async () => [] });

    expect(await migrateTopicCategories()).toBe(0);
    expect(mocks.bulkWrite).not.toHaveBeenCalled();
  });
});
