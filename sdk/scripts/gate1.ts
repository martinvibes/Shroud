// Gate 1: run a real X Layer TapeOut chip inside a zero-knowledge proof.
//
// Reads the 2-of-3 majority circuit (FAB-Genisis #65) from X Layer mainnet, checks our evaluator
// against the real processor on every input, proves the chip's output on hidden inputs, and writes
// a fixture for the contract fork test.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toHex } from 'viem';
import { decodeNetlist, evaluate, unpackBits } from '../src/tap02.ts';
import { randomField, toHex32 } from '../src/field.ts';
import { evalOnChain, readChip, xlayerClient } from '../src/tapeout.ts';
import { shutdown, verify, type CompiledCircuit } from '../src/prover.ts';
import { proveZkEval } from '../src/zkeval.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PROCESSOR = '0x87BFCa3494Aa228fF589ab9B642143A5e8c8F9a6';
const CIRCUIT_ID = 65n;

const client = xlayerClient(process.env.XLAYER_RPC);
const chip = await readChip(client, PROCESSOR, CIRCUIT_ID);
const gates = decodeNetlist(chip.netlist);
console.log(`chip #${CIRCUIT_ID}: ${chip.nIn} inputs, ${chip.nOut} outputs, ${gates.length} NAND gates`);

for (let v = 0; v < 1 << chip.nIn; v++) {
  const inputs = unpackBits(BigInt(v), chip.nIn);
  const ours = evaluate(gates, chip.nIn, chip.nOut, inputs);
  const theirs = await evalOnChain(client, chip, inputs);
  if (ours.join() !== theirs.join()) throw new Error(`mismatch on input ${v}: ours ${ours}, processor ${theirs}`);
}
console.log(`evaluator matches the real processor on all ${1 << chip.nIn} inputs`);

const circuit = JSON.parse(fs.readFileSync(path.join(root, 'circuits/target/zkeval.json'), 'utf8')) as CompiledCircuit;
const hidden = [1, 1, 0];
const started = performance.now();
const { proof, inputCommitment, outputs } = await proveZkEval(circuit, chip, hidden, randomField());
console.log(`proved in ${((performance.now() - started) / 1000).toFixed(2)}s, proof ${proof.proof.length} bytes, ${proof.publicInputs.length} public inputs`);
if (!(await verify(circuit, proof))) throw new Error('proof did not verify');
console.log(`verified off-chain. Output with hidden inputs: ${outputs}`);

const fixtureDir = path.join(root, 'contracts/test/fixtures');
fs.mkdirSync(fixtureDir, { recursive: true });
fs.writeFileSync(
  path.join(fixtureDir, 'zkeval_chip65.json'),
  JSON.stringify({ processor: PROCESSOR, circuitId: Number(CIRCUIT_ID), inputCommitment: toHex32(inputCommitment), outputs: Number(outputs), proof: toHex(proof.proof) }, null, 2),
);
console.log('fixture written to contracts/test/fixtures/zkeval_chip65.json');
await shutdown();
process.exit(0);
