/** Normalize PH mobile to digits (09xxxxxxxxx or +639...) */
export function normalizePhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('63') && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith('9') && digits.length === 10) return `0${digits}`;
  return digits;
}

export function isValidPhone(input: string): boolean {
  const n = normalizePhone(input);
  return /^09\d{9}$/.test(n);
}

export function formatPhoneDisplay(input: string): string {
  const n = normalizePhone(input);
  if (n.length === 11 && n.startsWith('09')) {
    return `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`;
  }
  return input;
}
