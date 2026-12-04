// TAP-02 tools: the TapeOut netlist format (github.com/TapeOutProtocol/TAPs, TAP-02).
//
// Only NAND records are handled here, which is all Shroud's rulebook chips use.
// A NAND record is 7 bytes: 0x00, then two 24-bit big-endian signal indices.
// Signals: 0 = constant 0, 1 = constant 1, 2.. = inputs, then one per gate.
// The outputs are the last nOut signals. Pins are packed least significant bit first.

export type Gate = { a: number; b: number };

export const MAX_IN = 16;
export const MAX_GATES = 128;
export const MAX_OUT = 8;

const NAND = 0x00;

/** Encode gates as TAP-02 netlist bytes. */
export function encodeNetlist(gates: Gate[]): Uint8Array {
  const out = new Uint8Array(gates.length * 7);
  gates.forEach((g, i) => {
    const o = i * 7;
    out[o] = NAND;
    out[o + 1] = (g.a >>> 16) & 0xff;
    out[o + 2] = (g.a >>> 8) & 0xff;
    out[o + 3] = g.a & 0xff;
    out[o + 4] = (g.b >>> 16) & 0xff;
    out[o + 5] = (g.b >>> 8) & 0xff;
    out[o + 6] = g.b & 0xff;
  });
  return out;
}

/** Decode a NAND-only netlist. Throws if it contains any other record. */
export function decodeNetlist(netlist: Uint8Array): Gate[] {
  if (netlist.length % 7 !== 0) throw new Error('netlist is not a whole number of NAND records');
  const gates: Gate[] = [];
  for (let o = 0; o < netlist.length; o += 7) {
    if (netlist[o] !== NAND) throw new Error(`record at byte ${o} is not a NAND (opcode 0x${netlist[o].toString(16)})`);
    gates.push({
      a: (netlist[o + 1] << 16) | (netlist[o + 2] << 8) | netlist[o + 3],
      b: (netlist[o + 4] << 16) | (netlist[o + 5] << 8) | netlist[o + 6],
    });
  }
  return gates;
}

/** Check TAP-02 well-formedness for a NAND-only circuit. */
export function checkWellFormed(gates: Gate[], nIn: number, nOut: number): void {
  if (nOut < 1 || nOut > gates.length) throw new Error('nOut must be between 1 and the gate count');
  gates.forEach((g, i) => {
    const limit = 2 + nIn + i;
    if (g.a >= limit || g.b >= limit) throw new Error(`gate ${i} reads a signal that does not exist yet`);
  });
}

/** Evaluate a NAND-only circuit. `inputs` and the result are arrays of 0 or 1. */
export function evaluate(gates: Gate[], nIn: number, nOut: number, inputs: number[]): number[] {
  if (inputs.length !== nIn) throw new Error(`expected ${nIn} inputs, got ${inputs.length}`);
  const s: number[] = [0, 1, ...inputs];
  for (const g of gates) s.push(1 - (s[g.a] & s[g.b]));
  return s.slice(s.length - nOut);
}

/** Pack bits least significant bit first into a number (as a bigint). */
export function packBits(bits: number[]): bigint {
  let v = 0n;
  bits.forEach((b, i) => {
    if (b) v |= 1n << BigInt(i);
  });
  return v;
}

/** Unpack `n` bits, least significant bit first. */
export function unpackBits(v: bigint, n: number): number[] {
  return Array.from({ length: n }, (_, i) => Number((v >> BigInt(i)) & 1n));
}

/** Pack bits into bytes the way TapeOut's `eval` expects its `inputs` argument. */
export function packPins(bits: number[]): Uint8Array {
  const out = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((b, i) => {
    if (b) out[i >> 3] |= 1 << (i & 7);
  });
  return out;
}

/** Gate words for the proof's public inputs: `a + b * 2^24`, zero padded to `max`. */
export function gateWords(gates: Gate[], max = MAX_GATES): bigint[] {
  if (gates.length > max) throw new Error(`circuit has ${gates.length} gates, the limit is ${max}`);
  const words = gates.map((g) => BigInt(g.a) + (BigInt(g.b) << 24n));
  while (words.length < max) words.push(0n);
  return words;
}

/**
 * A small builder for designing NAND circuits by hand.
 * Every method returns the index of the signal it produces.
 */
export class Builder {
  readonly nIn: number;
  readonly gates: Gate[] = [];
  static readonly ZERO = 0;
  static readonly ONE = 1;

  constructor(nIn: number) {
    this.nIn = nIn;
  }

  /** Signal index of input `i`. */
  input(i: number): number {
    if (i < 0 || i >= this.nIn) throw new Error(`no input ${i}`);
    return 2 + i;
  }

  nand(a: number, b: number): number {
    this.gates.push({ a, b });
    return 2 + this.nIn + this.gates.length - 1;
  }

  not(a: number): number {
    return this.nand(a, a);
  }

  and(a: number, b: number): number {
    return this.not(this.nand(a, b));
  }

  or(a: number, b: number): number {
    return this.nand(this.not(a), this.not(b));
  }

  /** a AND b AND c ... */
  all(...xs: number[]): number {
    return xs.reduce((acc, x) => this.and(acc, x));
  }

  /**
   * Finish the circuit so that `outs` are its outputs, in order.
   * TAP-02 outputs are the last signals. If `outs` are not already the last signals, each one
   * is copied to the end through two NOT gates.
   */
  finish(outs: number[]): { gates: Gate[]; nIn: number; nOut: number; netlist: Uint8Array } {
    const last = 2 + this.nIn + this.gates.length - 1;
    const alreadyLast = outs.every((o, i) => o === last - (outs.length - 1) + i);
    if (!alreadyLast) {
      const inverted = outs.map((o) => this.not(o));
      inverted.forEach((o) => this.not(o));
    }
    const gates = [...this.gates];
    checkWellFormed(gates, this.nIn, outs.length);
    return { gates, nIn: this.nIn, nOut: outs.length, netlist: encodeNetlist(gates) };
  }
}
