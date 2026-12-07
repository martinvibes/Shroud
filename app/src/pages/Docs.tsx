// The docs: what Shroud is, how to use it, and what it does and does not hide, on one page.
import { useEffect, useState, type ReactNode } from 'react';
import { deployment, EXPLORER } from '../lib/deployment.ts';
import { money, shortAddress } from '../lib/format.ts';
import { scrollToId } from '../lib/motion.ts';
import { useStore } from '../lib/store.tsx';
import { Arrow, Money, Stamp, Token } from '../ui.tsx';

const SECTIONS = [
  ['what', 'What Shroud is'],
  ['start', 'Start in two minutes'],
  ['payment', 'How a payment works'],
  ['rulebook', 'The rulebook'],
  ['hidden', 'What is hidden'],
  ['auditor', 'Auditor and operator'],
  ['contracts', 'On X Layer'],
  ['limits', 'Limits and risks'],
  ['questions', 'Questions'],
] as const;

/** The section nearest the top of the screen, for the menu at the side. */
function useCurrentSection(): string {
  const [current, setCurrent] = useState<string>(SECTIONS[0][0]);
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent(e.target.id);
      },
      { rootMargin: '-18% 0px -72% 0px' },
    );
    for (const [id] of SECTIONS) {
      const el = document.getElementById(id);
      if (el) seen.observe(el);
    }
    return () => seen.disconnect();
  }, []);
  return current;
}

/** An address with a link to the explorer and a button that copies it. */
function Address({ value }: { value: string }) {
  const { say } = useStore();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      say('Address copied.', 'info');
    } catch {
      // It is on screen to copy by hand.
    }
  };
  return (
    <span className="docs-addr">
      <a className="addr" href={EXPLORER + '/address/' + value} target="_blank" rel="noreferrer" title={value}>
        {shortAddress(value)}
      </a>
      <button type="button" onClick={copy} aria-label={'Copy ' + value} title="Copy">
        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.8" />
          <path d="M10.5 3.2H4.6a1.4 1.4 0 0 0-1.4 1.4v5.9" />
        </svg>
      </button>
    </span>
  );
}

function Section({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="docs-section" data-reveal>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function Docs() {
  const { pool, symbol } = useStore();
  const current = useCurrentSection();
  const t1 = pool ? money(pool.t1) : '5.00';
  const t2 = pool ? money(pool.t2) : '20.00';
  const daily = pool ? money(pool.dailyLimit) : '50.00';
  const unit = symbol || 'dollars';

  return (
    <div className="docs">
      <aside className="docs-nav" aria-label="On this page">
        {SECTIONS.map(([id, label]) => (
          <button key={id} type="button" aria-current={current === id ? 'true' : undefined} onClick={() => scrollToId(id)}>
            {label}
          </button>
        ))}
      </aside>

      <article className="docs-body">
        <header className="docs-head">
          <h1>
            How Shroud <em className="serif">works.</em>
          </h1>
          <p className="lede">Confidential stablecoin payments on X Layer. Everyone can see who you paid. Nobody can see how much.</p>
        </header>

        <Section id="what" title="What Shroud is">
          <p>
            Every payment on X Layer is public. Anyone you pay can see your whole balance and history. That rules out payroll, supplier payments and
            most ordinary transfers.
          </p>
          <p>
            Shroud keeps the amount and your balance hidden, and leaves the parties public. It is confidential, not anonymous, so it is not a mixer. A
            public rulebook decides which payments are allowed, and one auditor key can read every amount.
          </p>
          <div className="docs-example" aria-label="What the chain shows for a Shroud payment">
            <span className="small muted">What the chain shows</span>
            <p>
              <span className="addr">0x4ebF…f054</span> paid <span className="addr">0xb6e0…9A18</span> <Money />
            </p>
          </div>
        </Section>

        <Section id="start" title="Start in two minutes">
          <ol className="docs-steps">
            <li>
              <strong>Connect a wallet on X Layer.</strong> OKX Wallet or MetaMask. You need a little OKB for gas, well under a cent per action.
            </li>
            <li>
              <strong>Pick a pool</strong> at the top right. <Token symbol="USDT0" /> USDT0 and <Token symbol="USDG" /> USDG are real stablecoins.{' '}
              <Token symbol="tUSD" /> tUSD is a test dollar with no value that anyone can mint, so you can try everything for free.
            </li>
            <li>
              <strong>Sign to unlock.</strong> One free signature. Your Shroud key is made from it and kept in this tab's memory only.
            </li>
            <li>
              <strong>Open your account.</strong> One small transaction for each pool, so people can pay you there.
            </li>
            <li>
              <strong>Deposit, then pay.</strong> In the tUSD pool, press "Get 100 tUSD" on the Move page first.
            </li>
          </ol>
          <p>
            <a className="btn" href="#/">
              Open the app <Arrow />
            </a>
          </p>
        </Section>

        <Section id="payment" title="How a payment works">
          <ol className="docs-steps">
            <li>
              <strong>Deposit.</strong> You move a stablecoin into the pool. This amount is public.
            </li>
            <li>
              <strong>Pay.</strong> Your browser proves, in about a second, that you have the balance, that the amount is encrypted correctly to the
              recipient and to the auditor, and that the rulebook allowed it. The chain stores the payment without the amount.
            </li>
            <li>
              <strong>Collect.</strong> The recipient folds the payment into their own hidden balance with their own proof.
            </li>
            <li>
              <strong>Withdraw.</strong> You move money out to any address. This amount is public.
            </li>
          </ol>
          <p>
            A <strong>pay run</strong> pays up to 12 accounts with one proof and one transaction. Each person can open only their own amount. The
            rulebook is asked about every payment in the run, and if it refuses one, nobody is paid.
          </p>
          <p>
            Nothing is kept in your browser's storage. Every secret comes from one wallet signature and counters the pool stores, so the same wallet
            rebuilds your balance on any device.
          </p>
        </Section>

        <Section id="rulebook" title="The rulebook">
          <p>
            The rules are a circuit of {pool ? pool.ruleGates.length : 15} NAND gates, taped out on a TapeOut processor on X Layer
            {pool ? ' as circuit ' + pool.ruleId.toString() : ''}. Every payment's proof runs this exact circuit on facts that stay private, and the
            pool rejects a proof made for any other rule.
          </p>
          <ul className="docs-rules">
            <li>
              <Stamp allow /> <span>Up to {t1} {unit}: moves freely.</span>
            </li>
            <li>
              <Stamp allow /> <span>Above {t1}: the sender must be verified and attach a memo for the auditor.</span>
            </li>
            <li>
              <Stamp allow /> <span>Above {t2}: the recipient must be verified too.</span>
            </li>
            <li>
              <Stamp allow={false} /> <span>More than {daily} in one day, a frozen sender, or a paused pool.</span>
            </li>
          </ul>
          <pre className="docs-code">
            {`ALLOW = not PAUSED and not SENDER_FROZEN and not OVER_DAILY
        and (not OVER_T1 or (SENDER_VERIFIED and TRAVEL_MEMO))
        and (not OVER_T2 or RECIPIENT_VERIFIED)`}
          </pre>
          <p>
            The chain never learns which side of a threshold a payment was on. You can test all 256 cases of the circuit against the chain yourself.
          </p>
          <p>
            <a className="btn plain" href="#/rulebook">
              Open the rulebook <Arrow />
            </a>
          </p>
        </Section>

        <Section id="hidden" title="What is hidden">
          <dl className="docs-table">
            <dt>Amounts of payments</dt>
            <dd>Hidden. Only the sender, the recipient and the auditor can read them.</dd>
            <dt>Your balance</dt>
            <dd>Hidden. Only you can read it.</dd>
            <dt>Who paid whom</dt>
            <dd>Public.</dd>
            <dt>Deposits and withdrawals</dt>
            <dd>Public, amounts included.</dd>
            <dt>Memos</dt>
            <dd>Encrypted for the auditor.</dd>
          </dl>
        </Section>

        <Section id="auditor" title="Auditor and operator">
          <p>
            <strong>The auditor</strong> holds one key that reads every amount and memo in a pool. Nobody else can. The key cannot be rotated, so old
            payments stay readable.
          </p>
          <p>
            <strong>The operator</strong> can mark accounts verified or frozen, pause hidden payments, change limits, and propose a new rulebook behind
            a timelock. The operator cannot move anyone's funds, and a pause never blocks withdrawals.
          </p>
          <p>In this deployment one wallet is both the operator and the auditor.</p>
          <p>
            <a className="btn plain" href="#/auditor">
              Open the auditor's view <Arrow />
            </a>
          </p>
        </Section>

        <Section id="contracts" title="On X Layer">
          {deployment ? (
            <dl className="docs-table">
              {deployment.pools.map((p) => (
                <span key={p.address} style={{ display: 'contents' }}>
                  <dt>
                    <Token symbol={p.symbol} /> {p.symbol} pool{p.test ? ', test dollars' : ''}
                  </dt>
                  <dd>
                    <Address value={p.address} />
                  </dd>
                </span>
              ))}
              <dt>Rulebook</dt>
              <dd>
                Circuit {deployment.rule.id} on <Address value={deployment.rule.processor} />
              </dd>
              <dt>Verifier, single payment</dt>
              <dd>
                <Address value={deployment.verifier} />
              </dd>
              {deployment.payrollVerifier ? (
                <>
                  <dt>Verifier, pay run</dt>
                  <dd>
                    <Address value={deployment.payrollVerifier} />
                  </dd>
                </>
              ) : null}
              <dt>Operator and auditor</dt>
              <dd>
                <Address value={deployment.operator} />
              </dd>
            </dl>
          ) : (
            <p>This build does not know a deployment.</p>
          )}
          <p>
            The source is at{' '}
            <a className="textlink" href="https://github.com/martinvibes/Shroud" target="_blank" rel="noreferrer">
              github.com/martinvibes/Shroud
            </a>
            .
          </p>
        </Section>

        <Section id="limits" title="Limits and risks">
          <ul className="docs-list">
            <li>
              <strong>Unaudited.</strong> The contracts, circuits and verifiers have not been audited. Deposits are capped at 100 per account and 5,000
              per pool.
            </li>
            <li>
              <strong>Confidential, not anonymous.</strong> Senders, recipients, deposits and withdrawals are public by design.
            </li>
            <li>
              <strong>Smart-contract wallets</strong> cannot open an account yet, because the key comes from a wallet signature.
            </li>
            <li>
              <strong>TapeOut itself is unaudited.</strong> Shroud pins the rulebook's netlist hash and refuses to act if it changes.
            </li>
            <li>
              <strong>Proving</strong> has been measured on desktop Chrome. Phones have not been tested.
            </li>
          </ul>
        </Section>

        <Section id="questions" title="Questions">
          <div className="docs-faq">
            <details>
              <summary>Do I need USDT0 or USDG to try it?</summary>
              <p>No. Pick the tUSD pool and mint test dollars for free. You only need a little OKB for gas.</p>
            </details>
            <details>
              <summary>What does it cost?</summary>
              <p>
                Only X Layer's network fee, paid in OKB. At the usual gas price a hidden payment is about 0.00006 OKB, a pay run of 12 about 0.00013, and opening an account or depositing a few millionths. Before every step, "What your wallet
                will ask" shows the fee and whether your wallet holds enough OKB.
              </p>
            </details>
            <details>
              <summary>Is this a mixer?</summary>
              <p>No. Who paid whom is always public, and an auditor can read every amount. Only the amounts and balances are hidden from everyone else.</p>
            </details>
            <details>
              <summary>What am I signing when I unlock?</summary>
              <p>A fixed message. It costs nothing and sends no transaction. Your Shroud key is made from the signature, so use the same wallet every time.</p>
            </details>
            <details>
              <summary>What if I lose my device?</summary>
              <p>Nothing is stored on it. Connect the same wallet anywhere, sign to unlock, and your balance is rebuilt from the chain.</p>
            </details>
            <details>
              <summary>Why was my payment refused?</summary>
              <p>
                The app checks the rulebook before you send and tells you which rule stopped it. Most often the amount is over {t1} {unit} from an
                unverified account, or over the daily limit of {daily}.
              </p>
            </details>
          </div>
        </Section>
      </article>
    </div>
  );
}
