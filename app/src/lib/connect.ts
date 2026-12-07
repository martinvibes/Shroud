// Finding and connecting browser wallets (EIP-6963), with no wallet library.
import { createPublicClient, createWalletClient, custom, getAddress, http, type Address, type EIP1193Provider, type PublicClient, type WalletClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { xlayer } from '@sdk/tapeout.ts';
import { RPC_URL, isLocal } from './deployment.ts';

export const publicClient = createPublicClient({ chain: xlayer, transport: http(RPC_URL) }) as PublicClient;

export type WalletOption = { id: string; name: string; icon?: string; provider: EIP1193Provider };

/** `provider` is the browser wallet itself. A local test wallet has none. */
export type Connected = { address: Address; client: WalletClient; name: string; provider?: EIP1193Provider };

type Announce = CustomEvent<{ info: { uuid: string; name: string; icon: string; rdns: string }; provider: EIP1193Provider }>;

/** Wallets installed in this browser. Calls `onChange` as each one announces itself. */
export function discoverWallets(onChange: (wallets: WalletOption[]) => void): () => void {
  const found = new Map<string, WalletOption>();
  const emit = () => onChange([...found.values()]);
  const onAnnounce = (e: Event) => {
    const { info, provider } = (e as Announce).detail;
    found.set(info.rdns || info.uuid, { id: info.rdns || info.uuid, name: info.name, icon: info.icon, provider });
    emit();
  };
  window.addEventListener('eip6963:announceProvider', onAnnounce);
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  // Older wallets only inject window.ethereum.
  const legacy = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
  const timer = window.setTimeout(() => {
    if (found.size === 0 && legacy) {
      found.set('injected', { id: 'injected', name: 'Browser wallet', provider: legacy });
      emit();
    }
  }, 350);
  return () => {
    window.removeEventListener('eip6963:announceProvider', onAnnounce);
    window.clearTimeout(timer);
  };
}

const CHAIN_HEX = '0x' + xlayer.id.toString(16);

/** Put the wallet on X Layer, adding the network if the wallet does not know it. Asks nothing if it is already there. */
export async function useXLayer(provider: EIP1193Provider): Promise<void> {
  const current = await provider.request({ method: 'eth_chainId' }).catch(() => undefined);
  if (typeof current === 'string' && current.toLowerCase() === CHAIN_HEX) return;
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_HEX }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [{ chainId: CHAIN_HEX, chainName: 'X Layer', nativeCurrency: xlayer.nativeCurrency, rpcUrls: [RPC_URL], blockExplorerUrls: ['https://www.oklink.com/xlayer'] }],
    });
  }
}

/**
 * Ask the wallet to open its own connect window, where the person picks the account and allows
 * this site to use it. Without this a wallet that remembers the site connects silently, and some
 * then refuse to sign. A wallet that does not know the request is left alone.
 */
export async function askPermission(provider: EIP1193Provider): Promise<void> {
  try {
    await provider.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] } as never);
  } catch (e) {
    if ((e as { code?: number }).code === 4001) throw e;
  }
}

/** Tell the wallet this site is finished with it, so that connecting again asks properly. */
export async function releaseWallet(wallet: Connected): Promise<void> {
  try {
    await wallet.provider?.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] } as never);
  } catch {
    // Not every wallet can do this. Nothing depends on it.
  }
}

export async function connectWallet(option: WalletOption): Promise<Connected> {
  await askPermission(option.provider);
  const accounts = (await option.provider.request({ method: 'eth_requestAccounts' })) as Address[];
  if (!accounts.length) throw new Error('The wallet did not share an account.');
  await useXLayer(option.provider);
  return forAccount(option.provider, option.name, accounts[0]);
}

function forAccount(provider: EIP1193Provider, name: string, account: Address): Connected {
  const address = getAddress(account);
  return { address, client: createWalletClient({ chain: xlayer, transport: custom(provider), account: address }), name, provider };
}

/** The same wallet, acting for another of its accounts. */
export function withAccount(wallet: Connected, account: Address): Connected {
  return wallet.provider ? forAccount(wallet.provider, wallet.name, account) : wallet;
}

/**
 * The accounts the wallet will act for on this site right now. A wallet that was locked, or
 * switched to another account since it connected, refuses to sign for the old one; asking again
 * opens the wallet if it is locked and tells us which account it is on.
 */
export async function allowedAccounts(wallet: Connected): Promise<Address[]> {
  if (!wallet.provider) return [wallet.address];
  return ((await wallet.provider.request({ method: 'eth_requestAccounts' })) as Address[]).map((a) => getAddress(a));
}

/**
 * A wallet from a raw key, for automated tests and local development on a fork.
 * Only available when the app is pointed at a local fork: open the app with `?dev=0x<key>`.
 */
export function devWallet(): Connected | undefined {
  if (!isLocal) return undefined;
  const key = new URLSearchParams(window.location.search).get('dev');
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) return undefined;
  const account = privateKeyToAccount(key as `0x${string}`);
  const client = createWalletClient({ chain: xlayer, transport: http(RPC_URL), account });
  return { address: account.address, client, name: 'Local test wallet' };
}
