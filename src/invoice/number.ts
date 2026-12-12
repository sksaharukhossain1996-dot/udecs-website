// Invoice numbering: UDS-<YYYYMMDD>/<serial>, one series per IST day, serial
// starting at 1. The serial is allocated by the order service inside a
// Firestore transaction on invoiceCounters/<YYYYMMDD>, then stored on the order
// document so a re-download always shows the same number. The browser never
// allocates a number: Firestore rules keep order writes server-only.
const IST_OFFSET_MINUTES = 330; // UTC+05:30, no DST

/** YYYYMMDD for the instant, in IST. */
export function istDayKey(date: Date | string | number = new Date()): string {
  const d = new Date(date);
  const shifted = new Date(d.getTime() + IST_OFFSET_MINUTES * 60000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

/**
 * UDS-<YYYYMMDD>/<serial>. The serial is 1-based and padded to two digits
 * (01, 02 ... 09, 10 ... 99); from 100 it grows naturally (100, 101 ...).
 */
export function formatInvoiceNumber(date: Date | string | number, serial: number): string {
  const n = Math.floor(Number(serial));
  if (!Number.isFinite(n) || n < 1) throw new Error('Invoice serial must be a positive whole number');
  const padded = n < 10 ? String(n).padStart(2, '0') : String(n);
  return 'UDS-' + istDayKey(date) + '/' + padded;
}

/** True when the value already looks like UDS-<YYYYMMDD>/<serial>. */
export function isInvoiceNumber(value: unknown): value is string {
  return typeof value === 'string' && /^UDS-\d{8}\/(0[1-9]|[1-9]\d|[1-9]\d{2,})$/.test(value);
}
