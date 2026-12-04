export function withAutomaticFooter(message: string, footer?: string | null) {
  const body = message.trim();
  const signature = footer?.trim() || '';
  if (!body || !signature || body.endsWith(signature)) return body;
  return `${body}\n\n${signature}`;
}
