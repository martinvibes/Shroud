// The rulebook: the TapeOut circuit that decides which hidden payments are allowed.
// The netlist shown and evaluated here is read live from the TapeOut processor on X Layer.
import { useMemo, useState } from 'react';
import { toHex } from 'viem';
import { PINS, factsFromBits, reasons, type Pin } from '@sdk/rulebook.ts';
import { packPins, unpackBits } from '@sdk/tap02.ts';
import { processorAbi } from '@sdk/tapeout.ts';
import { publicClient } from '../lib/connect.ts';
import { EXPLORER } from '../lib/deployment.ts';
import { money } from '../lib/format.ts';
import { explain, useStore } from '../lib/store.tsx';
import { Chip, signals } from '../components/Chip.tsx';
import { Stamp } from '../ui.tsx';

const N = PINS.length;

/** Over the second limit (bit 1) without being over the first (bit 0) cannot happen. */
const never = (v: number) => (v & 2) !== 0 && (v & 1) === 0;

export function Rulebook() {
  const { pool, symbol } = useStore();
  const [bits, setBits] = useState<number[]>(() => Array(N).fill(0));
  const [chain, setChain] = useState<string>();
  const table = useMemo(() => (pool ? Array.from({ length: 1 << N }, (_, v) => signals(pool.ruleGates, unpackBits(BigInt(v), N)).at(-1) === 1) : []), [pool]);
  if (!pool) return <p className="muted" style={{ padding: '48px 0' }}>Reading the rulebook from X Layer.</p>;

  const index = bits.reduce((a, b, i) => a | (b << i), 0);
  const verdict = table[index];
  const why = reasons(factsFromBits(bits));
  const allowed = table.filter(Boolean).length;
  const possibleAllowed = table.filter((ok, v) => ok && !never(v)).length;
  const flip = (i: number) => {
    setChain(undefined);
    setBits((b) => b.map((v, k) => (k === i ? 1 - v : v)));
  };

  const label: Record<Pin, string> = {
    OVER_T1: 'The amount is over ' + money(pool.t1) + ' ' + symbol,
    OVER_T2: 'The amount is over ' + money(pool.t2) + ' ' + symbol,
    SENDER_VERIFIED: 'The sender is verified',
    RECIPIENT_VERIFIED: 'The recipient is verified',
    TRAVEL_MEMO: 'A memo for the auditor is attached',
    SENDER_FROZEN: 'The sender is frozen',
    PAUSED: 'The pool is paused',
    OVER_DAILY: 'This takes the sender over ' + money(pool.dailyLimit) + ' ' + symbol + ' today',
  };

  const askChain = async () => {
    setChain('Asking the TapeOut processor.');
    try {
      const out = await publicClient.readContract({ address: pool.ruleProcessor, abi: processorAbi, functionName: 'eval', args: [pool.ruleId, toHex(packPins(bits))] });
      const theirs = (parseInt(out.slice(2, 4) || '0', 16) & 1) === 1;
      setChain(theirs === verdict ? 'The TapeOut processor on X Layer gives the same answer: ' + (theirs ? 'allow.' : 'refuse.') : 'The processor disagrees with this page. Do not trust this page.');
    } catch (e) {
      setChain(explain(e));
    }
  };

  return (
    <>
      <div className="page-head">
        <span className="kicker">
          <span className="dot" />
          TapeOut circuit {pool.ruleId.toString()}, read from X Layer
        </span>
        <h1>
          The <em className="serif">rulebook.</em>
        </h1>
        <p className="lede">
          Every hidden payment must pass this circuit. It takes eight yes or no facts and gives one answer. It is stored on X Layer through TapeOut, anyone can read it, and nobody can change it.
        </p>
      </div>

      <div className="stack-lg">
        <ol className="plain-rules">
          <li>
            A payment of {money(pool.t1)} {symbol} or less moves freely.
          </li>
          <li>Above that, the sender must be verified and must attach a memo that only the auditor can read.</li>
          <li>
            Above {money(pool.t2)} {symbol}, the recipient must be verified too.
          </li>
          <li>
            Nobody can send more than {money(pool.dailyLimit)} {symbol} in one day.
          </li>
          <li>Nothing moves from a frozen account, or while the pool is paused. Withdrawals are never paused.</li>
        </ol>
        <div className="chip-board">
          <Chip gates={pool.ruleGates} bits={bits} />
        </div>

        <div className="cols even">
          <section className="sheet">
            <div className="sheet-head">
              <h2>Set the facts</h2>
              <Stamp allow={verdict} />
            </div>
            <div className="sheet-pad">
              <div className="pins">
                {PINS.map((p, i) => (
                  <div className="pin" key={p}>
                    <span id={'pin-' + i}>{label[p]}</span>
                    <button className="switch" role="switch" aria-checked={bits[i] === 1} aria-labelledby={'pin-' + i} onClick={() => flip(i)} />
                  </div>
                ))}
              </div>
              {verdict ? (
                <p className="note allow" style={{ marginTop: 16 }}>
                  With these facts the payment is allowed.
                </p>
              ) : (
                <div className="note refuse" style={{ marginTop: 16 }}>
                  With these facts the payment is refused.
                  <ul>
                    {why.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="row" style={{ marginTop: 16 }}>
                <button className="btn plain" onClick={askChain}>
                  Check this case on X Layer
                </button>
                <span className="small muted" aria-live="polite">
                  {chain}
                </span>
              </div>
            </div>
          </section>

          <div className="stack">
            <section className="sheet">
              <div className="sheet-head">
                <h2>All 256 cases</h2>
                <span className="small muted">
                  {allowed} allowed, {256 - allowed} refused
                </span>
              </div>
              <div className="sheet-pad stack">
                <div className="map" role="group" aria-label="Every combination of the eight facts">
                  {table.map((ok, v) => (
                    <button
                      key={v}
                      className={never(v) ? 'never' : ok ? 'allow' : ''}
                      aria-current={v === index}
                      aria-label={'Case ' + (v + 1) + ': ' + (never(v) ? 'cannot occur' : ok ? 'allowed' : 'refused')}
                      onClick={() => {
                        setChain(undefined);
                        setBits(unpackBits(BigInt(v), N));
                      }}
                    />
                  ))}
                </div>
                <p className="small muted">
                  Each square is one combination of the eight facts. Green is allowed. Striped squares cannot occur, because an amount over the second limit is always over the first. That leaves {possibleAllowed} allowed
                  and {192 - possibleAllowed} refused. Press a square to load it.
                </p>
              </div>
            </section>

            <section className="flat sheet-pad">
              <dl className="facts">
                <dt>Processor</dt>
                <dd>
                  <a href={EXPLORER + '/address/' + pool.ruleProcessor} target="_blank" rel="noreferrer">
                    {pool.ruleProcessor}
                  </a>
                </dd>
                <dt>Circuit</dt>
                <dd>
                  Number {pool.ruleId.toString()}, {pool.ruleGates.length} NAND gates, {pool.ruleNetlist.length} bytes
                </dd>
                <dt>Pinned hash</dt>
                <dd className="small">{pool.ruleHash}</dd>
              </dl>
              <details style={{ marginTop: 14 }}>
                <summary className="small" style={{ cursor: 'pointer' }}>
                  Show the netlist bytes
                </summary>
                <p className="small num" style={{ overflowWrap: 'anywhere', marginTop: 8 }}>
                  {toHex(pool.ruleNetlist)}
                </p>
              </details>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
