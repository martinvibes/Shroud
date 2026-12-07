// What each step costs in gas, so the app can say what the wallet is about to ask for.
//
// The numbers are what each step used on X Layer mainnet on 7 December 2026, rounded up a little.
// A step with a proof costs about 3 million gas, nearly all of it the verifier, so the amount
// being paid makes no difference. A fee is this gas times the gas price read from the chain.
import { formatEther } from 'viem';

export const GAS = {
  register: 95_000n,
  mint: 55_000n,
  approve: 50_000n,
  deposit: 145_000n,
  collect: 2_900_000n,
  pay: 3_150_000n,
  withdraw: 2_950_000n,
  /** A pay run: one proof, and about 260,000 gas for each payment in it. */
  run: (payments: number) => 3_200_000n + 260_000n * BigInt(Math.max(payments, 1)),
};

/**
 * A wallet sets its highest fee a little above the going gas price, and will not send unless the
 * account can cover that. This is how much more than the plain fee an account should hold.
 */
const HEADROOM = 13n; // tenths

export const feeOf = (gas: bigint, price: bigint) => gas * price;
export const neededFor = (gas: bigint, price: bigint) => (gas * price * HEADROOM) / 10n;

/** An OKB amount to two significant figures: 61400000000000n -> "0.000061". */
export function okbText(wei: bigint): string {
  const n = Number(formatEther(wei));
  if (n === 0) return '0';
  if (n >= 1) return n.toFixed(2);
  const places = Math.min(10, 1 - Math.floor(Math.log10(n)));
  return n.toFixed(places).replace(/0+$/, '').replace(/\.$/, '');
}
