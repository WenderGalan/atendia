export function renderOrderCanceledMessage(template: string, reason: string) {
  const text = template.trim();
  if (!text) return '';
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    return text
      .split(/\r?\n/)
      .filter((line) => !/\{\{\s*motivo\s*\}\}/i.test(line))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return text.replace(/\{\{\s*motivo\s*\}\}/gi, () => trimmedReason).trim();
}
