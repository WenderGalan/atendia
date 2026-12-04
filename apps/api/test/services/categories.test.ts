import { describe, it, expect } from 'vitest';
import {
  categoryKey,
  cleanCategoryName,
  defaultCategories,
} from '../../src/services/categories.js';

describe('nomes de categoria', () => {
  it('mantém as nove categorias iniciais com chaves distintas', () => {
    expect(defaultCategories).toHaveLength(9);
    expect(new Set(defaultCategories.map(categoryKey)).size).toBe(9);
  });
  it('normaliza espaços, letras e acentos para impedir duplicatas', () => {
    expect(cleanCategoryName('  Produtos   e serviços  ')).toBe('Produtos e serviços');
    expect(categoryKey('  PRODUTOS   E SERVIÇOS ')).toBe(categoryKey('Produtos e servicos'));
  });
});
