// Proving with Noir and Barretenberg (UltraHonk, EVM target).
import { Noir } from '@noir-lang/noir_js';
import { Barretenberg, UltraHonkBackend } from '@aztec/bb.js';
import { fromBytes, toBytes32 } from './field.ts';

/** A compiled Noir program, as written by `scripts/build-circuits.ts`. */
export type CompiledCircuit = { bytecode: string; abi: unknown; noir_version?: string };

const EVM = { verifierTarget: 'evm' } as const;

/** The proving reference string: compressed G1 points (32 bytes each) and the G2 point. */
export type ReferenceString = { g1: Uint8Array; g2: Uint8Array };

let apiPromise: Promise<Barretenberg> | undefined;
let referenceString: (() => Promise<ReferenceString>) | undefined;

/**
 * Supply the proving reference string yourself. Without this, Barretenberg downloads a much
 * larger one from Aztec's servers the first time it starts in a browser. Call it before the
 * first proof. `scripts/fetch-crs.ts` fetches the points Shroud's circuits need.
 */
export function useReferenceString(load: () => Promise<ReferenceString>): void {
  referenceString = load;
}

async function start(threads?: number): Promise<Barretenberg> {
  const options = threads ? { threads } : {};
  const load = referenceString;
  if (!load) return Barretenberg.new(options);
  // Start the prover and fetch the points side by side.
  const [api, crs] = await Promise.all([Barretenberg.new({ ...options, skipSrsInit: true }), load()]);
  await api.srsInitSrs({ pointsBuf: crs.g1, numPoints: crs.g1.length / 64, g2Point: crs.g2 });
  return api;
}

/** One shared Barretenberg instance (it owns a pool of WASM threads). */
export function barretenberg(threads?: number): Promise<Barretenberg> {
  apiPromise ??= start(threads);
  return apiPromise;
}

export async function shutdown(): Promise<void> {
  if (apiPromise) await (await apiPromise).destroy();
  apiPromise = undefined;
}

export type Proof = { proof: Uint8Array; publicInputs: string[] };

/** Run the circuit on `inputs` and produce a proof an EVM verifier accepts. */
export async function prove(circuit: CompiledCircuit, inputs: Record<string, unknown>): Promise<Proof> {
  const { witness } = await new Noir(circuit as never).execute(inputs as never);
  const backend = new UltraHonkBackend(circuit.bytecode, await barretenberg());
  return backend.generateProof(witness, EVM);
}

export async function verify(circuit: CompiledCircuit, proof: Proof): Promise<boolean> {
  const backend = new UltraHonkBackend(circuit.bytecode, await barretenberg());
  return backend.verifyProof(proof, EVM);
}

/** The Solidity verifier source for this circuit. */
export async function solidityVerifier(circuit: CompiledCircuit): Promise<string> {
  const backend = new UltraHonkBackend(circuit.bytecode, await barretenberg());
  const vk = await backend.getVerificationKey(EVM);
  return backend.getSolidityVerifier(vk, EVM);
}

/** Poseidon2 hash, matching `shroud_lib::poseidon2::hash` in the circuits. */
export async function poseidon2(inputs: bigint[]): Promise<bigint> {
  const api = await barretenberg();
  const { hash } = await api.poseidon2Hash({ inputs: inputs.map(toBytes32) });
  return fromBytes(hash);
}
