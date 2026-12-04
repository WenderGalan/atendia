const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_DATE = '2000-01-01';

type DateParts = { year: number; month: number; day: number };

function dateParts(value: string): DateParts | null {
  const match = DATE_ONLY.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  )
    return null;
  return { year, month, day };
}

function dateOnlyFromParts({ year, month, day }: DateParts) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(
    2,
    '0',
  )}`;
}

function timeZoneOffsetMs(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const values: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  const wallClock = Date.UTC(
    values.year,
    values.month - 1,
    values.day,
    values.hour,
    values.minute,
    values.second,
  );
  const utcSeconds = Math.floor(instant.getTime() / 1000) * 1000;
  return wallClock - utcSeconds;
}

/** Início do dia `dateOnly` no fuso informado. */
export function businessDayStart(dateOnly: string, timeZone: string) {
  const parsed = dateParts(dateOnly);
  if (!parsed) throw new Error('Data inválida');
  const naive = Date.UTC(parsed.year, parsed.month - 1, parsed.day);
  let instant = naive - timeZoneOffsetMs(new Date(naive), timeZone);
  // Recalcula uma vez para atravessar mudanças de horário de verão.
  instant = naive - timeZoneOffsetMs(new Date(instant), timeZone);
  return new Date(instant);
}

/** Fim do dia `dateOnly` (23:59:59.999) no fuso informado. */
export function businessDayEnd(dateOnly: string, timeZone: string) {
  const parsed = dateParts(dateOnly);
  if (!parsed) throw new Error('Data inválida');
  const next = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + 1));
  const nextDateOnly = dateOnlyFromParts({
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  });
  return new Date(businessDayStart(nextDateOnly, timeZone).getTime() - 1);
}

/** Data `YYYY-MM-DD` correspondente ao instante no fuso informado. */
export function businessDateOnly(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value;
  }
  return `${values.year}-${values.month}-${values.day}`;
}

export function todayInBusinessTimeZone(timeZone: string, now = new Date()) {
  return businessDateOnly(now, timeZone);
}

export function isDateOnly(value: unknown): value is string {
  return typeof value === 'string' && dateParts(value) !== null;
}

export type KnowledgePeriod = { from: Date; to: Date; fromDate: string; toDate: string };

/**
 * Valida o período informado e devolve os instantes de início/fim no fuso de negócio.
 * Erros têm mensagem em português e statusCode 400 para o handler global da API.
 */
export function parseKnowledgePeriod(
  fromDate: unknown,
  toDate: unknown,
  timeZone: string,
  now = new Date(),
): KnowledgePeriod {
  const invalid = (message: string) => Object.assign(new Error(message), { statusCode: 400 });
  if (!isDateOnly(fromDate) || !isDateOnly(toDate))
    throw invalid('Informe o período inicial e final para analisar as conversas.');
  if (fromDate < MIN_DATE) throw invalid('A data inicial deve ser a partir de 01/01/2000.');
  const today = todayInBusinessTimeZone(timeZone, now);
  if (toDate > today) throw invalid('A data final não pode estar no futuro.');
  if (fromDate > toDate) throw invalid('A data inicial precisa ser anterior à data final.');
  return {
    from: businessDayStart(fromDate, timeZone),
    to: businessDayEnd(toDate, timeZone),
    fromDate,
    toDate,
  };
}

export function formatPeriodLabel(fromDate: string, toDate: string) {
  const format = (value: string) => {
    const parts = dateParts(value);
    return parts
      ? `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}`
      : value;
  };
  return `${format(fromDate)} a ${format(toDate)}`;
}
