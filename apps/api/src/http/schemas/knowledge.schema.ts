import { z } from 'zod';
import { cleanCategoryName } from '../../services/categories.js';

export const categoryNameInput = z
  .string()
  .transform(cleanCategoryName)
  .pipe(z.string().min(1).max(80));

export const topicInput = z.object({
  title: z.string().trim().min(1).max(120),
  categories: z.array(categoryNameInput).max(8).default([]),
  alternativeQuestions: z.array(z.string().max(300)).max(20).default([]),
  keywords: z.array(z.string().max(80)).max(30).default([]),
  answer: z.string().trim().min(1).max(6000),
  enabled: z.boolean().default(true),
});

export const categoryInput = z.object({
  name: categoryNameInput,
  enabled: z.boolean().optional(),
});
