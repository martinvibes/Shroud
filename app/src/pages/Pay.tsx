// Send a hidden payment. The rulebook's verdict is shown before anything is proved.
import { useEffect, useMemo, useState } from 'react';
import type { Address } from 'viem';
import { allow, reasons, type Facts } from '@sdk/rulebook.ts';
import { RuleRefused } from '@sdk/shroud.ts';
import { readAccount, type OnchainAccount } from '@sdk/wallet.ts';
import { publicClient } from '../lib/connect.ts';
import { EXPLORER } from '../lib/deployment.ts';
import { MEMO_BYTES, isAddress, memoLength, memoToField, money, parseMoney, shortAddress } from '../lib/format.ts';
import { explain, useStore, type Receipt, type Stage } from '../lib/store.tsx';
import { Money, PayModes, Stamp, Steps } from '../ui.tsx';

export function Pay() {
  const { view, pool, symbol, act } = useStore();
  const [to, setTo] = useState('');
  const [amountText, setAmountText] = useState('');
  const [memo, setMemo] = useState('');
  const [recipient, setRecipient] = useState<OnchainAccount>();
  const [stage, setStage] = useState<Stage>();
  const [problem, setProblem] = useState<string>();
  const [receipt, setReceipt] = useState<Receipt & { to: Address; amount: bigint }>();

  const toOk = isAddress(to);
  useEffect(() => {
    setRecipient(undefined);
    if (!toOk || !pool) return;
    let live = true;
    readAccount(publicClient, pool.address, to.trim() as Address)
      .then((a) => live && setRecipient(a))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [to, toOk, pool]);

  const amount = parseMoney(amountText);
  const memoTooLong = memoLength(memo) > MEMO_BYTES;

  const facts = useMemo<Facts | undefined>(() => {
    if (!view || !pool || amount === undefined) return undefined;
    const today = Math.floor(Date.now() / 86_400_000);
    const spentToday = view.state.day === today ? view.state.daySum : 0n;
    return {
      OVER_T1: amount > pool.t1,
      OVER_T2: amount > pool.t2,
      SENDER_VERIFIED: view.account.verified,
      RECIPIENT_VERIFIED: recipient?.verified ?? false,
      TRAVEL_MEMO: memo.trim().length > 0,
      SENDER_FROZEN: view.account.frozen,
      PAUSED: pool.paused,
      OVER_DAILY: spentToday + amount > pool.dailyLimit,
    };
  }, [view, pool, amount, recipient, memo]);

  if (!view || !pool) return null;

  const available = view.state.balance + view.pending.slice(0, 4).reduce((a, e) => a + (e.amount ?? 0n), 0n);
  const verdict = facts ? allow(facts) : undefined;
  const why = facts ? reasons(facts) : [];
  const self = toOk && to.trim().toLowerCase() === view.address.toLowerCase();

  let blocker: string | undefined;
  if (!toOk) blocker = to ? 'That is not a wallet address.' : undefined;
  else if (self) blocker = 'You cannot pay yourself.';
  else if (recipient && !recipient.registered) blocker = 'This address has not opened a Shroud account yet, so it cannot be paid.';
  else if (amount !== undefined && amount > available) blocker = 'You only have ' + money(available) + ' ' + symbol + ' available.';
  else if (memoTooLong) blocker = 'The memo is too long. Keep it under ' + MEMO_BYTES + ' characters.';

  const ready = toOk && !self && recipient?.registered && amount !== undefined && amount <= available && !memoTooLong && verdict === true && !stage;

  const submit = async () => {
    if (!ready || amount === undefined) return;
    setProblem(undefined);
    try {
      const r = await act({ pay: { to: to.trim() as Address, amount, memo: memoToField(memo) } }, setStage);
      setReceipt({ ...r, to: to.trim() as Address, amount });
      setTo('');
      setAmountText('');
      setMemo('');
    } catch (e) {
      setProblem(e instanceof RuleRefused ? 'The rulebook refused this payment. ' + e.reasons.join(' ') : explain(e));
    } finally {
      setStage(undefined);
    }
  };

  if (receipt) {
    return (
      <div className="page-head narrow">
        <span className="kicker">
          <span className="dot" />
          Sealed and recorded
        </span>
        <h1>Sent</h1>
        <p className="lede">
          You paid {shortAddress(receipt.to)} <Money value={receipt.amount} unit={symbol} />. The chain shows that you paid them. The amount is covered.
        </p>
        <dl className="facts" style={{ marginTop: 12 }}>
          <dt>On the chain</dt>
          <dd>
            {shortAddress(view.address)} paid {shortAddress(receipt.to)} <Money />
          </dd>
          <dt>Proof</dt>
          <dd>Made on this device in {((receipt.provingMs ?? 0) / 1000).toFixed(1)} seconds</dd>
          <dt>Transaction</dt>
          <dd>
            <a href={EXPLORER + '/tx/' + receipt.hash} target="_blank" rel="noreferrer">
              {shortAddress(receipt.hash)}
            </a>
          </dd>
        </dl>
        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn" onClick={() => setReceipt(undefined)}>
            Pay someone else
          </button>
          <a className="btn plain" href="#/">
            Back to my account
          </a>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <PayModes current="one" />
        <h1>
          Pay <em className="serif">someone.</em>
        </h1>
        <p className="lede">They will see the amount. The auditor can see it. Nobody else can.</p>
      </div>
      <div className="cols even">
        <form
          className="sheet sheet-pad stack"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="field">
            <label htmlFor="to">Pay to</label>
            <input id="to" className="input addr" placeholder="0x…" value={to} onChange={(e) => setTo(e.target.value)} autoComplete="off" spellCheck={false} />
            {toOk && recipient?.registered ? <span className="hint">{recipient.verified ? 'Verified Shroud account.' : 'Shroud account, not verified.'}</span> : null}
          </div>
          <div className="field">
            <label htmlFor="amount">Amount</label>
            <div className="amount-wrap">
              <input id="amount" className="input amount" inputMode="decimal" placeholder="0.00" value={amountText} onChange={(e) => setAmountText(e.target.value)} autoComplete="off" />
              <span className="unit">{symbol}</span>
            </div>
            <span className="hint num">
              Available: {money(available)} {symbol}
            </span>
          </div>
          <div className="field">
            <label htmlFor="memo">Memo for the auditor</label>
            <input id="memo" className="input" placeholder={facts?.OVER_T1 ? 'Required for this amount' : 'Optional'} value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={64} />
            <span className="hint">Encrypted. Only the auditor can read it. The recipient cannot.</span>
          </div>
          {blocker ? <p className="hint bad">{blocker}</p> : null}
          {stage ? (
            <Steps stage={stage} labels={{ reading: 'Reading your account', proving: 'Sealing the amount', signing: 'Confirm in your wallet', confirming: 'Waiting for X Layer' }} />
          ) : (
            <button className="btn big block" disabled={!ready} data-testid="send">
              Seal and send
            </button>
          )}
          {problem ? <p className="hint bad">{problem}</p> : null}
        </form>

        <aside className="stack">
          <section className="flat sheet-pad stack">
            <div className="row between">
              <h3>What the rulebook says</h3>
              {verdict === undefined ? null : <Stamp allow={verdict} />}
            </div>
            {verdict === undefined ? (
              <p className="muted">Enter an amount and the rulebook's answer appears here, before anything is sent.</p>
            ) : verdict ? (
              <p className="muted">This payment passes. Your proof will show the rulebook allowed it without revealing the amount.</p>
            ) : (
              <div className="note refuse">
                The rulebook would refuse this payment.
                <ul>
                  {why.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="small muted num">
              Up to {money(pool.t1)} {symbol} moves freely. Above that the sender must be verified and attach a memo. Above {money(pool.t2)} the recipient must be verified too. The daily limit is {money(pool.dailyLimit)}.{' '}
              <a href="#/rulebook">See every case</a>
            </p>
          </section>
          <section className="flat sheet-pad stack">
            <h3>What the chain will show</h3>
            <p>
              {shortAddress(view.address)} paid {toOk ? shortAddress(to.trim()) : 'the recipient'} <Money />
            </p>
            <p className="small muted">Who paid whom is public. The amount is a sealed commitment, with a copy encrypted to the recipient and a copy encrypted to the auditor.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
