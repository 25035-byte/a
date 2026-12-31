/** Mauritanian numbers: 8 digits starting with 2, 3 or 4, with or without +222. Returns the 8 digits, or null. */
export function phone(raw: string): string | null {
  const d = digits(raw).replace(/^(00)?222(?=\d{8}$)/, '');
  return /^[234]\d{7}$/.test(d) ? d : null;
}
export const digits = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/\D/g, '');
