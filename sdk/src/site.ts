// Reading a built static site from disk and planning how it is stored on chain.
//
// DeWEB keeps each file in 24,000-byte chunks, with one SHA-256 for the whole file.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Hex } from 'viem';

/** Most bytes one stored chunk can hold. */
export const CHUNK_BYTES = 24_000;
/** Most chunks one file can have, so the largest file is 8.4 MB. */
export const MAX_CHUNKS = 350;

export type SiteFile = {
  /** Path inside the site, with forward slashes and no leading slash, like `assets/index.js`. */
  path: string;
  contentType: string;
  bytes: Uint8Array;
  sha256: Hex;
  chunks: number;
};

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff2: 'font/woff2',
  wasm: 'application/wasm',
  txt: 'text/plain; charset=utf-8',
  dat: 'application/octet-stream',
};

export function contentType(file: string): string {
  return TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream';
}

/** Split a file into the chunks it is stored as. An empty file is one empty chunk. */
export function chunksOf(bytes: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let at = 0; at < bytes.length; at += CHUNK_BYTES) out.push(bytes.subarray(at, at + CHUNK_BYTES));
  return out.length ? out : [bytes];
}

/**
 * Every file under `dir`, sorted by path, with `index.html` last: the page that names every other
 * file should only change once those files are in place.
 */
export function readSite(dir: string, skip: (sitePath: string) => boolean = () => false): SiteFile[] {
  const files: SiteFile[] = [];
  const walk = (folder: string) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && !entry.name.startsWith('.')) {
        const sitePath = path.relative(dir, full).split(path.sep).join('/');
        if (skip(sitePath)) continue;
        const bytes = new Uint8Array(fs.readFileSync(full));
        const chunks = chunksOf(bytes).length;
        if (chunks > MAX_CHUNKS) throw new Error(`${sitePath} is ${bytes.length} bytes: more than the ${MAX_CHUNKS * CHUNK_BYTES} a single file can hold`);
        files.push({ path: sitePath, contentType: contentType(sitePath), bytes, sha256: ('0x' + createHash('sha256').update(bytes).digest('hex')) as Hex, chunks });
      }
    }
  };
  walk(dir);
  return files.sort((a, b) => (a.path === 'index.html' ? 1 : b.path === 'index.html' ? -1 : a.path < b.path ? -1 : 1));
}
