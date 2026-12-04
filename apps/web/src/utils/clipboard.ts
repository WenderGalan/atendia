/**
 * Copia texto para a área de transferência com fallback para navegadores
 * antigos ou páginas servidas sem HTTPS, onde `navigator.clipboard` não existe.
 */
export async function copyText(value: unknown): Promise<boolean> {
  const text = String(value ?? '').trim();
  if (!text) return false;

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Tenta o fallback abaixo.
  }

  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.top = '-1000px';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    field.setSelectionRange(0, field.value.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(field);
    return copied;
  } catch {
    return false;
  }
}
