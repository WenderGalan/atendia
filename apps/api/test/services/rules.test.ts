import { describe, it, expect } from 'vitest';
import {
  canAutomate,
  canRunInactivity,
  matchCommand,
  normalizeCommands,
  storedCommands,
  validKnowledgeSources,
} from '../../src/services/rules.js';
describe('regras críticas', () => {
  it('bloqueia IA em atendimento humano e em versão obsoleta', () => {
    expect(
      canAutomate({ state: 'HUMAN', automationEnabled: true, version: 4, expectedVersion: 4 }),
    ).toBe(false);
    expect(
      canAutomate({ state: 'AI', automationEnabled: true, version: 5, expectedVersion: 4 }),
    ).toBe(false);
  });
  it('só envia avisos de inatividade com automação ativa e conversa humana', () => {
    expect(canRunInactivity(true, 'HUMAN')).toBe(true);
    expect(canRunInactivity(false, 'HUMAN')).toBe(false);
    expect(canRunInactivity(true, 'AI')).toBe(false);
  });
  it('não responde a mensagens anteriores ao encerramento', () => {
    const closedAt = new Date('2026-01-01T12:00:00Z');
    expect(
      canAutomate({
        state: 'AI',
        automationEnabled: true,
        version: 2,
        expectedVersion: 2,
        closedAt,
        messageTimestamp: 1767268799,
      }),
    ).toBe(false);
    expect(
      canAutomate({
        state: 'AI',
        automationEnabled: true,
        version: 2,
        expectedVersion: 2,
        closedAt,
        messageTimestamp: 1767268801,
      }),
    ).toBe(true);
  });
  it('não aciona comando sem reply no mesmo chat', () => {
    const assume = ['/assumir', '/pegar'],
      close = ['/encerrar', '/finalizar'];
    expect(matchCommand('/assumir', assume, close, true, '', '1@c.us')).toBeNull();
    expect(matchCommand('/assumir', assume, close, true, '2@c.us', '1@c.us')).toBeNull();
    expect(matchCommand('/assumir agora', assume, close, true, '1@c.us', '1@c.us')).toBeNull();
    expect(matchCommand('/assumir', assume, close, false, '1@c.us', '1@c.us')).toBeNull();
    expect(matchCommand('/PEGAR', assume, close, true, '1@c.us', '1@c.us')).toBe('assume');
    expect(matchCommand('/finalizar', assume, close, true, '1@c.us', '1@c.us')).toBe('close');
  });
  it('normaliza múltiplos comandos e rejeita duplicatas', () => {
    expect(normalizeCommands([' /Assumir ', '/pegar', ''])).toEqual(['/assumir', '/pegar']);
    expect(() => normalizeCommands(['/assumir', ' /ASSUMIR '])).toThrow();
    expect(() => normalizeCommands(['texto sem barra'])).toThrow();
  });
  it('lê comandos legados como lista sem perder linhas', () => {
    expect(storedCommands('/assumir\n/pegar', '/assumir')).toEqual(['/assumir', '/pegar']);
    expect(storedCommands(['/encerrar', ' /finalizar '], '/encerrar')).toEqual([
      '/encerrar',
      '/finalizar',
    ]);
    expect(storedCommands('', '/assumir')).toEqual(['/assumir']);
  });
  it('exige fonte de conhecimento para resposta factual', () => {
    expect(validKnowledgeSources('reply', [], new Set(['x']))).toBe(false);
    expect(validKnowledgeSources('reply', ['y'], new Set(['x']))).toBe(false);
    expect(validKnowledgeSources('reply', ['x'], new Set(['x']))).toBe(true);
  });
});
