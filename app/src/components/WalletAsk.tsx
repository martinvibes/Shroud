// What the wallet is about to ask for, shown before the button is pressed: each request in order,
// its network fee, and whether the wallet holds enough OKB to pay it. A wallet that cannot pay
// shows a warning of its own with no reason given, so the reason is given here first.
import { useEffect, useState, type ReactNode } from 'react';
import { GAS, feeOf, neededFor, okbText } from '../lib/fees.ts';
import { shortAddress } from '../lib/format.ts';
import { useStore } from '../lib/store.tsx';

/** One request the wallet will show. */
export type Ask = { what: ReactNode; note?: ReactNode; gas: bigint };

const TICKS = 12;

/** Whether the connected wallet can pay for this much gas, and how many times over. */
export function useGasCheck(gas: bigint): { state: 'unknown' | 'ok' | 'low'; times: number; fee?: bigint } {
  const { okb, gasPrice } = useStore();
  if (gasPrice === undefined) return { state: 'unknown', times: 0 };
  const fee = feeOf(gas, gasPrice);
  if (okb === undefined) return { state: 'unknown', times: 0, fee };
  const needed = neededFor(gas, gasPrice);
  const times = needed === 0n ? 0 : Number(okb / needed);
  return { state: times >= 1 ? 'ok' : 'low', times, fee };
}

export function WalletAsk({ asks, leaves, inline }: { asks: Ask[]; leaves?: ReactNode; inline?: boolean }) {
  const { wallet, okb, gasPrice, readGas } = useStore();
  const [copied, setCopied] = useState(false);
  const total = asks.reduce((a, x) => a + x.gas, 0n);
  const { state, times } = useGasCheck(total);

  // Keep the reading fresh while this is on screen, so OKB sent from elsewhere shows up by itself.
  useEffect(() => {
    void readGas();
    const timer = window.setInterval(() => void readGas(), 15_000);
    return () => window.clearInterval(timer);
  }, [readGas]);

  const fee = (gas: bigint) => (gasPrice === undefined ? '…' : okbText(feeOf(gas, gasPrice)));
  const copy = async () => {
    if (!wallet) return;
    try {
      await navigator.clipboard.writeText(wallet.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // The address is in the top bar to copy by hand.
    }
  };
  const lit = Math.min(TICKS, times);

  return (
    <section className={(inline ? 'ask inline' : 'ask flat sheet-pad') + ' stack'} data-state={state} data-testid="wallet-ask" aria-label="What your wallet will ask">
      <div className="row between">
        <h3>What your wallet will ask</h3>
        <span className="ask-count">{asks.length === 1 ? '1 request' : asks.length + ' requests'}</span>
      </div>
      <ol className="ask-list">
        {asks.map((a, i) => (
          <li key={i}>
            <span className="ask-n">{i + 1}</span>
            <span className="ask-what">
              {a.what}
              {a.note ? <span className="ask-note">{a.note}</span> : null}
            </span>
            <span className="ask-fee num">
              <span className="ask-about">fee about</span> {fee(a.gas)} <span className="ask-unit">OKB</span>
            </span>
          </li>
        ))}
      </ol>
      {leaves ? (
        <p className="ask-leaves">
          <span className="ask-label">Leaves your wallet</span>
          <span>{leaves}</span>
        </p>
      ) : null}
      <div className="ask-tank">
        <div className="ask-gauge" aria-hidden="true">
          {Array.from({ length: TICKS }, (_, i) => (
            <i key={i} className={i < lit ? 'on' : undefined} />
          ))}
        </div>
        {state === 'unknown' ? (
          <p className="ask-say">Checking the OKB in your wallet.</p>
        ) : state === 'ok' ? (
          <p className="ask-say">
            Your wallet holds <b className="num">{okbText(okb!)} OKB</b> for network fees. Enough to do this {times > 50 ? 'more than 50 times' : times === 1 ? 'once' : 'about ' + times + ' times'}.
          </p>
        ) : (
          <p className="ask-say">
            <b>Not enough OKB for the network fee.</b> Your wallet holds <span className="num">{okbText(okb!)}</span> OKB and this needs about{' '}
            <span className="num">{gasPrice === undefined ? '…' : okbText(neededFor(total, gasPrice))}</span>. Your wallet will warn you or refuse. Send a little OKB on X Layer to{' '}
            {wallet ? (
              <button type="button" className="textlink num" onClick={copy}>
                {copied ? 'copied' : shortAddress(wallet.address) + ' (copy)'}
              </button>
            ) : (
              'this wallet'
            )}
            .{!gasPrice ? '' : ' 0.001 OKB covers about ' + (10n ** 15n / neededFor(GAS.pay, gasPrice)).toString() + ' hidden payments.'} This updates by itself when it arrives.
          </p>
        )}
      </div>
    </section>
  );
}
