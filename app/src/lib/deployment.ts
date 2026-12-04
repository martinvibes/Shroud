// Which Shroud deployment the app talks to.
//
// `deployments/xlayer.json` is written by the mainnet deploy script and committed.
// `deployments/local.json` is written by `sdk/scripts/dev-fork.ts` for a local fork.
// Set VITE_DEPLOYMENT=local to prefer the local one.
import type { Address } from 'viem';

export type Deployment = {
  chainId: number;
  block: number;
  operator: Address;
  verifier: Address;
  rule: { processor: Address; id: number; gates: number };
  pools: { symbol: string; token: Address; address: Address }[];
  rpc?: string;
};

const files = import.meta.glob('../../../deployments/*.json', { eager: true, import: 'default' }) as Record<string, Deployment>;

function find(name: string): Deployment | undefined {
  const key = Object.keys(files).find((k) => k.endsWith('/' + name + '.json'));
  return key ? files[key] : undefined;
}

const prefer = import.meta.env.VITE_DEPLOYMENT === 'local' ? ['local', 'xlayer'] : ['xlayer', 'local'];

/** The deployment in use, or undefined if Shroud has not been deployed anywhere this build knows. */
export const deployment: Deployment | undefined = find(prefer[0]) ?? find(prefer[1]);

/** True when the app is pointed at a local fork rather than X Layer mainnet. */
export const isLocal = deployment?.rpc !== undefined;

export const RPC_URL = deployment?.rpc ?? 'https://rpc.xlayer.tech';

export const EXPLORER = 'https://www.oklink.com/xlayer';
