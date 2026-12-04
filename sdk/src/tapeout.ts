// Reading TapeOut circuits from X Layer.
import { createPublicClient, defineChain, http, parseAbi, toHex, hexToBytes, type Address, type PublicClient } from 'viem';
import { packPins, unpackBits } from './tap02.ts';

export const xlayer = defineChain({
  id: 196,
  name: 'X Layer',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } },
  blockExplorers: { default: { name: 'OKLink', url: 'https://www.oklink.com/xlayer' } },
});

/** The TapeOut processor factory on X Layer. */
export const TAPEOUT_FACTORY: Address = '0x1f09DAeFA827f02CBb40967cc91b259763760761';

export const processorAbi = parseAbi([
  'function eval(uint256 id, bytes inputs) view returns (bytes)',
  'function circuitInfo(uint256 id) view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)',
  'function netlist(uint256 id) view returns (bytes)',
]);

export const factoryAbi = parseAbi(['function isCPU(address) view returns (bool)']);

export function xlayerClient(rpcUrl?: string): PublicClient {
  return createPublicClient({ chain: xlayer, transport: http(rpcUrl) }) as PublicClient;
}

export type Chip = { processor: Address; id: bigint; nIn: number; nOut: number; nState: number; gateCount: number; netlist: Uint8Array };

/** Read a circuit's shape and netlist from its processor. */
export async function readChip(client: PublicClient, processor: Address, id: bigint): Promise<Chip> {
  const [info, netlist] = await Promise.all([
    client.readContract({ address: processor, abi: processorAbi, functionName: 'circuitInfo', args: [id] }),
    client.readContract({ address: processor, abi: processorAbi, functionName: 'netlist', args: [id] }),
  ]);
  const [nIn, nOut, nState, gateCount] = info;
  return { processor, id, nIn, nOut, nState, gateCount, netlist: hexToBytes(netlist) };
}

/** Ask the real processor to evaluate a circuit (a free read). */
export async function evalOnChain(client: PublicClient, chip: Chip, inputs: number[]): Promise<number[]> {
  const out = await client.readContract({
    address: chip.processor,
    abi: processorAbi,
    functionName: 'eval',
    args: [chip.id, toHex(packPins(inputs))],
  });
  const bytes = hexToBytes(out);
  let v = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(bytes[i]);
  return unpackBits(v, chip.nOut);
}
