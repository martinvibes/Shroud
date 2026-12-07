// Which Shroud deployment the app talks to.
//
// `deployments/xlayer.json` is written by the mainnet deploy script and committed.
// `deployments/local.json` is written by `sdk/scripts/dev-fork.ts` for a local fork.
//
// VITE_DEPLOYMENT chooses at build time:
//   unset     mainnet if it is deployed, otherwise the local fork
//   local     the local fork first
//   xlayer    mainnet only, and the local file is left out of the build
import type { Address } from 'viem';

export type Deployment = {
  chainId: number;
  block: number;
  operator: Address;
  verifier: Address;
  payrollVerifier?: Address;
  rule: { processor: Address; id: number; gates: number };
  /** `test` marks the practice pool, whose token is a test dollar anyone can mint. */
  pools: { symbol: string; token: Address; address: Address; test?: boolean }[];
  /** Set for a local fork only. */
  rpc?: string;
  /** Where the app is published on DeWEB, once it is. */
  site?: { name: string; url: string; container: Address };
};

const mode = import.meta.env.VITE_DEPLOYMENT as string | undefined;
const mainnet = import.meta.glob('../../../deployments/xlayer.json', { eager: true, import: 'default' }) as Record<string, Deployment>;
const fork = mode === 'xlayer' ? {} : (import.meta.glob('../../../deployments/local.json', { eager: true, import: 'default' }) as Record<string, Deployment>);
const first = (found: Record<string, Deployment>): Deployment | undefined => Object.values(found)[0];

/** The deployment in use, or undefined if Shroud has not been deployed anywhere this build knows. */
export const deployment: Deployment | undefined = mode === 'local' ? (first(fork) ?? first(mainnet)) : (first(mainnet) ?? first(fork));

/** True when the app is pointed at a local fork rather than X Layer mainnet. */
export const isLocal = deployment?.rpc !== undefined;

export const RPC_URL = deployment?.rpc ?? 'https://rpc.xlayer.tech';

export const EXPLORER = 'https://www.oklink.com/xlayer';

/**
 * The .tape name this page was opened under, if it came through a DeWEB gateway such as
 * https://1036-2-222.tapekit.org. The parts are the circuit, the chain's area code and the
 * processor's number.
 */
export function tapeName(hostname: string = window.location.hostname): { name: string; circuit: bigint } | undefined {
  const m = /^(\d+)-(\d+)-(\d+)(?:-open)?\.tapekit\.org$/.exec(hostname);
  return m ? { name: `${m[1]}.${m[2]}.${m[3]}.tape`, circuit: BigInt(m[1]) } : undefined;
}
