import type { FastifyReply, FastifyRequest } from 'fastify';
import mongoose from 'mongoose';
import { KnowledgeCategory, KnowledgeTopic } from '../../db/models.js';
import { categoryKey, ensureCategories, renameTopicCategory } from '../../services/categories.js';
import { id, params } from '../context.js';
import { categoryInput } from '../schemas/knowledge.schema.js';

export async function listCategories(req: FastifyRequest) {
  await ensureCategories(id(req));
  return KnowledgeCategory.find({ userId: id(req) })
    .sort({ name: 1 })
    .lean();
}

export async function createCategory(req: FastifyRequest, reply: FastifyReply) {
  await ensureCategories(id(req));
  const { name, enabled } = categoryInput.parse(req.body),
    normalizedName = categoryKey(name);
  if (await KnowledgeCategory.exists({ userId: id(req), normalizedName })) {
    reply.code(409);
    return { error: 'Categoria já cadastrada' };
  }
  try {
    return await KnowledgeCategory.create({
      userId: id(req),
      name,
      normalizedName,
      enabled: enabled ?? true,
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      reply.code(409);
      return { error: 'Categoria já cadastrada' };
    }
    throw error;
  }
}

export async function updateCategory(req: FastifyRequest, reply: FastifyReply) {
  await ensureCategories(id(req));
  const categoryId = params(req);
  if (!mongoose.isValidObjectId(categoryId)) {
    reply.code(404);
    return { error: 'Categoria não encontrada' };
  }
  const category = await KnowledgeCategory.findOne({ _id: categoryId, userId: id(req) });
  if (!category) {
    reply.code(404);
    return { error: 'Categoria não encontrada' };
  }
  const { name, enabled } = categoryInput.parse(req.body),
    normalizedName = categoryKey(name);
  if (
    category.normalizedName !== normalizedName &&
    (await KnowledgeCategory.exists({ userId: id(req), normalizedName }))
  ) {
    reply.code(409);
    return { error: 'Categoria já cadastrada' };
  }
  const oldName = category.name,
    oldEnabled = category.enabled;
  try {
    category.name = name;
    category.normalizedName = normalizedName;
    if (enabled !== undefined) category.enabled = enabled;
    await category.save();
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      reply.code(409);
      return { error: 'Categoria já cadastrada' };
    }
    throw error;
  }
  try {
    if (name !== oldName) await renameTopicCategory(id(req), oldName, name);
  } catch (error) {
    await KnowledgeCategory.updateOne(
      { _id: category._id, name },
      { $set: { name: oldName, normalizedName: categoryKey(oldName), enabled: oldEnabled } },
    );
    throw error;
  }
  return category;
}

export async function deleteCategory(req: FastifyRequest, reply: FastifyReply) {
  await ensureCategories(id(req));
  const categoryId = params(req);
  if (!mongoose.isValidObjectId(categoryId)) {
    reply.code(404);
    return { error: 'Categoria não encontrada' };
  }
  const category = await KnowledgeCategory.findOne({ _id: categoryId, userId: id(req) });
  if (!category) {
    reply.code(404);
    return { error: 'Categoria não encontrada' };
  }
  if (await KnowledgeTopic.exists({ userId: id(req), categories: category.name })) {
    reply.code(409);
    return { error: 'Categoria em uso por tópicos. Altere esses tópicos antes de excluir.' };
  }
  await category.deleteOne();
  return { ok: true };
}
