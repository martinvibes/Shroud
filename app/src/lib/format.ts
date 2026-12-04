// Formatting money, addresses, dates and memos.
import type { Address } from 'viem';

/** Stablecoins on X Layer use 6 decimals. */
export const DECIMALS = 6;
const UNIT = 10n ** BigInt(DECIMALS);

/** 1234567890n -> "1,234.56". Rounds down, so a balance is never overstated. */
export function money(v: bigint): string {
  const whole = v / UNIT;
  const cents = ((v % UNIT) * 100n) / UNIT;
  return whole.toLocaleString('en-US') + '.' + cents.toString().padStart(2, '0');
}

/** "12.5" -> 12500000n. Returns undefined for anything that is not a plain positive amount. */
export function parseMoney(text: string): bigint | undefined {
  const t = text.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{0,6})?$/.test(t)) return undefined;
  const [whole, frac = ''] = t.split('.');
  const v = BigInt(whole) * UNIT + BigInt(frac.padEnd(DECIMALS, '0'));
  return v > 0n ? v : undefined;
}

export function shortAddress(a: Address | string): string {
  return a.slice(0, 6) + '…' + a.slice(-4);
}

export function isAddress(text: string): text is Address {
  return /^0x[0-9a-fA-F]{40}$/.test(text.trim());
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export function when(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return DAY.format(d) + ', ' + TIME.format(d);
}

/** A memo is up to 31 bytes of text, carried as one field element. */
export const MEMO_BYTES = 31;

export function memoToField(text: string): bigint {
  const bytes = new TextEncoder().encode(text.trim());
  if (bytes.length > MEMO_BYTES) throw new Error('The memo is too long.');
  let v = 0n;
  for (const b of bytes) v = (v << 8n) | BigInt(b);
  return v;
}

export function memoLength(text: string): number {
  return new TextEncoder().encode(text.trim()).length;
}

export function fieldToMemo(v: bigint): string {
  if (v === 0n) return '';
  const bytes: number[] = [];
  for (let x = v; x > 0n; x >>= 8n) bytes.unshift(Number(x & 0xffn));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes));
  } catch {
    return '0x' + v.toString(16);
  }
}
