// Shared interface pieces.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { money } from './lib/format.ts';
import { discoverWallets, type WalletOption } from './lib/connect.ts';
import { useStore, type Stage } from './lib/store.tsx';

/** How long a revealed amount stays visible before the cover returns. */
const PEEK_MS = 8000;

/**
 * An amount of money.
 *  - `value` undefined: nobody on this screen can read it, so it is always covered.
 *  - `covered`: readable, but shown under the security tint until pressed.
 *  - `marked`: shown with the auditor's highlighter.
 */
export function Money({ value, unit, covered = false, marked = false }: { value?: bigint; unit?: string; covered?: boolean; marked?: boolean }) {
  const [shown, setShown] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (value === undefined) return <span className="cover" role="img" aria-label="Covered amount. Only the recipient and the auditor can read it." />;

  const amount = (
    <span className={'money num' + (marked ? ' marked' : '')}>
      {money(value)}
      {unit ? <span className="unit">{unit}</span> : null}
    </span>
  );
  if (!covered) return amount;

  const toggle = () => {
    window.clearTimeout(timer.current);
    setShown((s) => {
      if (!s) timer.current = window.setTimeout(() => setShown(false), PEEK_MS);
      return !s;
    });
  };
  if (shown) {
    return (
      <button type="button" className="peek" onClick={toggle} title="Cover again" style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
        {amount}
      </button>
    );
  }
  return <button type="button" className="cover" onClick={toggle} aria-label="Covered amount. Press to show it for a few seconds." title="Show" />;
}

export function Envelope({ from, postmark, children }: { from: ReactNode; postmark?: ReactNode; children: ReactNode }) {
  return (
    <div className="envelope">
      <div className="from">{from}</div>
      {postmark ? <div className="postmark">{postmark}</div> : null}
      <div className="window">{children}</div>
    </div>
  );
}

/** The switch at the top of the two pay screens. */
export function PayModes({ current }: { current: 'one' | 'run' }) {
  return (
    <nav className="seg" aria-label="How many people to pay">
      <a href="#/pay" aria-current={current === 'one' ? 'page' : undefined}>
        One person
      </a>
      <a href="#/pay/run" aria-current={current === 'run' ? 'page' : undefined}>
        Several people
      </a>
    </nav>
  );
}

export function Stamp({ allow }: { allow: boolean }) {
  return <span className={'stamp ' + (allow ? 'allow' : 'refuse')}>{allow ? 'ALLOW' : 'REFUSE'}</span>;
}

const ORDER: Stage[] = ['reading', 'approving', 'proving', 'signing', 'confirming', 'done'];

/** Progress through a money movement. `labels` picks which stages apply and what to call them. */
export function Steps({ stage, labels }: { stage: Stage; labels: Partial<Record<Stage, string>> }) {
  const at = ORDER.indexOf(stage);
  return (
    <ol className="steps" aria-live="polite">
      {ORDER.filter((s) => labels[s]).map((s) => {
        const i = ORDER.indexOf(s);
        const state = stage === 'done' || i < at ? 'done' : i === at ? 'doing' : 'todo';
        return (
          <li key={s} data-state={state}>
            <span className="tick" aria-hidden="true">
              {state === 'done' ? '✓' : ''}
            </span>
            <span>{labels[s]}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const { connect, busy } = useStore();
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  useEffect(() => discoverWallets(setWallets), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet dialog" role="dialog" aria-modal="true" aria-labelledby="connect-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 id="connect-title">Connect a wallet</h2>
          <button className="btn quiet" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="sheet-pad stack">
          {wallets.length === 0 ? (
            <p className="muted">No wallet was found in this browser. Install OKX Wallet or MetaMask, then reload this page.</p>
          ) : (
            wallets.map((w) => (
              <button
                key={w.id}
                className="btn plain block"
                style={{ justifyContent: 'flex-start' }}
                disabled={busy}
                onClick={async () => {
                  await connect(w);
                  onClose();
                }}
              >
                {w.icon ? <img src={w.icon} alt="" width={22} height={22} style={{ borderRadius: 5 }} /> : null}
                {w.name}
              </button>
            ))
          )}
          <p className="small muted">Shroud never sees your wallet key. You will be asked to switch to X Layer.</p>
        </div>
      </div>
    </div>
  );
}

/** The current hash route, like "/pay". */
export function useRoute(): string {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
