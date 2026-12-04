// Fetch the part of the proving reference string that Shroud's circuits need, so the app can
// serve it itself instead of sending every first-time visitor to Aztec's servers for it.
//
//   node scripts/fetch-crs.ts
//
// Output: app/public/crs/g1.dat (points, 64 bytes each) and app/public/crs/g2.dat.
//
// The reference string is public data from Aztec's Ignition ceremony. Left alone, the prover
// downloads about 20 MB of it when it first starts in a browser. Shroud's largest circuit has
// 2^16 rows, so 2^16 points (4 MB) are enough. The hashes below pin the exact bytes: a different
// download fails here, and a proof made with any other points fails on chain.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = 'https://crs.aztec-cdn.foundation';
/** Points to keep: the row count of the largest circuit (see scripts/circuit-size.ts). */
const POINTS = 2 ** 16;
const G1_SHA256 = '2d9fc346188f2429e9ca7451304df83700ba1f0352183aa7643fb97ecc1e4566';
const G2_SHA256 = '01797bfc4de5a96f0e516a9ea4537d18786dc30cb991aca4274c95822b69c32f';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../app/public/crs');
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

async function download(name: string, range?: string): Promise<Uint8Array> {
  const response = await fetch(HOST + '/' + name, range ? { headers: { Range: range } } : {});
  if (!response.ok) throw new Error(name + ': HTTP ' + response.status);
  return new Uint8Array(await response.arrayBuffer());
}

const upToDate = (file: string, hash: string) => fs.existsSync(file) && sha256(fs.readFileSync(file)) === hash;

const g1File = path.join(dir, 'g1.dat');
const g2File = path.join(dir, 'g2.dat');
if (upToDate(g1File, G1_SHA256) && upToDate(g2File, G2_SHA256)) {
  console.log('reference string is already in app/public/crs');
  process.exit(0);
}

const g1 = await download('g1.dat', 'bytes=0-' + (POINTS * 64 - 1));
const g2 = await download('g2.dat');
if (sha256(g1) !== G1_SHA256) throw new Error('g1.dat: unexpected contents (' + g1.length + ' bytes, sha256 ' + sha256(g1) + ')');
if (sha256(g2) !== G2_SHA256) throw new Error('g2.dat: unexpected contents (' + g2.length + ' bytes, sha256 ' + sha256(g2) + ')');

fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(g1File, g1);
fs.writeFileSync(g2File, g2);
console.log('reference string written to app/public/crs: ' + POINTS + ' points, ' + (g1.length / 1e6).toFixed(1) + ' MB');
