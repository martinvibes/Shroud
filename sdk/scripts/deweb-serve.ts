// Serve a DeWEB site straight from the chain, on your own machine.
//
//   node scripts/deweb-serve.ts            the site of Shroud's rulebook circuit on X Layer mainnet
//   node scripts/deweb-serve.ts --local    the site published on a local fork (see deweb.ts --local)
//
//   PORT=8124   SITE_PROCESSOR=0x…  SITE_CIRCUIT=…  XLAYER_RPC=…
//
// Every file is read from the SiteRegistry contract and checked against the SHA-256 stored
// with it before it is sent. Responses carry the same Content-Security-Policy as the TapeKit
// gateway and no cross-origin isolation, so a page that works here runs under the same browser
// rules as on https://<id>-2-<processor>.tapekit.org. It is a way to test a site before paying
// for mainnet, and to open one without trusting anybody's gateway.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http as rpc, parseAbi, type Address, type PublicClient } from 'viem';
import { DEWEB, readFile, sha256Hex, siteRegistryAbi, storedFile } from '../src/deweb.ts';
import { xlayer } from '../src/tapeout.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const local = process.argv.includes('--local');
const port = Number(process.env.PORT ?? 8124);
const deploymentFile = path.join(root, 'deployments', local ? 'local.json' : 'xlayer.json');

type Deployment = { rule: { processor: Address; id: number }; rpc?: string };
const deployment = (): Deployment | undefined => (fs.existsSync(deploymentFile) ? JSON.parse(fs.readFileSync(deploymentFile, 'utf8')) : undefined);

const forkRpc = local ? (deployment()?.rpc ?? 'http://127.0.0.1:8546') : undefined;
const client = createPublicClient({ chain: xlayer, transport: rpc(forkRpc ?? process.env.XLAYER_RPC, { retryCount: 5, retryDelay: 800 }) }) as PublicClient;

// The policy the TapeKit gateway sends with every site file (sw-gateway/serve.js, v0.3.0).
// On a fork the page must also reach the fork's own RPC, which stands in for X Layer's.
const CSP =
  "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline' blob: data: https:; img-src 'self' blob: data: https:; font-src 'self' blob: data: https:; media-src 'self' blob: data: https:; " +
  `connect-src 'self' blob: data: https: wss:${forkRpc ? ' ' + new URL(forkRpc).origin : ''}; ` +
  "frame-src 'self' https:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self' https:; frame-ancestors 'self'; report-uri /.tape/csp-report";

const openerAbi = parseAbi(['function accountOf(address circuits, uint256 tokenId) view returns (address)']);
const containers = new Map<string, Address>();

/** The container being served. On a fork it is looked up for each request, because every test run sets up a new one. */
async function container(): Promise<Address> {
  const d = deployment();
  const processor = (process.env.SITE_PROCESSOR as Address | undefined) ?? d?.rule.processor;
  const id = process.env.SITE_CIRCUIT ?? d?.rule.id;
  if (!processor || id === undefined) throw new Error('No site to serve: set SITE_PROCESSOR and SITE_CIRCUIT, or deploy Shroud first.');
  const key = processor + ':' + id;
  if (!containers.has(key)) containers.set(key, await client.readContract({ address: DEWEB.opener, abi: openerAbi, functionName: 'accountOf', args: [processor, BigInt(id)] }));
  return containers.get(key)!;
}

const cache = new Map<string, Uint8Array>();
const violations: string[] = [];

/** The stored path a request means, the way the gateway resolves it. */
async function resolve(site: Address, requested: string) {
  let p = decodeURIComponent(requested.split(/[?#]/)[0]).normalize('NFC').replace(/\/{2,}/g, '/').replace(/^\//, '');
  if (p.split('/').some((part) => part === '.' || part === '..')) return undefined;
  if (p === '' || p.endsWith('/')) p += 'index.html';
  const candidates = [p];
  if (!path.posix.basename(p).includes('.')) {
    candidates.push(p + '/index.html');
    const fallback = await client.readContract({ address: DEWEB.siteRegistry, abi: siteRegistryAbi, functionName: 'fallbackPath', args: [site] });
    if (fallback) candidates.push(fallback);
  }
  for (const candidate of candidates) {
    const stored = await storedFile(client, site, candidate);
    if (stored) return { path: candidate, stored };
  }
  return undefined;
}

const server = http.createServer(async (request, response) => {
  try {
    const url = request.url ?? '/';
    if (url.startsWith('/.tape/csp-report')) {
      let body = '';
      for await (const part of request) body += part;
      violations.push(body);
      console.log('policy violation reported by the page: ' + body.slice(0, 400));
      response.writeHead(204).end();
      return;
    }
    if (url === '/.tape/violations') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(violations));
      return;
    }
    const site = await container();
    const found = await resolve(site, url);
    if (!found) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'x-tape-container': site }).end('Not stored on chain: ' + url);
      return;
    }
    const key = site + ':' + found.path + ':' + found.stored.sha256;
    let bytes = cache.get(key);
    if (!bytes) {
      bytes = await readFile(client, site, found.path, found.stored.size);
      if (sha256Hex(bytes) !== found.stored.sha256) throw new Error(found.path + ' does not match its stored SHA-256');
      cache.set(key, bytes);
    }
    const type = /^[\w.+/;=\- ]{1,100}$/.test(found.stored.contentType) ? found.stored.contentType : 'application/octet-stream';
    response.writeHead(200, {
      'content-type': type,
      'content-length': bytes.length,
      'content-security-policy': CSP,
      'x-content-type-options': 'nosniff',
      'x-tape-container': site,
      'cache-control': 'no-store',
    });
    response.end(bytes);
  } catch (e) {
    response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }).end(e instanceof Error ? e.message : String(e));
  }
});
server.listen(port, '127.0.0.1', () => console.log('serving from the chain at http://127.0.0.1:' + port + (local ? '  (local fork)' : '  (X Layer mainnet)')));
