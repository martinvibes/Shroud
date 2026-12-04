// Pay several people at once: a pay run. One proof and one transaction carry up to 12 hidden
// payments. The rulebook's answer for every line is shown before anything is proved.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Address, Hex } from 'viem';
import { RUN_SIZE, RuleRefused, judgeRun, type LineVerdict } from '@sdk/shroud.ts';
import { readAccount, type OnchainAccount } from '@sdk/wallet.ts';
import { publicClient } from '../lib/connect.ts';
import { EXPLORER } from '../lib/deployment.ts';
import { MEMO_BYTES, isAddress, memoLength, memoToField, money, parseMoney, shortAddress } from '../lib/format.ts';
import { explain, useStore, type Stage } from '../lib/store.tsx';
import { Money, PayModes, Stamp, Steps } from '../ui.tsx';

type Row = { id: number; to: string; amount: string };

/** One line of the sheet, read and checked. */
type Line = {
  row: Row;
  to?: Address;
  amount?: bigint;
  recipient?: OnchainAccount;
  /** Why this line cannot be sent as written. */
  problem?: string;
  verdict?: LineVerdict;
};

type Sent = { hash: Hex; provingMs?: number; lines: { to: Address; amount: bigint }[] };

const blank = (id: number): Row => ({ id, to: '', amount: '' });
const isEmpty = (r: Row) => r.to.trim() === '' && r.amount.trim() === '';
const people = (n: number) => (n === 1 ? '1 payment' : n + ' payments');

/** Read pasted text: one payment per line, an address and an amount in either order. */
function readPasted(text: string): { rows: { to: string; amount: string }[]; unread: number } {
  const rows: { to: string; amount: string }[] = [];
  let unread = 0;
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === '') continue;
    const address = raw.match(/0x[0-9a-fA-F]{40}/);
    const rest = address ? raw.replace(address[0], ' ') : raw;
    const amount = rest.match(/\d[\d,]*(?:\.\d+)?/);
    if (address && amount) rows.push({ to: address[0], amount: amount[0].replace(/,/g, '') });
    else unread += 1;
  }
  return { rows, unread };
}

export function PayRun() {
  const { view, pool, symbol, payRun } = useStore();
  const nextId = useRef(3);
  const [rows, setRows] = useState<Row[]>(() => [blank(0), blank(1), blank(2)]);
  const [memo, setMemo] = useState('');
  const [accounts, setAccounts] = useState<Record<string, OnchainAccount>>({});
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [pasteNote, setPasteNote] = useState<string>();
  const [stage, setStage] = useState<Stage>();
  const [problem, setProblem] = useState<string>();
  const [sent, setSent] = useState<Sent>();

  const filled = rows.filter((r) => !isEmpty(r));
  const inRun = filled.slice(0, RUN_SIZE);
  const waiting = filled.length - inRun.length;

  // Look up each address once: is it a Shroud account, and is it verified?
  const wanted = inRun.map((r) => r.to.trim().toLowerCase()).filter((a) => isAddress(a) && !accounts[a]).join(',');
  useEffect(() => {
    if (!pool || wanted === '') return;
    let live = true;
    for (const address of wanted.split(',')) {
      readAccount(publicClient, pool.address, address as Address)
        .then((account) => live && setAccounts((known) => ({ ...known, [address]: account })))
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [wanted, pool]);

  const memoField = memoLength(memo) > MEMO_BYTES ? undefined : memoToField(memo);

  const lines = useMemo<Line[]>(() => {
    if (!view || !pool) return [];
    const me = view.address.toLowerCase();
    const out: Line[] = inRun.map((row) => {
      const line: Line = { row };
      const to = row.to.trim();
      const amount = parseMoney(row.amount);
      if (to === '') line.problem = 'Add a wallet address.';
      else if (!isAddress(to)) line.problem = 'That is not a wallet address.';
      else if (to.toLowerCase() === me) line.problem = 'This is your own address.';
      else {
        line.to = to as Address;
        line.recipient = accounts[to.toLowerCase()];
        if (line.recipient && !line.recipient.registered) line.problem = 'This address has not opened a Shroud account yet, so it cannot be paid.';
      }
      if (amount !== undefined) line.amount = amount;
      else if (!line.problem) line.problem = row.amount.trim() === '' ? 'Add an amount.' : 'Enter an amount like 12.50.';
      return line;
    });
    // The rulebook is asked about the lines in order, and the day's total grows with each one.
    const complete = out.filter((l) => !l.problem && l.to && l.amount !== undefined && l.recipient);
    const today = Math.floor(Date.now() / 86_400_000);
    const carried = view.state.day === today ? view.state.daySum : 0n;
    const verdicts = judgeRun(
      pool,
      view.account,
      carried,
      complete.map((l) => ({ amount: l.amount!, memo: memoField ?? 0n, recipientVerified: l.recipient!.verified })),
    );
    complete.forEach((l, i) => (l.verdict = verdicts[i]));
    return out;
  }, [inRun.map((r) => r.id + r.to + '|' + r.amount).join(';'), accounts, view, pool, memoField]);

  if (!view || !pool) return null;

  const available = view.state.balance + view.pending.slice(0, 4).reduce((a, e) => a + (e.amount ?? 0n), 0n);
  const total = lines.reduce((a, l) => a + (l.amount ?? 0n), 0n);
  const judged = lines.filter((l) => l.verdict);
  const refused = lines.findIndex((l) => l.verdict && !l.verdict.allowed);
  const allJudged = lines.length > 0 && judged.length === lines.length;
  const verdict = refused !== -1 ? false : allJudged ? true : undefined;
  const needsMemo = lines.some((l) => l.verdict?.facts.OVER_T1);

  let blocker: string | undefined;
  if (memoField === undefined) blocker = 'The memo is too long. Keep it under ' + MEMO_BYTES + ' characters.';
  else if (total > available) blocker = 'This run adds up to ' + money(total) + ' ' + symbol + '. You have ' + money(available) + ' available.';

  const ready = allJudged && verdict === true && !blocker && !stage;

  const edit = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = () => setRows((rs) => [...rs, blank(nextId.current++)]);
  const drop = (id: number) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : [blank(nextId.current++)]));

  const usePasted = () => {
    const read = readPasted(pasted);
    if (read.rows.length === 0) {
      setPasteNote('No payments were found. Put one payment on each line: an address, then an amount.');
      return;
    }
    setRows((rs) => [...rs.filter((r) => !isEmpty(r)), ...read.rows.map((r) => ({ id: nextId.current++, ...r }))]);
    setPasteNote(read.unread > 0 ? (read.unread === 1 ? '1 line' : read.unread + ' lines') + ' could not be read and ' + (read.unread === 1 ? 'was' : 'were') + ' left out.' : undefined);
    setPasted('');
    setPasting(false);
  };

  const submit = async () => {
    if (!ready || memoField === undefined) return;
    setProblem(undefined);
    const run = lines.map((l) => ({ to: l.to!, amount: l.amount! }));
    const ids = new Set(lines.map((l) => l.row.id));
    try {
      const r = await payRun(run.map((l) => ({ ...l, memo: memoField })), setStage);
      setSent({ ...r, lines: run });
      // Anything beyond this run stays on the sheet for the next one.
      setRows((rs) => {
        const left = rs.filter((x) => !ids.has(x.id) && !isEmpty(x));
        return left.length ? left : [blank(nextId.current++), blank(nextId.current++), blank(nextId.current++)];
      });
    } catch (e) {
      setProblem(e instanceof RuleRefused ? e.message : explain(e));
    } finally {
      setStage(undefined);
    }
  };

  if (sent) {
    const sum = sent.lines.reduce((a, l) => a + l.amount, 0n);
    return (
      <div className="page-head narrow">
        <span className="kicker">
          <span className="dot" />
          Sealed and recorded
        </span>
        <h1>Sent</h1>
        <p className="lede">
          You paid {people(sent.lines.length).replace('payment', 'account')} <Money value={sum} unit={symbol} /> in total, with one proof and one transaction. The chain shows who you paid. Every amount is covered.
        </p>
        <table className="ledger run-sent">
          <thead>
            <tr>
              <th>Paid to</th>
              <th className="end">You see</th>
              <th className="end hide-sm">The chain shows</th>
            </tr>
          </thead>
          <tbody>
            {sent.lines.map((l, i) => (
              <tr key={i}>
                <td className="addr">{shortAddress(l.to)}</td>
                <td className="end">
                  <Money value={l.amount} unit={symbol} />
                </td>
                <td className="end hide-sm">
                  <Money />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="facts" style={{ marginTop: 12 }}>
          <dt>Proof</dt>
          <dd>One, made on this device in {((sent.provingMs ?? 0) / 1000).toFixed(1)} seconds</dd>
          <dt>Transaction</dt>
          <dd>
            <a href={EXPLORER + '/tx/' + sent.hash} target="_blank" rel="noreferrer">
              {shortAddress(sent.hash)}
            </a>
          </dd>
        </dl>
        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn" onClick={() => setSent(undefined)}>
            {filled.length > 0 ? 'Send the next run (' + people(Math.min(filled.length, RUN_SIZE)) + ' waiting)' : 'Start another run'}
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
        <PayModes current="run" />
        <h1>
          Pay <em className="serif">several people.</em>
        </h1>
        <p className="lede">
          Up to {RUN_SIZE} payments, one proof, one transaction. Each person sees only their own amount. The auditor can see them all. Nobody else sees any.
        </p>
      </div>
      <div className="cols run-cols">
        <form
          className="sheet stack"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="sheet-head">
            <h2>Pay run</h2>
            <span className="hint num">
              Available: {money(available)} {symbol}
            </span>
          </div>
          <div className="sheet-pad stack" style={{ paddingTop: 4 }}>
            <ol className="run">
              {rows.map((row) => {
                const at = lines.findIndex((l) => l.row.id === row.id);
                const line = at === -1 ? undefined : lines[at];
                const later = !isEmpty(row) && at === -1;
                const n = at === -1 ? '' : String(at + 1);
                const label = n ? 'Payment ' + n : 'New payment';
                const why = line?.verdict && !line.verdict.allowed ? line.verdict.reasons.join(' ') : line?.problem && (line.row.to.trim() !== '' || line.row.amount.trim() !== '') ? line.problem : undefined;
                return (
                  <li key={row.id} className={'run-line' + (later ? ' later' : '')}>
                    <span className="n num" aria-hidden="true">
                      {n}
                    </span>
                    <input className="input addr who" aria-label={label + ', pay to'} placeholder="0x… wallet address" value={row.to} onChange={(e) => edit(row.id, { to: e.target.value })} autoComplete="off" spellCheck={false} />
                    <input className="input amt" aria-label={label + ', amount in ' + symbol} inputMode="decimal" placeholder="0.00" value={row.amount} onChange={(e) => edit(row.id, { amount: e.target.value })} autoComplete="off" />
                    <span className="mark-cell">
                      {line?.verdict ? (
                        <span className={'mark ' + (line.verdict.allowed ? 'allow' : 'refuse')}>{line.verdict.allowed ? 'Passes' : 'Refused'}</span>
                      ) : later ? (
                        <span className="mark">Next run</span>
                      ) : null}
                    </span>
                    <button type="button" className="drop" onClick={() => drop(row.id)} aria-label={'Remove ' + label.toLowerCase()} title="Remove">
                      ×
                    </button>
                    {line?.recipient?.registered && !why ? <span className="why hint">{line.recipient.verified ? 'Verified Shroud account.' : 'Shroud account, not verified.'}</span> : null}
                    {why ? <span className="why hint bad">{why}</span> : null}
                  </li>
                );
              })}
            </ol>
            <div className="row between">
              <div className="row">
                <button type="button" className="btn plain" onClick={add}>
                  Add a line
                </button>
                <button type="button" className="btn quiet" onClick={() => setPasting((p) => !p)} aria-expanded={pasting}>
                  Paste a list
                </button>
              </div>
              <div className="run-total">
                <span className="hint">Total for {people(lines.length)}</span>
                <Money value={total} unit={symbol} />
              </div>
            </div>
            {pasting ? (
              <div className="field">
                <label htmlFor="paste">One payment per line: an address, then an amount</label>
                <textarea id="paste" className="input paste addr" rows={5} placeholder={'0x1111111111111111111111111111111111111111, 4.50\n0x2222222222222222222222222222222222222222, 3.00'} value={pasted} onChange={(e) => setPasted(e.target.value)} spellCheck={false} />
                <div className="row">
                  <button type="button" className="btn plain" onClick={usePasted} disabled={pasted.trim() === ''}>
                    Add these to the run
                  </button>
                </div>
              </div>
            ) : null}
            {pasteNote ? <p className="hint">{pasteNote}</p> : null}
            {waiting > 0 ? (
              <p className="note">
                One run carries up to {RUN_SIZE} payments. The first {RUN_SIZE} go now. The other {waiting} stay on this page for the next run.
              </p>
            ) : null}
            <div className="field">
              <label htmlFor="run-memo">Memo for the auditor, attached to every payment</label>
              <input id="run-memo" className="input" placeholder={needsMemo ? 'Required: an amount here is over ' + money(pool.t1) : 'Optional, for example: November pay'} value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={64} />
              <span className="hint">Encrypted. Only the auditor can read it. The people you pay cannot.</span>
            </div>
            {blocker ? <p className="hint bad">{blocker}</p> : null}
            {stage ? (
              <Steps stage={stage} labels={{ reading: 'Reading your account', proving: 'Sealing ' + (lines.length === 1 ? '1 amount' : lines.length + ' amounts') + ' in one proof', signing: 'Confirm in your wallet', confirming: 'Waiting for X Layer' }} />
            ) : (
              <button className="btn big block" disabled={!ready} data-testid="send-run">
                {lines.length > 0 ? 'Seal and send ' + people(lines.length) : 'Seal and send'}
              </button>
            )}
            {problem ? <p className="hint bad">{problem}</p> : null}
          </div>
        </form>

        <aside className="stack">
          <section className="flat sheet-pad stack">
            <div className="row between">
              <h3>What the rulebook says</h3>
              {verdict === undefined ? null : <Stamp allow={verdict} />}
            </div>
            {verdict === undefined ? (
              <p className="muted">Fill in the run and the rulebook's answer for each payment appears beside it, before anything is sent.</p>
            ) : verdict ? (
              <p className="muted">
                {lines.length === 1
                  ? 'This payment passes. Your proof will show the rulebook allowed it, without revealing the amount.'
                  : 'All ' + lines.length + ' payments pass. One proof will show the rulebook allowed each of them, without revealing any amount.'}
              </p>
            ) : (
              <div className="note refuse">
                The rulebook would refuse payment {refused + 1}, so nothing in this run can be sent.
                <ul>
                  {lines[refused].verdict!.reasons.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="small muted num">
              Each payment is checked on its own, in order. Up to {money(pool.t1)} {symbol} moves freely. Above that you must be verified and attach a memo. Above {money(pool.t2)} the person paid must be verified too. Your total for the day cannot pass {money(pool.dailyLimit)}. <a href="#/rulebook">See every case</a>
            </p>
          </section>
          <section className="flat sheet-pad stack">
            <h3>What the chain will show</h3>
            {judged.length === 0 ? (
              <p className="muted">Who you paid, and nothing about how much.</p>
            ) : (
              <ul className="run-public">
                {lines
                  .filter((l) => l.to)
                  .map((l) => (
                    <li key={l.row.id}>
                      <span>
                        {shortAddress(view.address)} paid <span className="addr">{shortAddress(l.to!)}</span>
                      </span>
                      <Money />
                    </li>
                  ))}
              </ul>
            )}
            <p className="small muted">Every cover is the same width, so the list does not hint at who was paid more.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
