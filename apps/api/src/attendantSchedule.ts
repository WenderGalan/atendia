import { z } from 'zod';

export const weekdayNames = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const;
export type AttendantInterval = { start: string; end: string };
export type AttendantDay = { day: number; intervals: AttendantInterval[] };
export const emptyAttendantSchedule = (): AttendantDay[] =>
  weekdayNames.map((_, day) => ({ day, intervals: [] }));

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use horários no formato HH:mm');
const intervalSchema = z
  .object({ start: clock, end: clock })
  .strict()
  .refine((value) => value.start !== value.end, {
    message: 'O início e o fim do intervalo devem ser diferentes',
  });
const daySchema = z
  .object({ day: z.number().int().min(0).max(6), intervals: z.array(intervalSchema).max(4) })
  .strict();
export const attendantScheduleSchema = z
  .array(daySchema)
  .length(7)
  .superRefine((days, ctx) => {
    const seen = new Set<number>();
    const periods: { start: number; end: number; day: number; index: number }[] = [];
    for (const [index, day] of days.entries()) {
      if (seen.has(day.day))
        ctx.addIssue({
          code: 'custom',
          message: 'Cada dia deve aparecer uma única vez',
          path: [index, 'day'],
        });
      seen.add(day.day);
      for (const [slot, interval] of day.intervals.entries()) {
        const start = day.day * 1440 + minutes(interval.start);
        let end = day.day * 1440 + minutes(interval.end);
        if (end <= start) end += 1440;
        periods.push({ start, end, day: index, index: slot });
      }
    }
    if (seen.size !== 7)
      ctx.addIssue({ code: 'custom', message: 'Informe os sete dias da semana' });
    // Repetir a semana permite detectar sobreposição entre sábado e domingo.
    const all = [
      ...periods,
      ...periods.map((p) => ({ ...p, start: p.start + 10080, end: p.end + 10080 })),
    ];
    for (let i = 0; i < periods.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const a = periods[i],
          b = all[j];
        if (a.start < b.end && b.start < a.end) {
          ctx.addIssue({
            code: 'custom',
            message: 'Há intervalos de atendimento sobrepostos',
            path: [b.day, 'intervals', b.index],
          });
          return;
        }
      }
  });

function minutes(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}
const weekdayIndex: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};
export function isWithinAttendantSchedule(schedule: AttendantDay[], now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value || '';
  const day = weekdayIndex[value('weekday')],
    at = Number(value('hour')) * 60 + Number(value('minute'));
  if (day === undefined) return false;
  const today = schedule.find((item) => item.day === day);
  if (
    today?.intervals.some(({ start, end }) => {
      const first = minutes(start),
        last = minutes(end);
      return at >= first && (last > first ? at < last : true);
    })
  )
    return true;
  const previous = schedule.find((item) => item.day === (day + 6) % 7);
  return !!previous?.intervals.some(
    ({ start, end }) => minutes(end) < minutes(start) && at < minutes(end),
  );
}

export function isAttendantAvailable(
  settings: {
    attendantAvailable: boolean;
    attendantScheduleEnabled?: boolean;
    attendantSchedule?: AttendantDay[];
  },
  now: Date,
  timeZone: string,
) {
  if (!settings.attendantAvailable) return false;
  if (!settings.attendantScheduleEnabled) return true;
  return isWithinAttendantSchedule(settings.attendantSchedule || [], now, timeZone);
}
