import { mongoose, KnowledgeCategory, KnowledgeTopic, User } from '../db/models.js';

export const defaultCategories = [
  'Atendimento',
  'Produtos e serviços',
  'Preços',
  'Pedidos',
  'Pagamentos',
  'Entrega',
  'Trocas e devoluções',
  'Horários',
  'Outros',
];
export const cleanCategoryName = (name: string) => name.trim().replace(/\s+/g, ' ');
export const categoryKey = (name: string) =>
  cleanCategoryName(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');

const flattenCategoryNames = (values: unknown[]) =>
  values.flatMap((value) =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : typeof value === 'string'
        ? [value]
        : [],
  );

export async function renameTopicCategory(userId: string, oldName: string, name: string) {
  const topics = await KnowledgeTopic.find({ userId, categories: oldName })
    .select('_id categories')
    .lean();
  if (!topics.length) return;
  await KnowledgeTopic.bulkWrite(
    topics.map((topic) => ({
      updateOne: {
        filter: { _id: topic._id },
        update: {
          $set: {
            categories: [
              ...new Set(topic.categories.map((item) => (item === oldName ? name : item))),
            ],
          },
        },
      },
    })),
  );
}

export async function migrateTopicCategories() {
  const legacy = await KnowledgeTopic.collection
    .find({ categories: { $exists: false } }, { projection: { category: 1 } })
    .toArray();
  if (!legacy.length) return 0;
  await KnowledgeTopic.collection.bulkWrite(
    legacy.map((topic) => ({
      updateOne: {
        filter: { _id: topic._id },
        update: {
          $set: {
            categories: cleanCategoryName(String(topic.category || ''))
              ? [cleanCategoryName(String(topic.category))]
              : [],
          },
          $unset: { category: '' },
        },
      },
    })),
  );
  return legacy.length;
}

export async function ensureCategories(userId: string) {
  const user = await User.findById(userId).select('categoriesInitializedAt');
  if (!user || user.categoriesInitializedAt) return;
  const existing = await KnowledgeCategory.find({ userId }).select('normalizedName').lean();
  const names = new Map<string, string>();
  for (const name of defaultCategories) names.set(categoryKey(name), name);
  const legacyNames = flattenCategoryNames(await KnowledgeTopic.distinct('categories', { userId }));
  for (const name of legacyNames) {
    const clean = cleanCategoryName(name);
    if (!clean) continue;
    const key = categoryKey(clean);
    if (!names.has(key)) names.set(key, clean);
  }
  for (const name of await KnowledgeCategory.distinct('name', { userId })) {
    if (typeof name === 'string' && cleanCategoryName(name)) names.set(categoryKey(name), name);
  }
  const known = new Set(existing.map((category) => category.normalizedName));
  const missing = [...names].filter(([key]) => !known.has(key));
  if (missing.length)
    await KnowledgeCategory.bulkWrite(
      missing.map(([normalizedName, name]) => ({
        updateOne: {
          filter: { userId: new mongoose.Types.ObjectId(userId), normalizedName },
          update: {
            $setOnInsert: { userId: new mongoose.Types.ObjectId(userId), normalizedName, name },
          },
          upsert: true,
        },
      })),
    );
  const saved = await KnowledgeCategory.find({ userId }).select('name normalizedName').lean();
  const canonical = new Map(saved.map((category) => [category.normalizedName, category.name]));
  for (const oldName of legacyNames) {
    const name = canonical.get(categoryKey(oldName));
    if (name && name !== oldName) await renameTopicCategory(userId, oldName, name);
  }
  await User.updateOne(
    { _id: userId, categoriesInitializedAt: { $exists: false } },
    { $set: { categoriesInitializedAt: new Date() } },
  );
}

export async function migrateCategories() {
  const users = await User.find({ categoriesInitializedAt: { $exists: false } })
    .select('_id')
    .lean();
  for (const user of users) await ensureCategories(String(user._id));
  return users.length;
}

export async function validCategories(userId: string, names: string[]) {
  if (!names.length) return [];
  await ensureCategories(userId);
  const categories = await KnowledgeCategory.find({
    userId,
    normalizedName: { $in: names.map(categoryKey) },
  });
  const canonical = new Map(categories.map((category) => [category.normalizedName, category.name]));
  const selected: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const key = categoryKey(name),
      category = canonical.get(key);
    if (!category) throw new Error(`Categoria não cadastrada: ${name}`);
    if (seen.has(key)) continue;
    seen.add(key);
    selected.push(category);
  }
  return selected;
}
