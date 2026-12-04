// Taping out a circuit on X Layer: mint the transistors it burns, then call `tapeout`.
import { parseAbi, toHex, type Address, type PublicClient, type WalletClient } from 'viem';

const transistorsAbi = parseAbi([
  'function mint(uint256 id, uint256 amount) payable',
  'function mintPrice() view returns (uint256)',
  'function protocolFee() view returns (uint256)',
  'function balanceOf(address account, uint256 id) view returns (uint256)',
]);

const tapeoutAbi = parseAbi([
  'function transistors() view returns (address)',
  'function TAPEOUT_FEE() view returns (uint256)',
  'function tapeout(bytes netlist, uint32 nIn, uint32 nOut) payable returns (uint256 id)',
]);

/** Transistor kind 0 is NAND. */
const NAND_KIND = 0n;

export type TapeoutCost = { transistors: Address; toMint: bigint; mintValue: bigint; tapeoutFee: bigint; total: bigint };

/** What taping out `gates` NAND gates on `processor` will cost `account`, in OKB wei. */
export async function tapeoutCost(publicClient: PublicClient, processor: Address, gates: bigint, account: Address): Promise<TapeoutCost> {
  const transistors = await publicClient.readContract({ address: processor, abi: tapeoutAbi, functionName: 'transistors' });
  const [price, fee, held, tapeoutFee] = await Promise.all([
    publicClient.readContract({ address: transistors, abi: transistorsAbi, functionName: 'mintPrice' }),
    publicClient.readContract({ address: transistors, abi: transistorsAbi, functionName: 'protocolFee' }),
    publicClient.readContract({ address: transistors, abi: transistorsAbi, functionName: 'balanceOf', args: [account, NAND_KIND] }),
    publicClient.readContract({ address: processor, abi: tapeoutAbi, functionName: 'TAPEOUT_FEE' }),
  ]);
  const toMint = held >= gates ? 0n : gates - held;
  // The mint price and the protocol fee are both charged per transistor.
  const mintValue = toMint * (price + fee);
  return { transistors, toMint, mintValue, tapeoutFee, total: mintValue + tapeoutFee };
}

/**
 * Tape out a NAND-only circuit on an existing processor that sells transistors for OKB.
 * Returns the new circuit's id.
 */
export async function tapeout(
  c: { publicClient: PublicClient; wallet: WalletClient },
  processor: Address,
  netlist: Uint8Array,
  nIn: number,
  nOut: number,
): Promise<bigint> {
  const account = c.wallet.account!;
  const cost = await tapeoutCost(c.publicClient, processor, BigInt(netlist.length / 7), account.address);
  if (cost.toMint > 0n) {
    const hash = await c.wallet.writeContract({
      address: cost.transistors,
      abi: transistorsAbi,
      functionName: 'mint',
      args: [NAND_KIND, cost.toMint],
      value: cost.mintValue,
      account,
      chain: c.wallet.chain,
    });
    await c.publicClient.waitForTransactionReceipt({ hash });
  }
  const { request, result } = await c.publicClient.simulateContract({
    address: processor,
    abi: tapeoutAbi,
    functionName: 'tapeout',
    args: [toHex(netlist), nIn, nOut],
    value: cost.tapeoutFee,
    account,
  });
  const hash = await c.wallet.writeContract(request);
  const receipt = await c.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('tapeout failed');
  return result;
}
