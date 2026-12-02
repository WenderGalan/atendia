import { describe, expect, it } from 'vitest';
import { summarizeAnalytics } from '../src/analytics.js';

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
