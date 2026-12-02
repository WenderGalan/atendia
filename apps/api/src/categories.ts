import { mongoose, KnowledgeCategory, KnowledgeTopic, User } from './models.js';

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

export async function ensureCategories(userId: string) {
  const user = await User.findById(userId).select('categoriesInitializedAt');
  if (!user || user.categoriesInitializedAt) return;
  const existing = await KnowledgeCategory.find({ userId }).select('normalizedName').lean();
  const names = new Map<string, string>();
  for (const name of defaultCategories) names.set(categoryKey(name), name);
  const legacyNames = await KnowledgeTopic.distinct('category', { userId });
  for (const name of legacyNames) {
    if (typeof name !== 'string' || !cleanCategoryName(name)) continue;
    const clean = cleanCategoryName(name),
      key = categoryKey(clean);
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
    if (typeof oldName !== 'string' || !cleanCategoryName(oldName)) continue;
    const name = canonical.get(categoryKey(oldName));
    if (name && name !== oldName)
      await KnowledgeTopic.updateMany({ userId, category: oldName }, { $set: { category: name } });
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
