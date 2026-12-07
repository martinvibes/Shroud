// What the operator's scripts share: which deployment they work on, and the wallet that signs.
//
//   default    deployments/xlayer.json on X Layer mainnet, signed by DEPLOYER_KEY from `.env`
//   --local    deployments/local.json on the fork set up by dev-fork.ts, signed by its saved key
//
// DEPLOYMENT_FILE and XLAYER_RPC override the file and the network, for rehearsing on a fork.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, http, type Hex, type PublicClient, type Transport, type WalletClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import type { Deployment } from '../src/setup.ts';
import { xlayer } from '../src/tapeout.ts';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const has = (flag: string) => process.argv.includes(flag);
/** The value after a flag, as in `--pool USDG`. */
export const option = (flag: string): string | undefined => (has(flag) ? process.argv[process.argv.indexOf(flag) + 1] : undefined);

export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

export const local = has('--local');
export const broadcast = has('--broadcast');
/** Where the mainnet deployment is recorded. */
export const deploymentFile = process.env.DEPLOYMENT_FILE ?? path.join(root, 'deployments', local ? 'local.json' : 'xlayer.json');

export type Signer = { deployment: Deployment & { rpc?: string }; transport: Transport; publicClient: PublicClient; wallet: WalletClient };

/** Open the deployment and the operator's wallet. */
export function open(): Signer {
  if (!fs.existsSync(deploymentFile)) fail(local ? 'There is no local deployment. Run scripts/dev-fork.ts first.' : 'Shroud is not deployed to mainnet yet. Run scripts/deploy.ts --broadcast first.');
  const deployment = JSON.parse(fs.readFileSync(deploymentFile, 'utf8')) as Signer['deployment'];
  const keyFile = path.join(root, 'deployments/local-operator.key');
  const key = (local ? (fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : undefined) : process.env.DEPLOYER_KEY) as Hex | undefined;
  if (!key) fail(local ? 'The local operator key is missing. Run scripts/dev-fork.ts again.' : 'DEPLOYER_KEY is not set. Copy .env.example to .env and fill it in.');
  // The public RPC limits bursts, so retry patiently.
  const transport = http(local ? deployment.rpc : process.env.XLAYER_RPC, { retryCount: 8, retryDelay: 1500 });
  const publicClient = createPublicClient({ chain: xlayer, transport, pollingInterval: 1000 }) as PublicClient;
  const wallet = createWalletClient({ chain: xlayer, transport, account: privateKeyToAccount(key) });
  return { deployment, transport, publicClient, wallet };
}
