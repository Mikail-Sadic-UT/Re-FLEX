"use client";

import { useEffect, useRef } from "react";
import { ADC_MAX, MultiRing, NUM_CHANNELS } from "@/lib/ringBuffer";

export const CHANNEL_COLORS = Array.from(
  { length: NUM_CHANNELS },
  (_, i) => `hsl(${(i * 360) / NUM_CHANNELS + 10} 80% 62%)`,
);

export interface ChartOptions {
  windowSec: number;
  sampleRate: number; // stable samples/s per channel used for the time axis
  paused: boolean;
  mode: "stacked" | "overlay";
  autoScale: boolean;
  visible: boolean[];
  limitFps: boolean; // skip frames so 120 Hz+ displays draw ~60 fps
  dprCap: number; // max canvas pixels per CSS pixel (lower = cheaper, softer)
}

export interface HoverInfo {
  values: number[]; // value of every channel at the cursor
  secondsAgo: number; // how far back from the display edge the cursor is
}

interface Props {
  ring: MultiRing;
  options: ChartOptions;
  onHover?: (info: HoverInfo | null) => void;
}

const LABEL_W = 44;
/**
 * The chart plays data back ~200 ms behind real time at a constant speed, so
 * network jitter (samples arriving in bursts) doesn't make the trace stutter.
 */
const DELAY_S = 0.2;
/**
 * Frame limiter: skip display frames that come sooner than this after the last
 * drawn one. 12 ms halves a 120 Hz display to a steady 60 fps while leaving
 * 60/75 Hz displays at their full rate (13-17 ms between frames).
 */
const MIN_FRAME_MS = 12;
/**
 * Points drawn per channel. One visible channel always gets SOLO_POINTS (max
 * resolution). With 2+ channels the total drawn follows a power curve from
 * ALL_TOTAL (every channel) down to TWO_TOTAL (two channels), split evenly:
 * 8 -> 400 each, 4 -> ~455, 3 -> ~475, 2 -> 500. Fewer channels means taller
 * lanes, so each point costs more to rasterize; the total has to fall as
 * channels hide. Windows with fewer samples than the share draw every sample.
 */
const SOLO_POINTS = 2000;
/** Fraction of the plot height a lone channel's trace may use. */
const SOLO_HEIGHT = 0.5;
const ALL_TOTAL = 3200; // 8 channels
const TWO_TOTAL = 1000; // 2 channels
const POINTS_EXP = Math.log(TWO_TOTAL / 2 / (ALL_TOTAL / NUM_CHANNELS)) / Math.log(NUM_CHANNELS / 2);

export default function LiveChart({ ring, options, onHover }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const optsRef = useRef(options);
  const hoverCb = useRef(onHover);
  const mouseX = useRef<number | null>(null);
  const renderT = useRef(0); // when React last re-rendered this chart (debug)

  // keep latest props visible to the draw loop (no loop restart on change)
  useEffect(() => {
    optsRef.current = options;
    hoverCb.current = onHover;
    renderT.current = performance.now();
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let hovering = false;
    let lastEmit = 0;
    let playhead = 0; // float index (in samples) of the newest sample being displayed
    let lastT = performance.now();
    // ?debug in the URL: on-canvas readout of frame pacing and draw cost
    const debug = new URLSearchParams(window.location.search).has("debug");
    const frameDts: number[] = [];
    const drawMs: number[] = [];
    const spikes: string[] = [];

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, optsRef.current.dprCap);
      const r = canvas.getBoundingClientRect();
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const onMove = (e: PointerEvent) => {
      mouseX.current = e.clientX - canvas.getBoundingClientRect().left;
    };
    const onLeave = () => {
      mouseX.current = null;
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);

    const emitHover = (back: number | null, offset: number, ageSec: number) => {
      const cb = hoverCb.current;
      if (!cb) return;
      if (back === null) {
        if (hovering) {
          hovering = false;
          cb(null);
        }
        return;
      }
      const now = performance.now();
      if (now - lastEmit < 40) return; // ~25 Hz is plenty for the labels
      lastEmit = now;
      hovering = true;
      cb({
        values: Array.from({ length: NUM_CHANNELS }, (_, c) => ring.at(c, offset + back)),
        secondsAgo: ageSec,
      });
    };

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const o = optsRef.current;
      if (Math.min(window.devicePixelRatio || 1, o.dprCap) !== dpr) resize();
      // skipped frames leave lastT alone, so the playhead's dt just accumulates
      if (o.limitFps && performance.now() - lastT < MIN_FRAME_MS) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const now = performance.now();
      const dt = Math.min(0.1, (now - lastT) / 1000);
      if (debug) {
        const gap = now - lastT;
        frameDts.push(gap);
        if (frameDts.length > 120) frameDts.shift();
        // a spike = frame took >1.5x the recent average; note how long ago
        // React last re-rendered (a small number points at React)
        const mean = frameDts.reduce((x, y) => x + y, 0) / frameDts.length;
        if (frameDts.length > 30 && gap > mean * 1.5 && gap > 12) {
          spikes.push(`${gap.toFixed(0)}ms (react ${(now - renderT.current).toFixed(0)}ms ago)`);
          if (spikes.length > 4) spikes.shift();
        }
      }
      lastT = now;

      const rate = o.sampleRate > 1 ? o.sampleRate : 100;
      const total = ring.total;

      // Advance the playhead at the nominal rate, gently steered toward
      // "newest sample minus DELAY_S" so it neither starves nor drifts.
      if (!o.paused) {
        const err = total - DELAY_S * rate - playhead;
        if (Math.abs(err) > rate * 1.5) {
          playhead = Math.max(0, total - DELAY_S * rate); // far off: resync
        } else {
          const gain = Math.max(-0.3, Math.min(0.5, err / (rate * 0.5)));
          playhead += dt * rate * (1 + gain);
        }
      }
      playhead = Math.max(0, Math.min(playhead, total - 1));
      const base = Math.floor(playhead);
      const frac = playhead - base; // sub-sample scroll position
      const offset = Math.max(0, total - 1 - base);
      const avail = Math.max(0, ring.length - offset);

      const cap = ring.cap;
      const newest = ring.newest;

      const chans = o.visible.flatMap((v, i) => (v ? [i] : []));
      const plotX = LABEL_W;
      const plotW = Math.max(1, w - LABEL_W - 6);
      // per-channel point count for the number of visible channels (see POINTS_EXP)
      const maxPoints = chans.length <= 1
        ? SOLO_POINTS
        : (ALL_TOTAL / NUM_CHANNELS) * (NUM_CHANNELS / chans.length) ** POINTS_EXP;
      const spanSamples = o.windowSec * rate;
      const ppS = plotW / spanSamples; // pixels per sample (fixed => no rescaling)
      const n = Math.min(Math.ceil(spanSamples) + 2, avail);
      const xOfAge = (age: number) => plotX + plotW - age * ppS;

      const lanes = o.mode === "stacked" ? Math.max(1, chans.length) : 1;
      const laneH = h / lanes;

      // cursor position -> sample index (counted back from the newest displayed)
      let hoverBack: number | null = null;
      const mx = mouseX.current;
      if (n >= 2 && mx !== null && mx >= plotX && mx <= plotX + plotW) {
        const raw = (plotX + plotW - mx) / ppS - frac;
        if (raw <= n - 1 + 0.5) hoverBack = Math.min(n - 1, Math.max(0, Math.round(raw)));
      }
      emitHover(hoverBack, offset, hoverBack === null ? 0 : (hoverBack + frac) / rate);

      // time grid
      ctx.font = "10px var(--font-geist-mono), monospace";
      ctx.textBaseline = "top";
      const step = o.windowSec > 10 ? 5 : o.windowSec > 4 ? 2 : 1;
      for (let s = 0; s <= o.windowSec; s += step) {
        const x = plotX + plotW - (s / o.windowSec) * plotW;
        ctx.strokeStyle = "rgba(255,255,255,0.06)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.textAlign = "center";
        ctx.fillText(s === 0 ? "now" : `-${s}s`, Math.min(Math.max(x, plotX + 10), w - 14), h - 12);
      }

      if (chans.length === 0 || n < 2) {
        ctx.fillStyle = "rgba(255,255,255,0.4)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "14px var(--font-geist-sans), sans-serif";
        ctx.fillText(
          chans.length === 0 ? "No channels selected" : "Waiting for data…",
          w / 2,
          h / 2,
        );
        return;
      }

      // cursor line
      if (hoverBack !== null) {
        const cx = Math.round(xOfAge(hoverBack + frac)) + 0.5;
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, h - 18);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // overlay axis labels follow the (possibly shrunk) plot area
      let overlayTop = 4;
      let overlayBot = h - 18;

      chans.forEach((ch, li) => {
        const laneIdx = o.mode === "stacked" ? li : 0;
        let top = laneIdx * laneH + 4;
        const bot = (laneIdx + 1) * laneH - (o.mode === "stacked" ? 16 : 18);
        let ph = Math.max(10, bot - top);
        if (chans.length === 1) {
          // a single full-height trace is the most expensive to rasterize
          // (long vertical strokes), so use only part of the height, centred
          const full = ph;
          ph = full * SOLO_HEIGHT;
          top += (full - ph) / 2;
        }
        if (o.mode === "overlay") {
          overlayTop = top;
          overlayBot = top + ph;
        }

        // y range
        let lo = 0;
        let hi = ADC_MAX;
        if (o.autoScale) {
          lo = Infinity;
          hi = -Infinity;
          const stride = Math.max(1, Math.floor(n / 800));
          for (let i = 0; i < n; i += stride) {
            const v = ring.at(ch, offset + i);
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
          const pad = Math.max(8, (hi - lo) * 0.1);
          lo -= pad;
          hi += pad;
        }
        const yOf = (v: number) => top + ph - ((v - lo) / (hi - lo)) * ph;

        if (o.mode === "stacked") {
          ctx.strokeStyle = "rgba(255,255,255,0.08)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(plotX, (laneIdx + 1) * laneH - 0.5);
          ctx.lineTo(w, (laneIdx + 1) * laneH - 0.5);
          ctx.stroke();
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillStyle = CHANNEL_COLORS[ch];
          ctx.font = "600 11px var(--font-geist-mono), monospace";
          ctx.fillText(`CH${ch + 1}`, 6, top + 2);
        }

        // trace (clipped to the plot area so the sub-sample scroll doesn't spill)
        ctx.save();
        ctx.beginPath();
        ctx.rect(plotX, 0, plotW + 1, h);
        ctx.clip();

        ctx.strokeStyle = CHANNEL_COLORS[ch];
        ctx.lineWidth = 1.25;
        ctx.lineJoin = "round";
        ctx.beginPath();

        const arr = ring.data[ch];
        const at = (i: number) => {
          let k = newest - offset - i;
          if (k < 0) k += cap;
          return arr[k];
        };

        // Fixed point budget per window: longer windows bucket several samples
        // into one point. Even buckets draw their max and odd ones their min,
        // so both sides of the signal show. The choice depends only on the
        // absolute bucket number (never on the previous bucket or where the
        // window starts), so nothing flips while the chart scrolls or fills.
        const B = Math.max(1, spanSamples / maxPoints); // 1 = every sample
        if (B === 1) {
          for (let i = 0; i < n; i++) {
            const x = xOfAge(i + frac);
            const y = yOf(at(i));
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        } else {
          const oldestWin = Math.max(0, base - n + 1);
          const oldestAvail = Math.max(0, base - (avail - 1));
          let started = false;
          for (let k = Math.floor(oldestWin / B); k <= Math.floor(base / B); k++) {
            const a0 = Math.max(Math.ceil(k * B), oldestAvail);
            const a1 = Math.min(Math.ceil((k + 1) * B) - 1, base);
            if (a1 < a0) continue;
            const wantMax = k % 2 === 0;
            let v = wantMax ? -Infinity : Infinity;
            for (let a = a0; a <= a1; a++) {
              const s = at(base - a);
              if (wantMax ? s > v : s < v) v = s;
            }
            const x = xOfAge(base - (a0 + a1) / 2 + frac);
            if (!started) {
              ctx.moveTo(x, yOf(v));
              started = true;
            } else {
              ctx.lineTo(x, yOf(v));
            }
          }
        }
        ctx.stroke();

        // marker on the line at the cursor
        if (hoverBack !== null) {
          ctx.fillStyle = CHANNEL_COLORS[ch];
          ctx.strokeStyle = "#0a0e13";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(xOfAge(hoverBack + frac), yOf(ring.at(ch, offset + hoverBack)), 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fill();
        }
        ctx.restore();

        // y-axis labels
        ctx.fillStyle = "rgba(255,255,255,0.3)";
        ctx.font = "9px var(--font-geist-mono), monospace";
        ctx.textAlign = "left";
        if (o.mode === "stacked") {
          ctx.textBaseline = "top";
          ctx.fillText(String(Math.round(hi)), 6, top + 16);
          ctx.textBaseline = "bottom";
          ctx.fillText(String(Math.round(lo)), 6, top + ph);
        }
      });

      if (o.mode === "overlay") {
        ctx.fillStyle = "rgba(255,255,255,0.3)";
        ctx.font = "9px var(--font-geist-mono), monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(o.autoScale ? "auto" : String(ADC_MAX), 6, overlayTop);
        ctx.textBaseline = "bottom";
        ctx.fillText(o.autoScale ? "" : "0", 6, overlayBot);
      }

      if (debug) {
        drawMs.push(performance.now() - now);
        if (drawMs.length > 120) drawMs.shift();
        const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
        const lines = [
          `canvas ${canvas.width}x${canvas.height}  dpr ${dpr}  css ${Math.round(w)}x${Math.round(h)}`,
          `frame ${avg(frameDts).toFixed(1)}ms avg  ${Math.max(...frameDts).toFixed(0)}ms max  (${(1000 / avg(frameDts)).toFixed(0)} fps)`,
          `draw (cpu) ${avg(drawMs).toFixed(1)}ms avg  ${Math.max(...drawMs).toFixed(1)}ms max`,
          `n ${n}  ch ${chans.length}  pts/ch ${Math.round(maxPoints)}`,
          ...spikes.map((x) => `spike ${x}`),
        ];
        ctx.font = "11px var(--font-geist-mono), monospace";
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
        lines.forEach((l, i) => {
          ctx.fillStyle = "rgba(0,0,0,0.6)";
          ctx.fillRect(w - 6 - ctx.measureText(l).width - 4, 2 + i * 14, ctx.measureText(l).width + 8, 14);
          ctx.fillStyle = "#ffd54a";
          ctx.fillText(l, w - 6, 4 + i * 14);
        });
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
    };
  }, [ring]);

  return <canvas ref={canvasRef} className="chart-canvas" />;
}
