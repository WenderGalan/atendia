export type AttendantInterval = { start: string; end: string };

export type AttendantDay = { day: number; intervals: AttendantInterval[] };

export const attendantDayNames = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

export const orderedAttendantDays = [1, 2, 3, 4, 5, 6, 0];

export const emptyAttendantSchedule = (): AttendantDay[] =>
  orderedAttendantDays.map((day) => ({ day, intervals: [] }));

export function normalizeAttendantSchedule(value: unknown): AttendantDay[] {
  const days = Array.isArray(value) ? value : [];
  return emptyAttendantSchedule().map((item) => {
    const saved = days.find((day) => day?.day === item.day);
    return {
      day: item.day,
      intervals: Array.isArray(saved?.intervals)
        ? saved.intervals.map((slot: any) => ({
            start: String(slot.start || ''),
            end: String(slot.end || ''),
          }))
        : [],
    };
  });
}

export function validateAttendantSchedule(days: AttendantDay[], enabled: boolean): string {
  if (days.length !== 7 || new Set(days.map((day) => day.day)).size !== 7)
    return 'Informe todos os dias da semana.';
  const periods: { start: number; end: number }[] = [];
  for (const day of days) {
    if (day.intervals.length > 4)
      return `Use no máximo quatro intervalos em ${attendantDayNames[day.day]}.`;
    for (const slot of day.intervals) {
      if (
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(slot.start) ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(slot.end)
      )
        return `Confira os horários de ${attendantDayNames[day.day]}.`;
      const minutes = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
      if (slot.start === slot.end)
        return `O início e o fim devem ser diferentes em ${attendantDayNames[day.day]}.`;
      const start = day.day * 1440 + minutes(slot.start);
      let end = day.day * 1440 + minutes(slot.end);
      if (end < start) end += 1440;
      periods.push({ start, end });
    }
  }
  const repeated = [
    ...periods,
    ...periods.map((period) => ({ start: period.start + 10080, end: period.end + 10080 })),
  ];
  for (let i = 0; i < periods.length; i++)
    for (let j = i + 1; j < repeated.length; j++)
      if (periods[i].start < repeated[j].end && repeated[j].start < periods[i].end)
        return 'Há horários sobrepostos. Ajuste os intervalos antes de salvar.';
  if (enabled && !periods.length) return 'Adicione ao menos um intervalo de atendimento.';
  return '';
}
