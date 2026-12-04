// Publishing a static site to TapeOut DeWEB on X Layer, and reading it back.
//
// DeWEB (TAP-10) stores a site's files in the SiteRegistry contract, under a "container": the
// ERC-6551 account of one circuit NFT. Whoever owns the circuit can write its site. Shroud's app
// lives in the container of its own rulebook circuit, so the chip that decides which payments
// are allowed is also the address of the app.
//
// Every address and signature here was checked against X Layer mainnet on 2026-12-04.
import { createHash } from 'node:crypto';
import { hexToBytes, parseAbi, toHex, type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { CHUNK_BYTES, chunksOf, type SiteFile } from './site.ts';
import { TAPEOUT_FACTORY } from './tapeout.ts';

export const DEWEB = {
  /** Opens a circuit's container for a one-time fee. */
  opener: '0x536adD8F30f03b69f6fbF29d425A816A0dC50106',
  /** Holds every site's files. */
  siteRegistry: '0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6',
  /** Records which names are activated. */
  domainBinding: '0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9',
  multicall3: '0xcA11bde05977b3631167028862bE2a173976CA11',
} as const satisfies Record<string, Address>;

/** X Layer's number in a .tape name. */
export const AREA = 2;

const factoryAbi = parseAbi(['function cpuCount() view returns (uint256)', 'function cpuAt(uint256 i) view returns (address)']);
const circuitsAbi = parseAbi(['function ownerOf(uint256 tokenId) view returns (address)']);
const openerAbi = parseAbi([
  'function FEE() view returns (uint256)',
  'function open(address circuits, uint256 tokenId) payable returns (address account)',
  'function accountOf(address circuits, uint256 tokenId) view returns (address)',
  'function isOpened(address circuits, uint256 tokenId) view returns (bool)',
]);
export const siteRegistryAbi = parseAbi([
  'function putFile(address container, string path, string contentType, bytes32 sha256Hash, bytes data)',
  'function appendChunk(address container, string path, uint256 expectIndex, bytes data)',
  'function removeFile(address container, string path)',
  'function fileInfo(address container, string path) view returns (uint32 size, string contentType, bytes32 sha256Hash, uint40 updatedAt, uint256 chunkCount)',
  'function readRange(address container, string path, uint256 offset, uint256 len) view returns (bytes)',
  'function pathCount(address container) view returns (uint256)',
  'function pathsRange(address container, uint256 from, uint256 n) view returns (string[])',
  'function fallbackPath(address container) view returns (string)',
  'function canEdit(address container, address who) view returns (bool)',
]);
const domainBindingAbi = parseAbi([
  'function bind(string name, address container, uint256 months) payable',
  'function monthlyFee() view returns (uint256)',
  'function isLive(string name, address container) view returns (bool)',
]);

export type Clients = { publicClient: PublicClient; wallet: WalletClient };

/** Where a circuit's site lives and what state it is in. */
export type Site = {
  processor: Address;
  circuitId: bigint;
  /** The processor's number in the TapeOut factory, as used in names. */
  processorNumber: number;
  container: Address;
  /** The on-chain name, like `1036.2.222.tape`. */
  name: string;
  /** Where any browser can open it through the TapeKit gateway. */
  url: string;
  owner: Address;
  opened: boolean;
  live: boolean;
  openFee: bigint;
  monthlyFee: bigint;
};

/** A processor's number: its position in the factory's list. There is no reverse lookup, so this scans. */
export async function processorNumber(client: PublicClient, processor: Address): Promise<number> {
  const count = Number(await client.readContract({ address: TAPEOUT_FACTORY, abi: factoryAbi, functionName: 'cpuCount' }));
  const BATCH = 100;
  for (let from = 0; from < count; from += BATCH) {
    const size = Math.min(BATCH, count - from);
    const found = await client.multicall({
      multicallAddress: DEWEB.multicall3,
      allowFailure: false,
      contracts: Array.from({ length: size }, (_, i) => ({ address: TAPEOUT_FACTORY, abi: factoryAbi, functionName: 'cpuAt' as const, args: [BigInt(from + i)] as const })),
    });
    const at = found.findIndex((a) => a.toLowerCase() === processor.toLowerCase());
    if (at !== -1) return from + at;
  }
  throw new Error(processor + ' is not a processor of the TapeOut factory');
}

export function siteName(circuitId: bigint, number: number): string {
  return `${circuitId}.${AREA}.${number}.tape`;
}

export function gatewayUrl(circuitId: bigint, number: number): string {
  return `https://${circuitId}-${AREA}-${number}.tapekit.org`;
}

export async function describeSite(client: PublicClient, processor: Address, circuitId: bigint): Promise<Site> {
  const number = await processorNumber(client, processor);
  const name = siteName(circuitId, number);
  const [owner, container, opened, openFee, monthlyFee] = await Promise.all([
    client.readContract({ address: processor, abi: circuitsAbi, functionName: 'ownerOf', args: [circuitId] }),
    client.readContract({ address: DEWEB.opener, abi: openerAbi, functionName: 'accountOf', args: [processor, circuitId] }),
    client.readContract({ address: DEWEB.opener, abi: openerAbi, functionName: 'isOpened', args: [processor, circuitId] }),
    client.readContract({ address: DEWEB.opener, abi: openerAbi, functionName: 'FEE' }),
    client.readContract({ address: DEWEB.domainBinding, abi: domainBindingAbi, functionName: 'monthlyFee' }),
  ]);
  const live = opened && (await client.readContract({ address: DEWEB.domainBinding, abi: domainBindingAbi, functionName: 'isLive', args: [name, container] }));
  return { processor, circuitId, processorNumber: number, container, name, url: gatewayUrl(circuitId, number), owner, opened, live, openFee, monthlyFee };
}

export type StoredFile = { size: number; contentType: string; sha256: Hex; chunks: number };

/** What the registry holds at `path`, or undefined if there is no such file. */
export async function storedFile(client: PublicClient, container: Address, path: string): Promise<StoredFile | undefined> {
  try {
    const [size, contentType, sha256, , chunkCount] = await client.readContract({ address: DEWEB.siteRegistry, abi: siteRegistryAbi, functionName: 'fileInfo', args: [container, path] });
    if (Number(chunkCount) === 0) return undefined;
    return { size, contentType, sha256, chunks: Number(chunkCount) };
  } catch {
    return undefined;
  }
}

/** Every path stored for a container. */
export async function storedPaths(client: PublicClient, container: Address): Promise<string[]> {
  const count = await client.readContract({ address: DEWEB.siteRegistry, abi: siteRegistryAbi, functionName: 'pathCount', args: [container] });
  const out: string[] = [];
  for (let from = 0n; from < count; from += 200n) {
    out.push(...(await client.readContract({ address: DEWEB.siteRegistry, abi: siteRegistryAbi, functionName: 'pathsRange', args: [container, from, 200n] })));
  }
  return out;
}

/** What to do with one local file. */
export type FilePlan = {
  file: SiteFile;
  /** `same`: already stored. `resume`: an earlier upload stopped part way. `upload`: new or changed. */
  action: 'same' | 'resume' | 'upload';
  /** The first chunk still to send. */
  fromChunk: number;
  transactions: number;
  bytes: number;
};

export type UploadPlan = { files: FilePlan[]; orphans: string[]; transactions: number; bytes: number; gas: bigint };

/** Gas for storing `bytes` bytes in one transaction. A full chunk measured 5.37M on X Layer. */
export function chunkGas(bytes: number, first: boolean): bigint {
  return BigInt(Math.ceil(((first ? 450_000 : 100_000) + 225 * bytes) * 1.15));
}

/** Compare a local site with what the container already stores. */
export async function planUpload(client: PublicClient, container: Address, files: SiteFile[]): Promise<UploadPlan> {
  for (const f of files) {
    // The registry accepts any path. The gateway does not, so refuse the ones it would never serve.
    if (f.path.startsWith('/') || f.path.split('/').some((part) => part === '' || part === '.' || part === '..')) throw new Error('bad site path: ' + f.path);
  }
  const plans: FilePlan[] = [];
  let gas = 0n;
  for (const file of files) {
    const stored = await storedFile(client, container, file.path);
    const total = file.chunks;
    let action: FilePlan['action'] = 'upload';
    let fromChunk = 0;
    if (stored && stored.sha256 === file.sha256 && stored.contentType === file.contentType) {
      if (stored.size === file.bytes.length) action = 'same';
      else if (stored.size === stored.chunks * CHUNK_BYTES && stored.chunks < total) {
        action = 'resume';
        fromChunk = stored.chunks;
      }
    }
    const pieces = chunksOf(file.bytes);
    let bytes = 0;
    if (action !== 'same') {
      for (let i = fromChunk; i < total; i++) {
        bytes += pieces[i].length;
        gas += chunkGas(pieces[i].length, i === 0);
      }
    }
    plans.push({ file, action, fromChunk, transactions: action === 'same' ? 0 : total - fromChunk, bytes });
  }
  const local = new Set(files.map((f) => f.path));
  const orphans = (await storedPaths(client, container)).filter((p) => !local.has(p));
  return { files: plans, orphans, transactions: plans.reduce((a, p) => a + p.transactions, 0), bytes: plans.reduce((a, p) => a + p.bytes, 0), gas };
}

type Request = { address: Address; abi: unknown; functionName: string; args: unknown[]; value?: bigint; gas?: bigint };

/** Send one transaction and wait for it. Returns what it cost in gas, in wei. */
async function send(c: Clients, request: Request): Promise<bigint> {
  const hash = await c.wallet.writeContract({ ...request, account: c.wallet.account!, chain: c.wallet.chain } as never);
  const receipt = await c.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(request.functionName + ' reverted in ' + hash);
  return receipt.gasUsed * receipt.effectiveGasPrice;
}

/**
 * Send many transactions in order, keeping up to `window` of them in flight. Each one is given
 * its nonce and its gas limit up front, so nothing has to be simulated against a chunk that is
 * still on its way. Returns what they cost in gas, in wei.
 */
async function sendInOrder(c: Clients, requests: (Request & { gas: bigint })[], window: number, onDone: (index: number) => void): Promise<bigint> {
  const account = c.wallet.account!;
  let nonce = await c.publicClient.getTransactionCount({ address: account.address, blockTag: 'pending' });
  let spent = 0n;
  const flying: { index: number; hash: Hex }[] = [];
  const settle = async () => {
    const { index, hash } = flying.shift()!;
    const receipt = await c.publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error(requests[index].functionName + ' reverted in ' + hash + '. Run the same command again to carry on from here.');
    spent += receipt.gasUsed * receipt.effectiveGasPrice;
    onDone(index);
  };
  for (let index = 0; index < requests.length; index++) {
    if (flying.length >= window) await settle();
    const hash = await c.wallet.writeContract({ ...requests[index], nonce: nonce++, account, chain: c.wallet.chain } as never);
    flying.push({ index, hash });
  }
  while (flying.length) await settle();
  return spent;
}

export type PublishOptions = {
  /** Months to activate the name for, if it is not already live. */
  months: number;
  /** Stored paths to remove, usually `plan.orphans`. */
  prune?: string[];
  /** How many upload transactions to keep in flight. Defaults to 8. */
  window?: number;
  log?: (line: string) => void;
};

/**
 * Open the container if needed, send every chunk the plan calls for, and activate the name.
 * Safe to run again after a failure: `planUpload` then finds what is already stored.
 * Returns what was spent, in wei, including the opening fee.
 */
export async function publishSite(c: Clients, site: Site, plan: UploadPlan, opts: PublishOptions): Promise<bigint> {
  const log = opts.log ?? (() => {});
  const registry = DEWEB.siteRegistry;
  let spent = 0n;

  if (!site.opened) {
    spent += site.openFee + (await send(c, { address: DEWEB.opener, abi: openerAbi, functionName: 'open', args: [site.processor, site.circuitId], value: site.openFee }));
    log('container opened: ' + site.container);
  }

  // Every chunk of every file, in order. A file's chunks must land in order, and `index.html`
  // is last in the plan, so the page that names the other files changes only once they are stored.
  const uploads: (Request & { gas: bigint; path: string; last: boolean })[] = [];
  for (const p of plan.files) {
    if (p.action === 'same') continue;
    const pieces = chunksOf(p.file.bytes);
    for (let i = p.fromChunk; i < pieces.length; i++) {
      const data = toHex(pieces[i]);
      const gas = chunkGas(pieces[i].length, i === 0);
      const call = i === 0 ? { functionName: 'putFile', args: [site.container, p.file.path, p.file.contentType, p.file.sha256, data] } : { functionName: 'appendChunk', args: [site.container, p.file.path, BigInt(i), data] };
      uploads.push({ address: registry, abi: siteRegistryAbi, ...call, gas, path: p.file.path, last: i === pieces.length - 1 });
    }
  }
  spent += await sendInOrder(c, uploads, opts.window ?? 8, (index) => {
    if (uploads[index].last) log(`${String(index + 1).padStart(4)}/${uploads.length}  ${uploads[index].path}`);
  });

  for (const path of opts.prune ?? []) {
    spent += await send(c, { address: registry, abi: siteRegistryAbi, functionName: 'removeFile', args: [site.container, path] });
    log('removed ' + path);
  }

  const live = await c.publicClient.readContract({ address: DEWEB.domainBinding, abi: domainBindingAbi, functionName: 'isLive', args: [site.name, site.container] });
  if (!live) {
    const value = BigInt(opts.months) * site.monthlyFee;
    spent += value + (await send(c, { address: DEWEB.domainBinding, abi: domainBindingAbi, functionName: 'bind', args: [site.name, site.container, BigInt(opts.months)], value }));
    log('name activated: ' + site.name + ' for ' + opts.months + ' months');
  }
  return spent;
}

/** Most bytes to ask for in one read. The registry allows 96 KB per call. */
const READ_BYTES = 3 * CHUNK_BYTES;

/** Read a whole file back from the registry. */
export async function readFile(client: PublicClient, container: Address, path: string, size: number): Promise<Uint8Array> {
  const out = new Uint8Array(size);
  for (let offset = 0; offset < size; offset += READ_BYTES) {
    const len = Math.min(READ_BYTES, size - offset);
    const part = await client.readContract({ address: DEWEB.siteRegistry, abi: siteRegistryAbi, functionName: 'readRange', args: [container, path, BigInt(offset), BigInt(len)] });
    out.set(hexToBytes(part), offset);
  }
  return out;
}

export function sha256Hex(bytes: Uint8Array): Hex {
  return ('0x' + createHash('sha256').update(bytes).digest('hex')) as Hex;
}

/** Read every file back and compare it with the local copy. Returns the paths that differ. */
export async function verifySite(client: PublicClient, container: Address, files: SiteFile[]): Promise<string[]> {
  const wrong: string[] = [];
  for (const file of files) {
    const stored = await storedFile(client, container, file.path);
    if (!stored || stored.size !== file.bytes.length || stored.contentType !== file.contentType) {
      wrong.push(file.path);
      continue;
    }
    const bytes = await readFile(client, container, file.path, stored.size);
    if (sha256Hex(bytes) !== file.sha256 || stored.sha256 !== file.sha256) wrong.push(file.path);
  }
  return wrong;
}
