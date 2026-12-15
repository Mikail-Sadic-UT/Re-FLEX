"use client";

import { useState, useSyncExternalStore } from "react";
import { useStream } from "@/context/StreamContext";
import LiveChart, { CHANNEL_COLORS, type HoverInfo } from "./LiveChart";
import { NUM_CHANNELS } from "@/lib/ringBuffer";

// moving the window to another monitor fires "resize" with a new ratio
const subscribeDpr = (cb: () => void) => {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
};
const getDpr = () => window.devicePixelRatio || 1;

export default function EmgView() {
  const { ring, status, stats } = useStream();

  const [windowSec, setWindowSec] = useState(5);
  const [mode, setMode] = useState<"stacked" | "overlay">("stacked");
  const [autoScale, setAutoScale] = useState(false);
  const [paused, setPaused] = useState(false);
  const [limitFps, setLimitFps] = useState(false);
  // canvas scale: null = the screen's native ratio (which the slider can't exceed)
  const nativeDpr = useSyncExternalStore(subscribeDpr, getDpr, () => 1);
  const [dprPick, setDprPick] = useState<number | null>(null);
  const dprCap = Math.min(dprPick ?? nativeDpr, nativeDpr);
  const [visible, setVisible] = useState<boolean[]>(Array(NUM_CHANNELS).fill(true));
  const [hover, setHover] = useState<HoverInfo | null>(null);

  const live = status === "connected" || status === "mock";
  const toggle = (i: number) => setVisible((v) => v.map((x, j) => (j === i ? !x : x)));
  const shown = hover ? hover.values : stats.latest;

  return (
    <section className="panel chart-panel">
      <div className="controls">
        <label>
          Window
          <select value={windowSec} onChange={(e) => setWindowSec(Number(e.target.value))}>
            {[1, 2, 5, 10, 20].map((s) => (
              <option key={s} value={s}>
                {s}s
              </option>
            ))}
          </select>
        </label>
        <label>
          View
          <select value={mode} onChange={(e) => setMode(e.target.value as "stacked" | "overlay")}>
            <option value="stacked">Stacked</option>
            <option value="overlay">Overlay</option>
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={autoScale}
            onChange={(e) => setAutoScale(e.target.checked)}
          />
          Auto-scale
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={limitFps}
            onChange={(e) => setLimitFps(e.target.checked)}
          />
          Limit FPS
        </label>
        <label>
          Resolution {dprCap.toFixed(2)}×
          <input
            className="dpr-slider"
            type="range"
            min={0.75}
            max={nativeDpr}
            step={0.25}
            value={dprCap}
            onChange={(e) => setDprPick(Number(e.target.value))}
            disabled={nativeDpr <= 0.75}
          />
        </label>
        <button onClick={() => setPaused((p) => !p)} disabled={!live && !paused}>
          {paused ? "Resume" : "Pause"}
        </button>
        <button onClick={() => ring.clear()}>Clear</button>
      </div>

      <div className="chips">
        {CHANNEL_COLORS.map((color, i) => (
          <button
            key={i}
            className={`chip ${visible[i] ? "on" : ""}`}
            style={{ "--c": color } as React.CSSProperties}
            onClick={() => toggle(i)}
          >
            <i /> CH{i + 1} <span>{Math.round(shown[i])}</span>
          </button>
        ))}
        <span className={`cursor-tag ${hover ? "active" : ""}`}>
          {hover ? `Cursor · −${hover.secondsAgo.toFixed(2)} s` : "Latest"}
        </span>
      </div>

      <div className="chart-wrap">
        <LiveChart
          ring={ring}
          onHover={setHover}
          options={{
            windowSec,
            sampleRate: stats.chartRate,
            paused,
            mode,
            autoScale,
            visible,
            limitFps,
            dprCap,
          }}
        />
      </div>
    </section>
  );
}
