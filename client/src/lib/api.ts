import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, {
    credentials: 'include',
    ...options,
    headers,
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const errData = await res.json();
      msg = errData.error || msg;
      const err: any = new Error(msg);
      err.data = errData;
      err.status = res.status;
      throw err;
    } catch (e: any) {
      if (e.data) throw e;
      throw new Error(msg);
    }
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export function formatPKR(amount: number | string | null | undefined, currency = 'PKR'): string {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return `${currency} 0`;
  const hasDecimals = Math.abs(num % 1) > 0.001;
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  return `${currency} ${formatted}`;
}

export function formatSignedPKR(amount: number, currency = 'PKR'): string {
  if (amount < 0) return `-${formatPKR(Math.abs(amount), currency)}`;
  return `+${formatPKR(amount, currency)}`;
}

export function playScannerBeep(success = true): void {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = success ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(success ? 1850 : 320, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (success ? 0.09 : 0.2));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.1 : 0.22));
  } catch {
    // ignore audio block errors
  }
}

export function encodeCipher(costPrice: number, cipherMap?: Record<string, string>): string {
  const map = cipherMap || {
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
  if (!Number.isFinite(costPrice) || costPrice <= 0) return '';
  return String(Math.round(costPrice))
    .split('')
    .map((d) => map[d] ?? d)
    .join('');
}

export function exportTablePDF(options: {
  title: string;
  subtitle?: string;
  shopName?: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  filename: string;
  summaryLine?: string;
}): void {
  const doc = new jsPDF({ orientation: options.columns.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(options.shopName || 'Five Star Electronics Plus', 40, 42);

  doc.setFontSize(12);
  doc.setTextColor(79, 70, 229);
  doc.text(options.title, 40, 62);

  if (options.subtitle) {
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(options.subtitle, 40, 77);
  }

  autoTable(doc, {
    startY: options.subtitle ? 90 : 76,
    head: [options.columns],
    body: options.rows,
    styles: { fontSize: 8, cellPadding: 5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 120;
  if (options.summaryLine) {
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(options.summaryLine, 40, finalY + 22);
  }

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `CONFIDENTIAL & PROPRIETARY — ${options.shopName || 'POS & Inventory OS'} · Generated ${new Date().toLocaleString()}`,
    40,
    doc.internal.pageSize.getHeight() - 24
  );

  doc.save(options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`);
}

export function getDateRangePreset(preset: string): { startDate: string; endDate: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const today = fmt(now);

  if (preset === 'Today') return { startDate: today, endDate: today };
  if (preset === 'Yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const ys = fmt(y);
    return { startDate: ys, endDate: ys };
  }
  if (preset === 'Last 7 Days' || preset === 'This Week') {
    const w = new Date(now);
    w.setDate(w.getDate() - 6);
    return { startDate: fmt(w), endDate: today };
  }
  if (preset === 'This Month') {
    return { startDate: `${today.slice(0, 7)}-01`, endDate: today };
  }
  if (preset === 'Last Month') {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return { startDate: fmt(first), endDate: fmt(last) };
  }
  if (preset === 'This Year') {
    return { startDate: `${today.slice(0, 4)}-01-01`, endDate: today };
  }
  return { startDate: '', endDate: '' };
}
