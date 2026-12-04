// zkEval: prove that a TapeOut chip produced some outputs on inputs that stay hidden.
import { MAX_IN, decodeNetlist, evaluate, gateWords, packBits } from './tap02.ts';
import { toHex32 } from './field.ts';
import { poseidon2, prove, type CompiledCircuit, type Proof } from './prover.ts';

export type ChipShape = { nIn: number; nOut: number; netlist: Uint8Array };

export type ZkEvalResult = { proof: Proof; inputCommitment: bigint; outputs: bigint };

/** Prove `chip(inputs) = outputs` without revealing `inputs`. */
export async function proveZkEval(circuit: CompiledCircuit, chip: ChipShape, inputs: number[], salt: bigint): Promise<ZkEvalResult> {
  const gates = decodeNetlist(chip.netlist);
  const padded = [...inputs, ...Array(MAX_IN - inputs.length).fill(0)];
  const inputCommitment = await poseidon2([packBits(padded), salt]);
  const outputs = packBits(evaluate(gates, chip.nIn, chip.nOut, inputs));
  const proof = await prove(circuit, {
    inputs: padded.map((b) => b === 1),
    salt: toHex32(salt),
    input_commitment: toHex32(inputCommitment),
    n_in: chip.nIn,
    n_out: chip.nOut,
    g: gates.length,
    gates: gateWords(gates).map(toHex32),
  });
  return { proof, inputCommitment, outputs };
}
