import { describe, expect, it } from 'vitest';
import { withAutomaticFooter } from '../../src/utils/automaticFooter.js';

describe('rodapé de mensagens automáticas', () => {
  it('acrescenta o texto com uma linha em branco', () => {
    expect(withAutomaticFooter('Olá, posso ajudar?', 'Atendimento automático · Sem Troco')).toBe(
      'Olá, posso ajudar?\n\nAtendimento automático · Sem Troco',
    );
  });

  it('mantém o texto original quando o rodapé está vazio e evita repetição', () => {
    expect(withAutomaticFooter('Olá, posso ajudar?', '  ')).toBe('Olá, posso ajudar?');
    expect(
      withAutomaticFooter('Olá, posso ajudar?\n\nAtendimento automático', 'Atendimento automático'),
    ).toBe('Olá, posso ajudar?\n\nAtendimento automático');
    expect(withAutomaticFooter('', 'Atendimento automático')).toBe('');
  });
});
