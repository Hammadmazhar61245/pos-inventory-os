import type { DatabaseSync } from 'node:sqlite';

export function nextSequence(
  db: DatabaseSync,
  key: string,
  prefix: string,
  options: { includeYear?: boolean; padLength?: number; year?: string } = {}
): string {
  const includeYear = options.includeYear ?? true;
  const padLength = options.padLength ?? 4;
  const yearPart = includeYear ? (options.year ?? String(new Date().getFullYear())) : '';
  const seqKey = includeYear ? `${key}:${yearPart}` : key;

  const existing = db
    .prepare('SELECT last_number FROM sequences WHERE seq_key = ?')
    .get(seqKey) as { last_number: number } | undefined;

  const nextNum = (existing?.last_number ?? 0) + 1;

  if (existing) {
    db.prepare('UPDATE sequences SET last_number = ? WHERE seq_key = ?').run(nextNum, seqKey);
  } else {
    db.prepare(
      'INSERT INTO sequences (seq_key, prefix, year_part, last_number, pad_length) VALUES (?, ?, ?, ?, ?)'
    ).run(seqKey, prefix, yearPart, nextNum, padLength);
  }

  const padded = String(nextNum).padStart(padLength, '0');
  return includeYear ? `${prefix}-${yearPart}-${padded}` : `${prefix}-${padded}`;
}

export function setSequenceFloor(
  db: DatabaseSync,
  key: string,
  prefix: string,
  floorNum: number,
  options: { includeYear?: boolean; padLength?: number; year?: string } = {}
): void {
  const includeYear = options.includeYear ?? true;
  const padLength = options.padLength ?? 4;
  const yearPart = includeYear ? (options.year ?? String(new Date().getFullYear())) : '';
  const seqKey = includeYear ? `${key}:${yearPart}` : key;

  const existing = db
    .prepare('SELECT last_number FROM sequences WHERE seq_key = ?')
    .get(seqKey) as { last_number: number } | undefined;

  const target = Math.max(existing?.last_number ?? 0, floorNum);
  if (existing) {
    db.prepare('UPDATE sequences SET last_number = ? WHERE seq_key = ?').run(target, seqKey);
  } else {
    db.prepare(
      'INSERT INTO sequences (seq_key, prefix, year_part, last_number, pad_length) VALUES (?, ?, ?, ?, ?)'
    ).run(seqKey, prefix, yearPart, target, padLength);
  }
}

export function extractTrailingNumber(code: string | null | undefined): number {
  if (!code) return 0;
  const match = String(code).match(/(\d+)\s*$/);
  return match ? Number.parseInt(match[1], 10) : 0;
}
