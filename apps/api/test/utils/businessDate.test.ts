import { describe, it, expect } from 'vitest';
import {
  asksCurrentDate,
  dateOnlyReply,
  formatBusinessDate,
} from '../../src/utils/businessDate.js';

describe('data de hoje no atendimento', () => {
  it('usa o fuso da loja na virada do dia', () => {
    const instant = new Date('2026-12-03T02:00:00Z');
    expect(formatBusinessDate(instant, 'America/Campo_Grande')).toBe(
      'quarta-feira, 2 de dezembro de 2026',
    );
    expect(formatBusinessDate(instant, 'UTC')).toBe('quinta-feira, 3 de dezembro de 2026');
  });
  it('responde a pergunta sobre hoje sem afirmar horário da loja', () => {
    const question = 'Qual dia da semana é hoje? Assim confirmo se estamos abertos.';
    expect(asksCurrentDate(question)).toBe(true);
    const reply = dateOnlyReply(question, 'quarta-feira, 2 de dezembro de 2026');
    expect(reply).toContain('quarta-feira, 2 de dezembro de 2026');
    expect(reply).toContain('Não consigo confirmar se estamos abertos');
    expect(reply).not.toContain('estamos abertos hoje');
    expect(asksCurrentDate('Vocês entregam em casa?')).toBe(false);
    expect(asksCurrentDate('Vocês entregam hoje?')).toBe(false);
  });
});
