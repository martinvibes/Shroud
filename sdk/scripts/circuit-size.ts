// Print the size of each compiled circuit: how many gates it has, and the power of two the
// prover rounds that up to. Proving time roughly follows the rounded size.
//
//   node scripts/circuit-size.ts
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UltraHonkBackend } from '@aztec/bb.js';
import { barretenberg, shutdown, type CompiledCircuit } from '../src/prover.ts';

const targetDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../circuits/target');
const api = await barretenberg();
const settings = { ipaAccumulation: false, oracleHashType: 'keccak', disableZk: false, optimizedSolidityVerifier: false };

for (const file of fs.readdirSync(targetDir).filter((f) => f.endsWith('.json')).sort()) {
  const circuit = JSON.parse(fs.readFileSync(path.join(targetDir, file), 'utf8')) as CompiledCircuit;
  // The backend holds the decompressed bytecode the stats call needs.
  const bytecode = (new UltraHonkBackend(circuit.bytecode, api) as unknown as { acirUncompressedBytecode: Uint8Array }).acirUncompressedBytecode;
  const stats = await api.circuitStats({ circuit: { name: file, bytecode, verificationKey: new Uint8Array() }, includeGatesPerOpcode: false, settings });
  const headroom = stats.numGatesDyadic - stats.numGates;
  console.log(`${file.replace('.json', '').padEnd(8)} ${String(stats.numGates).padStart(7)} gates, rounded up to 2^${Math.log2(stats.numGatesDyadic)} (${headroom} to spare)`);
}
await shutdown();
process.exit(0);
