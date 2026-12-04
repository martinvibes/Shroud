// Shroud's default rulebook, as a TapeOut circuit.
//
// Eight yes/no facts go in. One answer comes out: ALLOW.
//
//   ALLOW = not PAUSED and not SENDER_FROZEN and not OVER_DAILY
//           and (not OVER_T1 or (SENDER_VERIFIED and TRAVEL_MEMO))
//           and (not OVER_T2 or RECIPIENT_VERIFIED)
//
// In words: small payments are free to move. Above the first threshold the sender must be
// verified and must attach a memo for the auditor (the travel rule). Above the second threshold
// the recipient must be verified too. Nothing moves while the pool is paused, from a frozen
// account, or past the daily limit.
import { Builder, evaluate, unpackBits } from './tap02.ts';

export const PINS = ['OVER_T1', 'OVER_T2', 'SENDER_VERIFIED', 'RECIPIENT_VERIFIED', 'TRAVEL_MEMO', 'SENDER_FROZEN', 'PAUSED', 'OVER_DAILY'] as const;
export type Pin = (typeof PINS)[number];
export type Facts = Record<Pin, boolean>;

/** The rule, stated directly. The circuit is checked against this on all 256 inputs. */
export function allow(f: Facts): boolean {
  return (
    !f.PAUSED &&
    !f.SENDER_FROZEN &&
    !f.OVER_DAILY &&
    (!f.OVER_T1 || (f.SENDER_VERIFIED && f.TRAVEL_MEMO)) &&
    (!f.OVER_T2 || f.RECIPIENT_VERIFIED)
  );
}

/** Build the rulebook circuit. */
export function buildRulebook() {
  const b = new Builder(PINS.length);
  const pin = (name: Pin) => b.input(PINS.indexOf(name));
  const notPaused = b.not(pin('PAUSED'));
  const notFrozen = b.not(pin('SENDER_FROZEN'));
  const underDaily = b.not(pin('OVER_DAILY'));
  // not A or B  ==  NAND(A, not B)
  const travelRule = b.nand(pin('OVER_T1'), b.nand(pin('SENDER_VERIFIED'), pin('TRAVEL_MEMO')));
  const bigPayment = b.nand(pin('OVER_T2'), b.not(pin('RECIPIENT_VERIFIED')));
  return b.finish([b.all(notPaused, notFrozen, underDaily, travelRule, bigPayment)]);
}

export function factsFromBits(bits: number[]): Facts {
  return Object.fromEntries(PINS.map((p, i) => [p, bits[i] === 1])) as Facts;
}

export function bitsFromFacts(f: Facts): number[] {
  return PINS.map((p) => (f[p] ? 1 : 0));
}

/** Every one of the 256 cases, with the circuit's answer. */
export function truthTable(circuit = buildRulebook()): { facts: Facts; allow: boolean }[] {
  return Array.from({ length: 1 << PINS.length }, (_, v) => {
    const bits = unpackBits(BigInt(v), PINS.length);
    return { facts: factsFromBits(bits), allow: evaluate(circuit.gates, circuit.nIn, circuit.nOut, bits)[0] === 1 };
  });
}

/** In plain words, why the rulebook refuses these facts. Empty if it allows them. */
export function reasons(f: Facts): string[] {
  const why: string[] = [];
  if (f.PAUSED) why.push('The pool is paused.');
  if (f.SENDER_FROZEN) why.push('The sending account is frozen.');
  if (f.OVER_DAILY) why.push("This would take the sender past today's limit.");
  if (f.OVER_T1 && !f.SENDER_VERIFIED) why.push('Above the first threshold, the sender must be verified.');
  if (f.OVER_T1 && !f.TRAVEL_MEMO) why.push('Above the first threshold, a memo for the auditor is required.');
  if (f.OVER_T2 && !f.RECIPIENT_VERIFIED) why.push('Above the second threshold, the recipient must be verified.');
  return why;
}
