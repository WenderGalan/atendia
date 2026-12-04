import type { FastifyInstance } from 'fastify';
import { schema } from '../openapi.js';
import {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from '../controllers/categories.controller.js';

export function registerCategoriesRoutes(app: FastifyInstance) {
  app.get('/api/categories', schema('Listar categorias', 'Categories'), listCategories);
  app.post('/api/categories', schema('Criar categoria', 'Categories'), createCategory);
  app.patch('/api/categories/:id', schema('Editar categoria', 'Categories'), updateCategory);
  app.delete('/api/categories/:id', schema('Excluir categoria', 'Categories'), deleteCategory);
}
