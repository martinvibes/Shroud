// Shared interface pieces.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Veil } from './components/Veil.tsx';
import { EXPLORER } from './lib/deployment.ts';
import { money, shortAddress } from './lib/format.ts';
import { discoverWallets, type WalletOption } from './lib/connect.ts';
import { useStore, type Stage, type Toast } from './lib/store.tsx';

/** How long a revealed amount stays visible before the cover returns. */
const PEEK_MS = 8000;

/**
 * An amount of money.
 *  - `value` undefined: nobody on this screen can read it, so it is always covered.
 *  - `covered`: readable, but shown under the veil until pressed.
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
      <button type="button" className="peek" onClick={toggle} title="Cover again">
        {amount}
      </button>
    );
  }
  return <button type="button" className="cover" onClick={toggle} aria-label="Covered amount. Press to show it for a few seconds." title="Show" />;
}

/** A note: who it is for is printed on it, and the amount sits under the veil. */
export function Envelope({ from, postmark, children }: { from: ReactNode; postmark?: ReactNode; children: ReactNode }) {
  return (
    <div className="envelope">
      <Veil />
      <div className="from">{from}</div>
      {postmark ? <div className="postmark">{postmark}</div> : null}
      <div className="window">{children}</div>
    </div>
  );
}

export function Arrow({ down = false }: { down?: boolean }) {
  return (
    <svg className="arrow" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={down ? { rotate: '90deg' } : undefined}>
      <path d="M2.5 8h10.5M9 3.5 13.5 8 9 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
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
              {state === 'done' ? <Check /> : state === 'doing' ? <Weave size="sm" /> : null}
            </span>
            <span>{labels[s]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** A tick that draws itself. */
export function Check() {
  return (
    <svg className="check" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 8.4 6.6 11.4 12.6 4.9" pathLength={1} />
    </svg>
  );
}

/**
 * The loader: three threads of the veil with a brighter length running along each, like a
 * shuttle through cloth. It takes the colour of the text around it.
 */
export function Weave({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  return (
    <svg className={'weave ' + size} viewBox="0 0 48 20" fill="none" aria-hidden="true">
      {[4, 10, 16].map((y, i) => {
        const d = `M0 ${y}Q6 ${y - 3.4} 12 ${y}T24 ${y}T36 ${y}T48 ${y}`;
        return (
          <g key={y}>
            <path className="rail" d={d} />
            <path className="run" d={d} pathLength={100} style={{ animationDelay: i * -0.42 + 's' }} />
          </g>
        );
      })}
    </svg>
  );
}

/** A whole page or panel that is still being read from the chain. */
export function Loading({ children }: { children: ReactNode }) {
  return (
    <div className="loading" role="status">
      <Weave size="lg" />
      <p>{children}</p>
    </div>
  );
}

/** Something that went wrong, said once, where the person is looking. */
export function Problem({ text, onClose }: { text?: string; onClose?: () => void }) {
  if (!text) return null;
  return (
    <div className="problem" role="alert">
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.25" />
        <path d="M10 5.8v5.1M10 13.9v.2" />
      </svg>
      <p>{text}</p>
      {onClose ? (
        <button type="button" onClick={onClose} aria-label="Dismiss">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}

/** The message that drops in over the page after something happens, and leaves by itself. */
export function ToastView({ toast }: { toast: Toast }) {
  return (
    <div className={'toast ' + toast.kind} role={toast.kind === 'bad' ? 'alert' : 'status'} key={toast.id}>
      <span className="toast-mark" aria-hidden="true">
        {toast.kind === 'ok' ? (
          <Check />
        ) : (
          <svg viewBox="0 0 16 16" fill="none">
            <path d={toast.kind === 'bad' ? 'M8 4v5M8 11.6v.2' : 'M8 7.2V12M8 4.2v.2'} />
          </svg>
        )}
      </span>
      <span>{toast.text}</span>
      <i aria-hidden="true" />
    </div>
  );
}

const TOKENS: Record<string, string> = { USDT0: 'usdt0.png', USDG: 'usdg.png', tUSD: 'tusd.svg' };

/** A token's own mark. The test dollar's is drawn with a dashed edge, so it never passes for money. */
export function Token({ symbol, size = 18 }: { symbol: string; size?: number }) {
  const file = TOKENS[symbol];
  if (!file) return null;
  return <img className="token" src={import.meta.env.BASE_URL + 'tokens/' + file} alt="" width={size} height={size} />;
}

/** A small drawing for a panel with nothing in it yet: an envelope with its amount covered. */
export function EmptyArt() {
  return (
    <svg className="empty-art" viewBox="0 0 96 64" fill="none" aria-hidden="true">
      <rect x="6" y="8" width="84" height="48" rx="7" />
      <path d="M7 12 48 37 89 12" />
      <path className="thread" d="M30 44q4-3.4 8 0t8 0 8 0 8 0 4-2" />
    </svg>
  );
}

/** The mark: a coin drawn in the same stripes as a covered amount, with one stripe lit. */
export function Mark() {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <clipPath id="shroud-mark">
          <circle cx="32" cy="32" r="26" />
        </clipPath>
      </defs>
      <g clipPath="url(#shroud-mark)">
        <rect y="7" width="64" height="7" fill="currentColor" />
        <rect y="18" width="64" height="7" fill="currentColor" />
        <rect y="29" width="64" height="7" fill="var(--ember)" />
        <rect y="40" width="64" height="7" fill="currentColor" />
        <rect y="51" width="64" height="7" fill="currentColor" />
      </g>
    </svg>
  );
}

export function Wordmark() {
  return (
    <a className="wordmark" href="#/" aria-label="Shroud, home">
      <Mark />
      Shroud
    </a>
  );
}

const ICONS: Record<string, ReactNode> = {
  account: <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5zM7.5 10.5q2.25-1.8 4.5 0t4.5 0M7.5 14q2.25-1.8 4.5 0t4.5 0" />,
  pay: <path d="M6 18 18 6M9 6h9v9" />,
  move: <path d="M8 4v15m0 0-3.5-3.5M8 19l3.5-3.5M16 20V5m0 0-3.5 3.5M16 5l3.5 3.5" />,
  rulebook: <path d="M8 8h8v8H8zM10 4v4m4-4v4m-4 8v4m4-4v4M4 10h4m-4 4h4m8-4h4m-4 4h4" />,
  docs: <path d="M7 3.8h7.2L18 7.6v12.6H7zM14 3.8v4h4M10 12.4h5M10 16h5" />,
  auditor: <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 14.75a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5z" />,
};

const PLACES = [
  { href: '#/', path: '/', label: 'Account', icon: 'account' },
  { href: '#/pay', path: '/pay', label: 'Pay', icon: 'pay' },
  { href: '#/move', path: '/move', label: 'Move', icon: 'move' },
  { href: '#/rulebook', path: '/rulebook', label: 'Rulebook', icon: 'rulebook' },
  { href: '#/auditor', path: '/auditor', label: 'Auditor', icon: 'auditor' },
  { href: '#/docs', path: '/docs', label: 'Docs', icon: 'docs' },
];

/** Every place in the app, on a bar that floats at the bottom of the screen. */
export function Dock({ path }: { path: string }) {
  return (
    <nav className="dock" aria-label="Sections">
      {PLACES.map((p, i) => (
        <span key={p.href} style={{ display: 'contents' }}>
          {i === 3 ? <i className="sep" aria-hidden="true" /> : null}
          <a href={p.href} aria-current={path === p.path || path.startsWith(p.path + '/') ? 'page' : undefined} title={p.label}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {ICONS[p.icon]}
            </svg>
            <span>{p.label}</span>
          </a>
        </span>
      ))}
    </nav>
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
                {busy ? <Weave size="sm" /> : null}
              </button>
            ))
          )}
          <p className="small muted">Shroud never sees your wallet key. You will be asked to switch to X Layer.</p>
        </div>
      </div>
    </div>
  );
}

/**
 * Leaving: the wallet's address stands in the middle, and the veil closes over it as you reach
 * for Disconnect. Nothing is lost by leaving, and the dialog says so.
 */
export function WalletDialog({ onClose }: { onClose: () => void }) {
  const { wallet, disconnect, say, unlocked } = useStore();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!wallet) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(wallet.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // The address is on screen to copy by hand.
    }
  };

  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet dialog farewell" role="dialog" aria-modal="true" aria-labelledby="farewell-title" onClick={(e) => e.stopPropagation()}>
        <div className="farewell-coin" aria-hidden="true">
          <Mark />
        </div>
        <h2 id="farewell-title">
          Disconnect this <em className="serif">wallet?</em>
        </h2>
        <div className="who">
          <span className="addr">{shortAddress(wallet.address)}</span>
          <span className="who-veil" aria-hidden="true" />
        </div>
        <div className="who-links small">
          <button type="button" className="textlink" onClick={copy}>
            {copied ? 'Copied' : 'Copy address'}
          </button>
          <a className="textlink" href={EXPLORER + '/address/' + wallet.address} target="_blank" rel="noreferrer">
            View on the explorer
          </a>
        </div>
        <p className="muted">
          {unlocked ? 'Shroud forgets your key the moment you leave. ' : ''}Your balance stays in your account on X Layer, and {wallet.name} opens it again any time.
        </p>
        <div className="farewell-actions">
          <button type="button" className="btn" onClick={onClose} autoFocus>
            Stay connected
          </button>
          <button
            type="button"
            className="btn plain danger"
            data-testid="disconnect"
            onClick={() => {
              disconnect();
              onClose();
              say('Disconnected. Your key is gone from this tab.', 'info');
            }}
          >
            Disconnect
          </button>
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
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
