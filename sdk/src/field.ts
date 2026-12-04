// Helpers for BN254 scalar-field elements as used by Noir and Barretenberg.

/** The BN254 scalar field modulus. */
export const FR = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

export function mod(v: bigint): bigint {
  const r = v % FR;
  return r >= 0n ? r : r + FR;
}

/** 32-byte big-endian encoding. */
export function toBytes32(v: bigint): Uint8Array {
  const out = new Uint8Array(32);
  let x = mod(v);
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(x & 0xffn);
    x >>= 8n;
  }
  return out;
}

export function fromBytes(b: Uint8Array): bigint {
  let v = 0n;
  for (const x of b) v = (v << 8n) | BigInt(x);
  return v;
}

export function toHex32(v: bigint): `0x${string}` {
  return `0x${mod(v).toString(16).padStart(64, '0')}`;
}

/** A random field element. */
export function randomField(): bigint {
  const b = new Uint8Array(40);
  crypto.getRandomValues(b);
  return mod(fromBytes(b));
}
