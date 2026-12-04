export function formatBusinessDate(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);
}
export function asksCurrentDate(question: string) {
  const normalized = question
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /\b(data atual|data de hoje|dia da semana|que dia|qual dia|hoje.{0,30}\b(dia|data)\b|\b(dia|data)\b.{0,30}hoje)\b/.test(
    normalized,
  );
}
export function dateOnlyReply(question: string, date: string) {
  return `Hoje é ${date}.${
    /\b(abert|funcion|horario|atendiment)/.test(
      question
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase(),
    )
      ? ' Não consigo confirmar se estamos abertos sem informação sobre o horário de funcionamento.'
      : ''
  }`;
}
