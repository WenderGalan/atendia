/** Formata a data/hora normalizada do pedido no fuso do atendimento. */
export function formatOrderScheduledFor(value?: string | Date | null, timeZone?: string | null) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const options = timeZone ? { timeZone } : {};
  const day = new Intl.DateTimeFormat('pt-BR', {
    ...options,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('pt-BR', {
    ...options,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return `${day} às ${time}`;
}
