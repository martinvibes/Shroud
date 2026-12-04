import test from 'node:test';
import assert from 'node:assert/strict';
import { Builder, checkWellFormed, decodeNetlist, encodeNetlist, evaluate, gateWords, packBits, packPins, unpackBits } from '../src/tap02.ts';

// FAB-Genisis #65 on X Layer mainnet: a 2-of-3 majority in 6 NAND gates.
const MAJORITY = Uint8Array.from(
  '000000020000030000000200000400000003000004000000050000060000000800000800000009000007'.match(/../g)!.map((h) => parseInt(h, 16)),
);

test('decodes and re-encodes a real mainnet netlist byte for byte', () => {
  const gates = decodeNetlist(MAJORITY);
  assert.equal(gates.length, 6);
  assert.deepEqual(gates[0], { a: 2, b: 3 });
  assert.deepEqual(encodeNetlist(gates), MAJORITY);
});

test('evaluates the majority circuit on every input', () => {
  const gates = decodeNetlist(MAJORITY);
  checkWellFormed(gates, 3, 1);
  for (let v = 0; v < 8; v++) {
    const bits = unpackBits(BigInt(v), 3);
    const expected = bits[0] + bits[1] + bits[2] >= 2 ? 1 : 0;
    assert.deepEqual(evaluate(gates, 3, 1, bits), [expected], `input ${v}`);
  }
});

test('rejects records that are not NAND', () => {
  const bad = Uint8Array.from(MAJORITY);
  bad[7] = 0x01; // a LATCH opcode
  assert.throws(() => decodeNetlist(bad), /not a NAND/);
  assert.throws(() => decodeNetlist(MAJORITY.slice(0, 10)), /whole number/);
});

test('rejects a gate that reads a signal that does not exist yet', () => {
  assert.throws(() => checkWellFormed([{ a: 2, b: 5 }], 1, 1), /does not exist yet/);
});

test('packs pins least significant bit first', () => {
  assert.equal(packBits([1, 1, 0]), 3n);
  assert.deepEqual(unpackBits(6n, 3), [0, 1, 1]);
  assert.deepEqual(packPins([1, 0, 0, 0, 0, 0, 0, 0, 1]), Uint8Array.from([1, 1]));
});

test('gate words are a + b * 2^24, zero padded', () => {
  const words = gateWords([{ a: 2, b: 3 }], 4);
  assert.deepEqual(words, [2n + (3n << 24n), 0n, 0n, 0n]);
  assert.throws(() => gateWords(Array(5).fill({ a: 0, b: 0 }), 4), /limit is 4/);
});

test('the builder produces a well-formed circuit whose outputs are last', () => {
  const b = new Builder(3);
  const out = b.or(b.and(b.input(0), b.input(1)), b.input(2));
  const c = b.finish([out, b.input(0)]);
  assert.equal(c.nOut, 2);
  for (let v = 0; v < 8; v++) {
    const [x, y, z] = unpackBits(BigInt(v), 3);
    assert.deepEqual(evaluate(c.gates, 3, 2, [x, y, z]), [(x & y) | z, x], `input ${v}`);
  }
});
