import { describe, expect, it } from 'vitest';
import {
  summarizeAnalytics,
  summarizeDeliveries,
  summarizeOrders,
} from '../../src/services/analytics.js';

describe('indicadores de atendimento', () => {
  it('conta cada ciclo uma vez no período e permite atividade em dias diferentes', () => {
    const rows = [
      { _id: { cycleId: 'primeiro', kind: 'activity' as const, day: '2026-12-01' } },
      { _id: { cycleId: 'primeiro', kind: 'ai_reply' as const, day: '2026-12-01' } },
      { _id: { cycleId: 'primeiro', kind: 'ai_reply' as const, day: '2026-12-02' } },
      { _id: { cycleId: 'primeiro', kind: 'handoff' as const, day: '2026-12-02' } },
      { _id: { cycleId: 'primeiro', kind: 'human_takeover' as const, day: '2026-12-02' } },
      { _id: { cycleId: 'segundo', kind: 'activity' as const, day: '2026-12-02' } },
      { _id: { cycleId: 'segundo', kind: 'human_takeover' as const, day: '2026-12-02' } },
    ];
    expect(summarizeAnalytics(rows)).toEqual({
      totals: { activity: 2, ai: 1, human: 2 },
      daily: [
        { date: '2026-12-01', activity: 1, ai: 1, handoff: 0, takeover: 0 },
        { date: '2026-12-02', activity: 2, ai: 1, handoff: 1, takeover: 2 },
      ],
    });
  });
  it('mantém um total único quando Todo o período agrupa meses', () => {
    const result = summarizeAnalytics([
      { _id: { cycleId: 'mesmo-atendimento', kind: 'ai_reply', day: '2026-11' } },
      { _id: { cycleId: 'mesmo-atendimento', kind: 'ai_reply', day: '2026-12' } },
      { _id: { cycleId: 'outro-atendimento', kind: 'handoff', day: '2026-12' } },
    ]);
    expect(result.totals).toEqual({ activity: 2, ai: 1, human: 1 });
    expect(result.daily).toEqual([
      { date: '2026-11', activity: 1, ai: 1, handoff: 0, takeover: 0 },
      { date: '2026-12', activity: 2, ai: 1, handoff: 1, takeover: 0 },
    ]);
  });
});

describe('indicadores de pedidos', () => {
  it('mescla recebidos e concluídos por dia e lê o snapshot de status', () => {
    const result = summarizeOrders(
      [
        { _id: '2026-12-01', count: 2 },
        { _id: '2026-12-02', count: 1 },
      ],
      [{ _id: '2026-12-01', count: 1 }],
      [{ _id: '2026-12-02', count: 1 }],
      [
        { _id: 'AWAITING_REVIEW', count: 3 },
        { _id: 'CONFIRMED', count: 2 },
        { _id: 'COMPLETED', count: 4 },
        { _id: 'CANCELED', count: 1 },
      ],
    );
    expect(result).toEqual({
      received: 3,
      completed: 1,
      canceled: 1,
      awaitingReview: 3,
      confirmed: 2,
      daily: [
        { date: '2026-12-01', received: 2, completed: 1 },
        { date: '2026-12-02', received: 1, completed: 0 },
      ],
    });
  });

  it('mantém um total único quando o período agrupa meses', () => {
    const result = summarizeOrders(
      [
        { _id: '2026-11', count: 1 },
        { _id: '2026-12', count: 2 },
      ],
      [{ _id: '2026-12', count: 1 }],
      [],
      [],
    );
    expect(result.received).toBe(3);
    expect(result.completed).toBe(1);
    expect(result.daily).toEqual([
      { date: '2026-11', received: 1, completed: 0 },
      { date: '2026-12', received: 2, completed: 1 },
    ]);
  });
});

describe('indicadores de entregas', () => {
  it('soma entregas de pedidos e avulsas e mescla o gráfico diário', () => {
    const result = summarizeDeliveries(
      [{ _id: '2026-12-01', count: 2 }],
      [
        { _id: '2026-12-01', count: 1 },
        { _id: '2026-12-02', count: 1 },
      ],
      1,
      2,
      3,
      1,
    );
    expect(result).toEqual({
      completed: 4,
      canceled: 3,
      active: 4,
      daily: [
        { date: '2026-12-01', completed: 3 },
        { date: '2026-12-02', completed: 1 },
      ],
    });
  });

  it('devolve listas vazias quando não há entregas no período', () => {
    expect(summarizeDeliveries([], [], 0, 0, 0, 0)).toEqual({
      completed: 0,
      canceled: 0,
      active: 0,
      daily: [],
    });
  });
});
