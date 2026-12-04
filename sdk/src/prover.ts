// Proving with Noir and Barretenberg (UltraHonk, EVM target).
import { Noir } from '@noir-lang/noir_js';
import { Barretenberg, UltraHonkBackend } from '@aztec/bb.js';
import { fromBytes, toBytes32 } from './field.ts';

/** A compiled Noir program, as written by `scripts/build-circuits.ts`. */
export type CompiledCircuit = { bytecode: string; abi: unknown; noir_version?: string };

const EVM = { verifierTarget: 'evm' } as const;

let apiPromise: Promise<Barretenberg> | undefined;

/** One shared Barretenberg instance (it owns a pool of WASM threads). */
export function barretenberg(threads?: number): Promise<Barretenberg> {
  apiPromise ??= Barretenberg.new(threads ? { threads } : {});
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
