import { describe, expect, it } from 'vitest';
import {
  businessDateOnly,
  businessDayEnd,
  businessDayStart,
  formatPeriodLabel,
  parseKnowledgePeriod,
  todayInBusinessTimeZone,
} from '../../src/services/knowledgePeriod.js';

describe('período da análise no fuso de negócio', () => {
  it('calcula início e fim do dia em Campo Grande', () => {
    expect(businessDayStart('2026-12-04', 'America/Campo_Grande').toISOString()).toBe(
      '2026-12-04T04:00:00.000Z',
    );
    expect(businessDayEnd('2026-12-04', 'America/Campo_Grande').toISOString()).toBe(
      '2026-12-05T03:59:59.999Z',
    );
    expect(businessDateOnly(new Date('2026-12-05T02:00:00.000Z'), 'America/Campo_Grande')).toBe(
      '2026-12-04',
    );
  });

  it('atravessa a mudança de horário de verão', () => {
    expect(businessDayStart('2026-03-08', 'America/New_York').toISOString()).toBe(
      '2026-03-08T05:00:00.000Z',
    );
    expect(businessDayEnd('2026-03-08', 'America/New_York').toISOString()).toBe(
      '2026-03-09T03:59:59.999Z',
    );
  });

  it('valida o período e devolve os instantes', () => {
    const now = new Date('2026-12-04T15:00:00.000Z');
    expect(todayInBusinessTimeZone('America/Campo_Grande', now)).toBe('2026-12-04');
    const period = parseKnowledgePeriod('2026-11-04', '2026-12-04', 'America/Campo_Grande', now);
    expect(period.from.toISOString()).toBe('2026-11-04T04:00:00.000Z');
    expect(period.to.toISOString()).toBe('2026-12-05T03:59:59.999Z');
    expect(formatPeriodLabel(period.fromDate, period.toDate)).toBe('04/11/2026 a 04/12/2026');
  });

  it('rejeita datas inválidas, invertidas e futuras', () => {
    const now = new Date('2026-12-04T15:00:00.000Z');
    expect(() =>
      parseKnowledgePeriod('2026-02-30', '2026-12-04', 'America/Campo_Grande', now),
    ).toThrow('Informe o período inicial e final');
    expect(() =>
      parseKnowledgePeriod('2026-12-05', '2026-12-04', 'America/Campo_Grande', now),
    ).toThrow('A data inicial precisa ser anterior');
    expect(() =>
      parseKnowledgePeriod('2026-12-04', '2026-12-05', 'America/Campo_Grande', now),
    ).toThrow('A data final não pode estar no futuro');
  });
});
