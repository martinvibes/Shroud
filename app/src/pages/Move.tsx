// Deposit into Shroud and withdraw from it. Both amounts are public.
import { useState } from 'react';
import type { Address } from 'viem';
import { isAddress, money, parseMoney, shortAddress } from '../lib/format.ts';
import { explain, useStore, type Stage } from '../lib/store.tsx';
import { WalletAsk, type Ask } from '../components/WalletAsk.tsx';
import { GAS } from '../lib/fees.ts';
import { Problem, Steps, Token, Weave } from '../ui.tsx';

export function Move({ start }: { start: 'deposit' | 'withdraw' }) {
  const { view, pool, symbol, walletBalance, allowance, deposit, act, say, busy, practice, practiceIndex, choosePool, mintTest } = useStore();
  const [mode, setMode] = useState(start);
  const [amountText, setAmountText] = useState('');
  const [toText, setToText] = useState('');
  const [stage, setStage] = useState<Stage>();
  const [problem, setProblem] = useState<string>();
  if (!view || !pool) return null;

  const amount = parseMoney(amountText);
  const capLeft = pool.accountCap > view.deposited ? pool.accountCap - view.deposited : 0n;
  const available = view.state.balance + view.pending.slice(0, 4).reduce((a, e) => a + (e.amount ?? 0n), 0n);
  const to = toText.trim() === '' ? view.address : toText.trim();

  let blocker: string | undefined;
  if (mode === 'deposit') {
    if (pool.paused) blocker = 'The pool is paused, so deposits are closed. Withdrawals still work.';
    else if (amount !== undefined && walletBalance !== undefined && amount > walletBalance) blocker = 'Your wallet only holds ' + money(walletBalance) + ' ' + symbol + '.';
    else if (amount !== undefined && amount > capLeft) blocker = 'You can deposit ' + money(capLeft) + ' ' + symbol + ' more. Deposits are capped while Shroud is unaudited.';
  } else {
    if (view.account.frozen) blocker = 'This account is frozen by the pool operator, so it cannot withdraw.';
    else if (!isAddress(to)) blocker = 'That is not a wallet address.';
    else if (amount !== undefined && amount > available) blocker = 'You only have ' + money(available) + ' ' + symbol + ' available.';
  }
  const ready = amount !== undefined && !blocker && !stage;

  // What the wallet will show, in order. The pool is only asked for an allowance it does not have.
  const sum = amount === undefined ? undefined : money(amount) + ' ' + symbol;
  const needsAllowance = allowance === undefined || (amount === undefined ? allowance === 0n : allowance < amount);
  const asks: Ask[] =
    mode === 'deposit'
      ? [
          ...(needsAllowance ? [{ what: 'Allow the pool to take ' + (sum ?? 'your ' + symbol), note: 'Asked only when the pool is not yet allowed this much.', gas: GAS.approve }] : []),
          { what: 'Deposit ' + (sum ?? symbol), note: 'Public. Anyone can see this amount.', gas: GAS.deposit },
        ]
      : [{ what: 'Withdraw ' + (sum ?? symbol), note: 'Public. It arrives at ' + (isAddress(to) ? shortAddress(to) : 'the address you give') + ' in full.', gas: GAS.withdraw }];
  const leaves = mode === 'deposit' ? (sum ?? 'The deposit') + ' and the ' + (asks.length > 1 ? 'fees.' : 'fee.') : 'Only the fee. The money comes out of Shroud.';

  const submit = async () => {
    if (!ready || amount === undefined) return;
    setProblem(undefined);
    try {
      if (mode === 'deposit') {
        await deposit(amount, setStage);
        say('Deposited. It is waiting in your account to be collected.');
      } else {
        await act({ withdraw: { amount, to: to as Address } }, setStage);
        say('Withdrawn ' + money(amount) + ' ' + symbol + ' to ' + shortAddress(to) + '.');
      }
      setAmountText('');
      window.location.hash = '/';
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setStage(undefined);
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>{mode === 'deposit' ? 'Deposit' : 'Withdraw'}</h1>
        <p className="lede">
          {mode === 'deposit' ? 'Deposits are public. What you do with the money afterwards is covered.' : 'Withdrawals are public: the amount, and where it goes.'}
        </p>
      </div>
      <form
        className="sheet sheet-pad stack narrow"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="seg" role="group" aria-label="Direction">
          <button type="button" aria-pressed={mode === 'deposit'} onClick={() => setMode('deposit')}>
            Deposit
          </button>
          <button type="button" aria-pressed={mode === 'withdraw'} onClick={() => setMode('withdraw')}>
            Withdraw
          </button>
        </div>
        <div className="field">
          <label htmlFor="amount">Amount</label>
          <div className="amount-wrap">
            <input id="amount" className="input amount" inputMode="decimal" placeholder="0.00" value={amountText} onChange={(e) => setAmountText(e.target.value)} autoComplete="off" />
            <span className="unit">
              <Token symbol={symbol} />
              {symbol}
            </span>
          </div>
          <span className="hint num">
            {mode === 'deposit'
              ? 'In your wallet: ' + (walletBalance === undefined ? '…' : money(walletBalance)) + ' ' + symbol + '. You can deposit ' + money(capLeft) + ' more.'
              : 'Available in Shroud: ' + money(available) + ' ' + symbol}
          </span>
        </div>
        {mode === 'deposit' && practice ? (
          <p className="hint">
            {symbol} is a test dollar with no value.{' '}
            <button type="button" className="textlink" onClick={() => void mintTest()} disabled={busy} data-testid="mint">
              Get 100 {symbol}
            </button>
            {busy ? <Weave size="sm" /> : null}
          </p>
        ) : null}
        {mode === 'deposit' && !practice && practiceIndex !== undefined && walletBalance === 0n ? (
          <p className="hint">
            No {symbol} in this wallet?{' '}
            <button type="button" className="textlink" onClick={() => choosePool(practiceIndex)} data-testid="practise">
              Practise with test dollars
            </button>
          </p>
        ) : null}
        {mode === 'withdraw' ? (
          <div className="field">
            <label htmlFor="to">Send to</label>
            <input id="to" className="input addr" placeholder={view.address} value={toText} onChange={(e) => setToText(e.target.value)} autoComplete="off" spellCheck={false} />
            <span className="hint">Leave empty to withdraw to your own wallet.</span>
          </div>
        ) : null}
        {blocker ? <p className="hint bad">{blocker}</p> : null}
        {stage ? null : <WalletAsk inline asks={asks} leaves={leaves} />}
        {stage ? (
          <Steps
            stage={stage}
            labels={
              mode === 'deposit'
                ? { reading: 'Checking your wallet', approving: 'Approve ' + symbol + ' in your wallet', signing: 'Confirm the deposit in your wallet', confirming: 'Waiting for X Layer' }
                : { reading: 'Reading your account', proving: 'Sealing your new balance', signing: 'Confirm in your wallet', confirming: 'Waiting for X Layer' }
            }
          />
        ) : (
          <button className="btn big block" disabled={!ready} data-testid="move">
            {mode === 'deposit' ? 'Deposit' : 'Withdraw'}
          </button>
        )}
        <Problem text={problem} />
      </form>
    </>
  );
}
