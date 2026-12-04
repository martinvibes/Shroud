// Motion: smooth scrolling, things that rise into place on first sight, and scenes that are
// driven by how far the reader has scrolled.
import Lenis from 'lenis';
import { useEffect, useRef, type RefObject } from 'react';

export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let lenis: Lenis | undefined;

/** Ease the wheel for the whole page. Off for readers who asked for less motion. */
export function useSmoothScroll(): void {
  useEffect(() => {
    if (reducedMotion()) return;
    lenis = new Lenis({ lerp: 0.09 });
    let frame = 0;
    const tick = (time: number) => {
      lenis?.raf(time);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      lenis?.destroy();
      lenis = undefined;
    };
  }, []);
}

export function scrollToTop(): void {
  if (lenis) lenis.scrollTo(0, { immediate: true });
  else window.scrollTo(0, 0);
}

export function scrollToId(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { duration: 1.6 });
  else el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/**
 * Mark `[data-reveal]` elements and `.lines` headlines as shown the first time they come on
 * screen. The stylesheet does the rest. One observer serves the whole page, including what
 * React adds later.
 */
export function useReveal(): void {
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          (e.target as HTMLElement).dataset.shown = '';
          seen.unobserve(e.target);
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.04 },
    );
    const scan = () => document.querySelectorAll('[data-reveal]:not([data-shown]), .lines:not([data-shown])').forEach((el) => seen.observe(el));
    scan();
    const added = new MutationObserver(scan);
    added.observe(document.body, { childList: true, subtree: true });
    return () => {
      seen.disconnect();
      added.disconnect();
    };
  }, []);
}

/**
 * Call `on` every frame with how far `track` has scrolled past the top of the screen: 0 when its
 * top reaches the top, 1 when its bottom reaches the bottom. The value is eased, so a scene
 * driven by it settles instead of snapping.
 */
export function useScrub(track: RefObject<HTMLElement | null>, on: (progress: number) => void): void {
  const handler = useRef(on);
  handler.current = on;
  useEffect(() => {
    const ease = reducedMotion() ? 1 : 0.11;
    let frame = 0;
    let eased = -1;
    const tick = () => {
      const el = track.current;
      if (el) {
        const box = el.getBoundingClientRect();
        const span = box.height - window.innerHeight;
        const raw = span > 0 ? Math.min(1, Math.max(0, -box.top / span)) : 0;
        eased = eased < 0 ? raw : eased + (raw - eased) * ease;
        if (Math.abs(raw - eased) < 0.0003) eased = raw;
        handler.current(eased);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [track]);
}

/** 0 before `from`, 1 after `to`, eased in between. */
export function span(value: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return 1 - Math.pow(1 - t, 3);
}
