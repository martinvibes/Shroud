// How a built site is read and split for on-chain storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK_BYTES, chunksOf, contentType, readSite } from '../src/site.ts';

test('files are split into 24,000-byte chunks that join back to the file', () => {
  const bytes = new Uint8Array(CHUNK_BYTES * 2 + 5).map((_, i) => i % 251);
  const chunks = chunksOf(bytes);
  assert.deepEqual(chunks.map((c) => c.length), [CHUNK_BYTES, CHUNK_BYTES, 5]);
  assert.deepEqual(Buffer.concat(chunks), Buffer.from(bytes));
  assert.equal(chunksOf(new Uint8Array(CHUNK_BYTES)).length, 1);
  assert.equal(chunksOf(new Uint8Array(0)).length, 1, 'an empty file is still stored');
});

test('content types cover what the app ships', () => {
  assert.equal(contentType('index.html'), 'text/html; charset=utf-8');
  assert.equal(contentType('assets/acvm_js_bg-D_Jg3KxI.wasm'), 'application/wasm');
  assert.equal(contentType('assets/index-B5Pxx9lQ.js'), 'text/javascript; charset=utf-8');
  assert.equal(contentType('fonts/archivo-latin.woff2'), 'font/woff2');
  assert.equal(contentType('crs/g1.dat'), 'application/octet-stream');
  assert.equal(contentType('mystery.bin'), 'application/octet-stream');
});

test('a site is read with forward-slash paths, index.html last, and a hash per file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shroud-site-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets', 'app.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html>');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'x'.repeat(CHUNK_BYTES + 1));
  fs.writeFileSync(path.join(dir, '.DS_Store'), 'junk');

  const site = readSite(dir);
  assert.deepEqual(site.map((f) => f.path), ['a.txt', 'assets/app.js', 'index.html']);
  assert.equal(site[0].chunks, 2);
  assert.equal(site[2].sha256, '0x' + createHash('sha256').update('<!doctype html>').digest('hex'));
  assert.deepEqual(readSite(dir, (p) => p.startsWith('assets/')).map((f) => f.path), ['a.txt', 'index.html']);
});
