// Keys and encryption on Grumpkin, mirroring `circuits/lib/src/enc.nr`.
import { hexToBytes, keccak256, type Hex } from 'viem';
import { FR, fromBytes, mod, toBytes32 } from './field.ts';
import { barretenberg, poseidon2 } from './prover.ts';

export type Point = [bigint, bigint];

/** The Grumpkin generator. */
const G = { x: toBytes32(1n), y: toBytes32(17631683881184975370165255887551781615748388533673675138860n) };

/** The message a wallet signs to derive its Shroud key. Changing it changes every key. */
export const KEY_MESSAGE =
  'Shroud key v1\n\nSign this message to unlock your Shroud account.\nIt is free and sends no transaction.\n\nOnly sign this on a Shroud site you trust: this signature controls your hidden balance.';

/**
 * The message a wallet signs to derive a pool's auditor key. The auditor is whoever can sign
 * this with the wallet that deployed the pool, so no key file has to be stored or shared.
 */
export const AUDITOR_MESSAGE =
  'Shroud auditor key v1\n\nSign this message to unlock the auditor view.\nIt is free and sends no transaction.\n\nThis signature can decrypt every payment amount in pools that use this auditor key. Never sign it for anyone else.';

/** Derive a secret key from a wallet signature over `KEY_MESSAGE` or `AUDITOR_MESSAGE`. */
export function secretFromSignature(signature: Hex): bigint {
  const sk = fromBytes(hexToBytes(keccak256(signature))) % FR;
  if (sk === 0n) throw new Error('degenerate key');
  return sk;
}

/** `secret * G`. */
export async function publicKey(secret: bigint): Promise<Point> {
  const api = await barretenberg();
  const { point } = await api.grumpkinMul({ point: G, scalar: toBytes32(secret) });
  return [fromBytes(point.x), fromBytes(point.y)];
}

/** The symmetric key shared between the holder of `secret` and the holder of `pk`. */
export async function sharedKey(secret: bigint, pk: Point): Promise<bigint> {
  const api = await barretenberg();
  const { point } = await api.grumpkinMul({ point: { x: toBytes32(pk[0]), y: toBytes32(pk[1]) }, scalar: toBytes32(secret) });
  return poseidon2([fromBytes(point.x), fromBytes(point.y)]);
}

export async function mask(key: bigint, index: number, message: bigint): Promise<bigint> {
  return mod(message + (await poseidon2([key, BigInt(index)])));
}

export async function unmask(key: bigint, index: number, ciphertext: bigint): Promise<bigint> {
  return mod(ciphertext - (await poseidon2([key, BigInt(index)])));
}

/** True if (x, y) is on Grumpkin: y^2 = x^3 - 17 over the BN254 scalar field. */
export function isOnCurve([x, y]: Point): boolean {
  return mod(y * y) === mod(x * x * x - 17n);
}

/** A secret derived from the account key, a purpose tag and a counter. Deterministic, so a wallet can rebuild its state. */
export function derive(secret: bigint, tag: number, counter: bigint): Promise<bigint> {
  return poseidon2([secret, BigInt(tag), counter]);
}
