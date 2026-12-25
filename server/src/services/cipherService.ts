export const DEFAULT_CIPHER_MAP: Record<string, string> = {
  '0': 'Y',
  '1': 'D',
  '2': 'J',
  '3': 'V',
  '4': 'S',
  '5': 'T',
  '6': 'G',
  '7': 'K',
  '8': 'M',
  '9': 'W',
};

export function encodeCostCipher(
  costPrice: number,
  cipherMap: Record<string, string> = DEFAULT_CIPHER_MAP
): string {
  if (!Number.isFinite(costPrice) || costPrice <= 0) return '';
  const rounded = Math.round(costPrice);
  return String(rounded)
    .split('')
    .map((digit) => cipherMap[digit] ?? digit)
    .join('');
}

export function parseCipherMap(json: string | null | undefined): Record<string, string> {
  if (!json) return { ...DEFAULT_CIPHER_MAP };
  try {
    const parsed = JSON.parse(json) as Record<string, string>;
    return { ...DEFAULT_CIPHER_MAP, ...parsed };
  } catch {
    return { ...DEFAULT_CIPHER_MAP };
  }
}

export function maskAccountNumber(accountNumber: string, title?: string): string {
  const digits = String(accountNumber || '').replace(/\s+/g, '');
  const last4 = digits.slice(-4) || digits;
  return title ? `****${last4} (${title})` : `•••• •••• •••• ${last4}`;
}
