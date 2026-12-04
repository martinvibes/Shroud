// Finding and connecting browser wallets (EIP-6963), with no wallet library.
import { createPublicClient, createWalletClient, custom, http, type Address, type EIP1193Provider, type PublicClient, type WalletClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { xlayer } from '@sdk/tapeout.ts';
import { RPC_URL, isLocal } from './deployment.ts';

export const publicClient = createPublicClient({ chain: xlayer, transport: http(RPC_URL) }) as PublicClient;

export type WalletOption = { id: string; name: string; icon?: string; provider: EIP1193Provider };

export type Connected = { address: Address; client: WalletClient; name: string };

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

async function useXLayer(provider: EIP1193Provider): Promise<void> {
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

export async function connectWallet(option: WalletOption): Promise<Connected> {
  const accounts = (await option.provider.request({ method: 'eth_requestAccounts' })) as Address[];
  if (!accounts.length) throw new Error('The wallet did not share an account.');
  await useXLayer(option.provider);
  const client = createWalletClient({ chain: xlayer, transport: custom(option.provider), account: accounts[0] });
  return { address: accounts[0], client, name: option.name };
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
