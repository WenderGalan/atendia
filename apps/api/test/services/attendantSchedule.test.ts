import { describe, it, expect } from 'vitest';
import {
  attendantScheduleSchema,
  emptyAttendantSchedule,
  isAttendantAvailable,
  isWithinAttendantSchedule,
} from '../../src/services/attendantSchedule.js';

const zone = 'America/Campo_Grande';
const at = (value: string) => new Date(value);
const weekly = () => emptyAttendantSchedule();

describe('agenda do atendente', () => {
  it('respeita começo inclusivo, fim exclusivo e o fuso da loja', () => {
    const days = weekly();
    days[1].intervals = [
      { start: '07:00', end: '12:00' },
      { start: '15:00', end: '20:00' },
    ];
    expect(isWithinAttendantSchedule(days, at('2026-12-07T11:00:00Z'), zone)).toBe(true); // Segunda, 07:00 local
    expect(isWithinAttendantSchedule(days, at('2026-12-07T16:00:00Z'), zone)).toBe(false); // 12:00 local
    expect(isWithinAttendantSchedule(days, at('2026-12-07T19:00:00Z'), zone)).toBe(true); // 15:00 local
    expect(isWithinAttendantSchedule(days, at('2026-12-08T00:00:00Z'), zone)).toBe(false); // 20:00 local
  });
  it('aceita intervalo noturno que atravessa a virada da semana', () => {
    const days = weekly();
    days[6].intervals = [{ start: '20:00', end: '02:00' }];
    expect(isWithinAttendantSchedule(days, at('2026-12-06T04:30:00Z'), zone)).toBe(true); // Domingo, 00:30 local
    expect(isWithinAttendantSchedule(days, at('2026-12-06T06:00:00Z'), zone)).toBe(false); // Domingo, 02:00 local
  });
  it('usa a chave manual quando a agenda está desligada', () => {
    const days = weekly();
    expect(
      isAttendantAvailable(
        { attendantAvailable: true, attendantScheduleEnabled: false, attendantSchedule: days },
        at('2026-12-07T16:00:00Z'),
        zone,
      ),
    ).toBe(true);
    expect(
      isAttendantAvailable(
        { attendantAvailable: false, attendantScheduleEnabled: false, attendantSchedule: days },
        at('2026-12-07T16:00:00Z'),
        zone,
      ),
    ).toBe(false);
    expect(
      isAttendantAvailable(
        { attendantAvailable: true, attendantScheduleEnabled: true, attendantSchedule: days },
        at('2026-12-07T16:00:00Z'),
        zone,
      ),
    ).toBe(false);
  });
  it('rejeita intervalos sobrepostos, inclusive entre sábado e domingo', () => {
    const sameDay = weekly();
    sameDay[1].intervals = [
      { start: '07:00', end: '12:00' },
      { start: '11:00', end: '18:00' },
    ];
    expect(attendantScheduleSchema.safeParse(sameDay).success).toBe(false);
    const weekend = weekly();
    weekend[6].intervals = [{ start: '20:00', end: '02:00' }];
    weekend[0].intervals = [{ start: '01:00', end: '04:00' }];
    expect(attendantScheduleSchema.safeParse(weekend).success).toBe(false);
    weekend[0].intervals = [{ start: '02:00', end: '04:00' }];
    expect(attendantScheduleSchema.safeParse(weekend).success).toBe(true);
  });
});
