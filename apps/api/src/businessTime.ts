import { asksCurrentDate, formatBusinessDate } from './businessDate.js';
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function formatBusinessTime(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

export function asksCurrentTime(question: string) {
  return /\b(que horas sao|que hora e|hora atual|horario agora|horas agora|sao que horas)\b/.test(
    normalize(question),
  );
}

export function asksOpenNow(question: string) {
  const text = normalize(question);
  return (
    /\b(abert|fechad|funcion|atend|expediente)/.test(text) &&
    /\b(agora|hoje|neste momento|que horas sao|hora atual)\b/.test(text)
  );
}

export function isBusinessHoursTopic(topic: {
  title: string;
  answer: string;
  alternativeQuestions?: string[];
  keywords?: string[];
}) {
  const labels = normalize(
    [topic.title, ...(topic.alternativeQuestions || []), ...(topic.keywords || [])].join(' '),
  );
  const answer = normalize(topic.answer);
  return (
    /\b(funcionamento|expediente|abertura|fechamento|horarios? (da loja|do mercado|de funcionamento)|aberto|fechado)/.test(
      labels,
    ) || /\b(loja|mercado)\b.{0,80}\b(funcion|abre|fecha|abert)/.test(answer)
  );
}

export function hasBusinessHoursEvidence(answer: string) {
  const text = normalize(answer);
  return /\b(\d{1,2}(?::\d{2}|h\d{0,2})|24\s*horas|fechado hoje|aberto hoje)\b/.test(text);
}

type Period = { start: number; end: number; label: string };
export function parseCustomerHours(question: string): Period[] | null {
  const text = normalize(question);
  if (
    /\b(amanha|ontem|feriado|dias uteis|dia util|fim de semana|exceto|somente|apenas|suspenso|especial|temporario|excepcao|recesso|ferias)\b/.test(
      text,
    ) ||
    /\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/.test(text) ||
    /\bhoje\s+fechad|\bfechad[oa]s?\s+(aos|as|nos|em|por|hoje)\b/.test(text)
  )
    return null;
  const matches = [
    ...text.matchAll(
      /\b(\d{1,2})(?::(\d{2})|h(\d{0,2}))\s*(?:as?|ate|-)\s*(\d{1,2})(?::(\d{2})|h(\d{0,2}))\b/g,
    ),
  ];
  if (!matches.length || matches.length > 4) return null;
  const periods = matches.map((match) => {
    const startHour = Number(match[1]),
      startMinute = Number(match[2] || match[3] || 0);
    const endHour = Number(match[4]),
      endMinute = Number(match[5] || match[6] || 0);
    if (
      startHour > 23 ||
      endHour > 24 ||
      startMinute > 59 ||
      endMinute > 59 ||
      (endHour === 24 && endMinute !== 0)
    )
      return null;
    const start = startHour * 60 + startMinute,
      end = endHour * 60 + endMinute;
    if (end <= start) return null;
    return {
      start,
      end,
      label: `${String(startHour).padStart(2, '0')}:${String(startMinute).padStart(2, '0')}–${String(endHour).padStart(2, '0')}:${String(endMinute).padStart(2, '0')}`,
    };
  });
  if (periods.some((period) => period === null)) return null;
  const valid = periods as Period[];
  const sorted = [...valid].sort((a, b) => a.start - b.start);
  if (sorted.some((period, index) => index > 0 && period.start < sorted[index - 1].end))
    return null;
  return valid;
}

function clockSentence(question: string, now: Date, timeZone: string) {
  const date = asksCurrentDate(question) ? `Hoje é ${formatBusinessDate(now, timeZone)}. ` : '';
  return `${date}Agora são ${formatBusinessTime(now, timeZone)} no horário da loja.`;
}
function isWithin(periods: Period[], time: string) {
  const [hour, minute] = time.split(':').map(Number),
    current = hour * 60 + minute;
  return periods.some((period) => current >= period.start && current < period.end);
}
export function verifiedHoursReply(
  question: string,
  schedule: string,
  now: Date,
  timeZone: string,
) {
  const periods = parseCustomerHours(schedule);
  if (!periods) return null;
  const open = isWithin(periods, formatBusinessTime(now, timeZone));
  return `${clockSentence(question, now, timeZone)} Conforme o horário de funcionamento cadastrado (${periods.map((period) => period.label).join(' e ')}), estamos ${open ? 'abertos' : 'fechados'} neste momento.`;
}
export function currentTimeReply(
  question: string,
  now: Date,
  timeZone: string,
  scheduleText = question,
) {
  const opening = asksOpenNow(question);
  const prefix = clockSentence(question, now, timeZone);
  if (!opening) return prefix;
  const periods = parseCustomerHours(scheduleText);
  if (!periods)
    return `${prefix} Não tenho um horário de funcionamento cadastrado para confirmar se estamos abertos.`;
  const open = isWithin(periods, formatBusinessTime(now, timeZone));
  return `${prefix} Pelos horários que você informou (${periods.map((period) => period.label).join(' e ')}), o mercado estaria ${open ? 'aberto' : 'fechado'} neste momento. Não consigo confirmar se esses são os horários oficiais sem informação cadastrada.`;
}
