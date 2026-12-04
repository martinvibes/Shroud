// The account: hidden balance, payments waiting to be collected, and the ledger.
import { useState } from 'react';
import { EXPLORER } from '../lib/deployment.ts';
import { money, shortAddress, when } from '../lib/format.ts';
import { explain, useStore, type Stage } from '../lib/store.tsx';
import { Arrow, Envelope, Money, Steps } from '../ui.tsx';

/** Shown after connecting, before the wallet has signed the key message. */
export function Unlock() {
  const { unlock, busy, wallet, error } = useStore();
  return (
    <div className="page-head narrow gate">
      <span className="kicker">One signature</span>
      <h1>
        Unlock your <em className="serif">account.</em>
      </h1>
      <p className="lede">
        Your wallet signs one message. That signature is the key to your hidden balance. It is free, it sends no transaction, and it never leaves this page.
      </p>
      <div className="note small" style={{ marginTop: 8 }}>
        Sign in with the same wallet every time. A different wallet opens a different account. Only sign this message on a Shroud site you trust.
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn big" onClick={unlock} disabled={busy}>
          {busy ? 'Waiting for your wallet' : 'Sign to unlock'}
          {busy ? null : <Arrow />}
        </button>
        <span className="small muted addr">{wallet ? shortAddress(wallet.address) : ''}</span>
      </div>
      {error ? <p className="hint bad">{error}</p> : null}
    </div>
  );
}

/** Shown once unlocked, if this wallet has no account in the pool yet. */
export function OpenAccount() {
  const { register, busy, error, symbol } = useStore();
  return (
    <div className="page-head narrow gate">
      <span className="kicker">One transaction</span>
      <h1>
        Open your <em className="serif">account.</em>
      </h1>
      <p className="lede">
        This publishes your encryption key on X Layer so people can pay you in {symbol}. It is one small transaction and it reveals nothing about your balance.
      </p>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn big" onClick={register} disabled={busy}>
          {busy ? 'Opening your account' : 'Open my account'}
          {busy ? null : <Arrow />}
        </button>
      </div>
      {error ? <p className="hint bad">{error}</p> : null}
    </div>
  );
}

export function Home() {
  const { view, symbol, pool, act, say, walletBalance } = useStore();
  const [stage, setStage] = useState<Stage>();
  const [problem, setProblem] = useState<string>();
  if (!view || !pool) return <p className="muted" style={{ padding: '48px 0' }}>Reading your account from X Layer.</p>;

  const waiting = view.pending;
  const readable = waiting.filter((e) => e.amount !== undefined);

  const collect = async () => {
    setProblem(undefined);
    try {
      const r = await act({}, setStage);
      say('Collected. Proof made in ' + ((r.provingMs ?? 0) / 1000).toFixed(1) + ' seconds.');
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setStage(undefined);
    }
  };

  type Line = { key: string; time: number; what: string; who: string; amount?: bigint; covered: boolean; sign: '+' | '−'; state?: string };
  const lines: Line[] = [
    ...view.inbox.map((e) => ({
      key: 'in' + e.index,
      time: e.time,
      what: e.isPublic ? 'Deposit' : 'Payment received',
      who: e.isPublic ? 'from ' + shortAddress(e.from) : 'from ' + shortAddress(e.from),
      amount: e.amount,
      covered: !e.isPublic,
      sign: '+' as const,
      state: e.collected ? undefined : 'Waiting to be collected',
    })),
    ...view.sent.map((s) => ({ key: 'out' + s.index, time: s.time, what: 'Payment sent', who: 'to ' + shortAddress(s.to), amount: s.amount, covered: true, sign: '−' as const })),
  ].sort((a, b) => b.time - a.time);

  return (
    <div className="stack-lg">
      <div className="cols">
        <div className="stack">
          <Envelope from={<>Shroud account<br />{symbol} on X Layer</>} postmark={view.account.verified ? 'Verified' : undefined}>
            <div className="small muted">Held for</div>
            <div className="to addr">{shortAddress(view.address)}</div>
            <div className="small muted" style={{ marginTop: 8 }}>
              Hidden balance
            </div>
            <div className="big" data-testid="balance">
              <Money value={view.state.balance} unit={symbol} covered />
            </div>
          </Envelope>
          <div className="row">
            <a className="btn" href="#/pay">
              Pay someone <Arrow />
            </a>
            <a className="btn plain" href="#/move">
              Deposit
            </a>
            <a className="btn plain" href="#/move?withdraw">
              Withdraw
            </a>
          </div>
          <p className="small muted">
            Press the covered amount to show it for a few seconds. In your wallet, not in Shroud: <span className="num">{walletBalance === undefined ? '…' : money(walletBalance)}</span> {symbol}.
          </p>
        </div>

        <div className="stack">
          {waiting.length > 0 ? (
            <section className="sheet">
              <div className="sheet-head">
                <h2>Waiting for you</h2>
                <span className="small muted">
                  {waiting.length} {waiting.length === 1 ? 'payment' : 'payments'}
                </span>
              </div>
              <div className="sheet-pad stack">
                <p>
                  <Money value={readable.reduce((a, e) => a + e.amount!, 0n)} unit={symbol} covered /> has arrived and is not in your balance yet. Collecting it takes one proof and one transaction.
                </p>
                {stage ? (
                  <Steps stage={stage} labels={{ reading: 'Reading your account', proving: 'Sealing your new balance', signing: 'Confirm in your wallet', confirming: 'Waiting for X Layer' }} />
                ) : (
                  <div className="row">
                    <button className="btn" onClick={collect} data-testid="collect">
                      Collect into my balance
                    </button>
                    <span className="small muted">You can also just pay or withdraw. Waiting payments are collected first.</span>
                  </div>
                )}
                {problem ? <p className="hint bad">{problem}</p> : null}
              </div>
            </section>
          ) : null}

          <section className="sheet">
            <div className="sheet-head">
              <h2>Ledger</h2>
              <span className="small muted">Amounts are covered on chain. Only you see them here.</span>
            </div>
            {lines.length === 0 ? (
              <p className="empty">Nothing yet. Deposit {symbol} to start, or share your address so someone can pay you.</p>
            ) : (
              <table className="ledger">
                <thead>
                  <tr>
                    <th>What</th>
                    <th className="hide-sm">When</th>
                    <th className="end">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.key}>
                      <td>
                        <div className="what">{l.what}</div>
                        <div className="small muted addr">
                          {l.who}
                          {l.state ? ', ' + l.state.toLowerCase() : ''}
                        </div>
                      </td>
                      <td className="hide-sm small muted num">{when(l.time)}</td>
                      <td className="end">
                        <span className="muted">{l.sign}</span> <Money value={l.amount} covered={l.covered} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <p className="small muted">
            Withdrawn so far: <span className="num">{money(view.withdrawn)}</span> {symbol}. Pool:{' '}
            <a href={EXPLORER + '/address/' + pool.address} target="_blank" rel="noreferrer">
              {shortAddress(pool.address)}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
