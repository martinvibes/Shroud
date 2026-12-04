// The veil: a field of drifting lines with something written into it.
//
// Each line is a row of a height map cut from the hidden text. Lying flat, the lines are
// brighter and thicker where they cross the text, so the amount reads as stripes woven into the
// cloth. Raise the map and the lines lift over the text, each one hiding the ones behind it, so
// the amount becomes a ridge under a sheet. Blur the map and the ridge softens into dunes:
// something is under there, and you cannot tell what. That is Shroud's whole promise, so it is
// the picture the product leads with.
//
// It is cheap on purpose: a few thousand `lineTo` calls a frame, no 3D library, no shader.
import { useEffect, useRef, type RefObject } from 'react';

/** What the scene should look like right now. The owner changes these; the canvas reads them every frame. */
export type VeilDrive = {
  /** 0 is a flat field. 1 is the full ridge over the text. */
  relief: number;
  /** 0 is a sharp ridge you can still read. 1 is dunes you cannot. */
  soften: number;
  /** 0 to 1: how warm the ridge glows. */
  glow: number;
};

const INK = '237, 235, 228';
const EMBER = '255, 169, 77';
const GROUND = '#0b0b0a';

type Field = { cols: number; rows: number; levels: Float32Array[] };

/** Average each cell with its neighbours, `radius` cells out, in both directions. */
function blur(src: Float32Array, cols: number, rows: number, radius: number): Float32Array {
  const pass = (input: Float32Array, horizontal: boolean) => {
    const out = new Float32Array(input.length);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let sum = 0;
        let n = 0;
        for (let k = -radius; k <= radius; k++) {
          const rr = horizontal ? r : r + k;
          const cc = horizontal ? c + k : c;
          if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
          sum += input[rr * cols + cc];
          n++;
        }
        out[r * cols + c] = sum / n;
      }
    }
    return out;
  };
  const out = pass(pass(src, true), false);
  let max = 0;
  for (const v of out) if (v > max) max = v;
  if (max > 0) for (let i = 0; i < out.length; i++) out[i] /= max;
  return out;
}

type Props = {
  /** What is written into the cloth. Leave it out for a plain drifting field. */
  text?: string;
  drive?: RefObject<VeilDrive>;
  className?: string;
  /** Where the text sits, as fractions of the canvas. */
  center?: [number, number];
  /** Fade the field out toward the top, leaving room for words above it. */
  fade?: boolean;
};

/** The size of the written text for a canvas of this size. The hero's layout uses the same rule. */
export const veilTextSize = (w: number, h: number): number => Math.min(w * (w < 700 ? 0.215 : 0.17), h * 0.26);

export function Veil({ text, drive, className, center = [0.5, 0.5], fade = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let step = 7;
    let gap = 13;
    let field: Field | undefined;
    let frame = 0;
    let visible = true;

    /** Draw the text small, one pixel per cell, and keep it at three strengths of blur. */
    const map = () => {
      const cols = Math.ceil(w / step) + 1;
      const rows = Math.ceil(h / gap) + 1;
      const base = new Float32Array(cols * rows);
      if (text) {
        const SS = 3;
        const off = document.createElement('canvas');
        off.width = cols * SS;
        off.height = rows * SS;
        const o = off.getContext('2d')!;
        o.scale((SS * cols) / w, (SS * rows) / h);
        o.fillStyle = '#fff';
        o.textAlign = 'center';
        o.textBaseline = 'middle';
        o.font = `700 ${veilTextSize(w, h)}px Geist, system-ui, sans-serif`;
        o.fillText(text, w * center[0], h * center[1]);
        const px = o.getImageData(0, 0, off.width, off.height).data;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            let sum = 0;
            for (let y = 0; y < SS; y++) for (let x = 0; x < SS; x++) sum += px[((r * SS + y) * off.width + c * SS + x) * 4 + 3];
            base[r * cols + c] = sum / (255 * SS * SS);
          }
        }
      }
      field = { cols, rows, levels: text ? [blur(base, cols, rows, 1), blur(base, cols, rows, 4), blur(base, cols, rows, 9)] : [base, base, base] };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const box = canvas.getBoundingClientRect();
      w = box.width;
      h = box.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // A narrow screen gets finer cloth, so the smaller text still has enough lines to read.
      step = w < 700 ? 3 : 5;
      gap = w < 700 ? 6 : 11;
      map();
    };

    const draw = (time: number) => {
      if (!field) return;
      const t = still ? 0 : time / 1000;
      const d = drive?.current ?? { relief: 0, soften: 0, glow: 0 };
      const { cols, rows, levels } = field;
      const s = Math.min(1, Math.max(0, d.soften)) * 2;
      const lo = levels[Math.min(2, Math.floor(s))];
      const hi = levels[Math.min(2, Math.floor(s) + 1)];
      const mix = s - Math.floor(s);
      // Dunes are lower and wider than a ridge.
      const lift = gap * (5.4 - 2.2 * d.soften) * d.relief;
      // Almost still while flat, so the written stripes stay straight. It billows once it is lifted.
      const sway = gap * (text ? 0.07 + 0.55 * d.relief * (0.4 + 0.6 * d.soften) : 0.26);
      // Lying flat, the written lines are thick stripes. Lifted, they thin out to the cloth's own weight.
      const flat = (1 - d.relief) * (1 - d.soften);
      const stripe = 1 + (gap * 0.44 - 1) * flat;
      const ys = new Float32Array(cols);
      const hs = new Float32Array(cols);

      ctx.clearRect(0, 0, w, h);
      ctx.lineJoin = 'round';
      for (let r = 0; r < rows; r++) {
        const y0 = r * gap;
        const top = fade ? Math.min(1, Math.max(0, (y0 - h * 0.42) / (h * 0.2))) : 1;
        const edge = top * top * (fade ? Math.min(1, (h - y0) / (h * 0.07)) : 1);
        const alpha = (fade ? 0 : 0.1) + (fade ? 0.22 : 0.12) * edge;
        let ridge = 0;
        ctx.beginPath();
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const height = lo[i] + (hi[i] - lo[i]) * mix;
          hs[c] = height;
          if (height > ridge) ridge = height;
          const x = c * step;
          const y = y0 - height * lift + Math.sin(x * 0.0042 + t * 0.55 + r * 0.31) * sway + Math.sin(x * 0.0113 - t * 0.37 + r * 0.83) * sway * 0.45;
          ys[c] = y;
          if (c === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        // Hide everything behind this line, then draw it. Back to front, so nearer cloth covers farther cloth.
        if (d.relief > 0.02 && ridge > 0.02) {
          ctx.lineTo(w, y0 + gap * 8);
          ctx.lineTo(0, y0 + gap * 8);
          ctx.closePath();
          ctx.fillStyle = GROUND;
          ctx.fill();
          ctx.beginPath();
          for (let c = 0; c < cols; c++) {
            if (c === 0) ctx.moveTo(0, ys[0]);
            else ctx.lineTo(c * step, ys[c]);
          }
        }
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(${INK}, ${alpha})`;
        ctx.stroke();

        // Where the line crosses what is written, it is warm: faintly at the edge, strongly at the core.
        if (ridge > 0.1 && d.glow > 0.01) {
          for (const [level, strength] of [[0.1, 0.34], [0.5, 1]] as const) {
            if (ridge <= level) continue;
            ctx.beginPath();
            let open = false;
            for (let c = 0; c < cols; c++) {
              if (hs[c] > level) {
                if (open) ctx.lineTo(c * step, ys[c]);
                else ctx.moveTo(c * step, ys[c]);
                open = true;
              } else open = false;
            }
            ctx.lineWidth = level < 0.3 ? 1 : stripe;
            ctx.strokeStyle = `rgba(${EMBER}, ${(strength * d.glow * (0.5 + 0.5 * edge)).toFixed(3)})`;
            ctx.stroke();
          }
        }
      }
    };

    const loop = (time: number) => {
      if (visible) draw(time);
      if (!still) frame = requestAnimationFrame(loop);
    };

    const sized = new ResizeObserver(() => {
      resize();
      if (still) draw(0);
    });
    sized.observe(canvas);
    const seen = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    seen.observe(canvas);
    // The ridge is cut from the display face, so wait for it before measuring.
    void document.fonts.load('700 80px Geist').then(() => {
      map();
      if (still) draw(0);
    });
    resize();
    frame = requestAnimationFrame(loop);
    if (still) {
      // No drift, but the scene still follows the scroll.
      const follow = () => draw(0);
      window.addEventListener('scroll', follow, { passive: true });
      return () => {
        window.removeEventListener('scroll', follow);
        cancelAnimationFrame(frame);
        sized.disconnect();
        seen.disconnect();
      };
    }
    return () => {
      cancelAnimationFrame(frame);
      sized.disconnect();
      seen.disconnect();
    };
  }, [text, drive, center[0], center[1], fade]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
