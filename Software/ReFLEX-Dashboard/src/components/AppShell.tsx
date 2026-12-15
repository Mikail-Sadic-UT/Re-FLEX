"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useStream } from "@/context/StreamContext";

const TABS = [
  { href: "/", label: "EMG" },
  { href: "/fsr", label: "FSR" },
  { href: "/motors", label: "Motors & Servos" },
];

const STATUS_LABEL = {
  disconnected: "Disconnected",
  connecting: "Connecting…",
  connected: "Connected",
  mock: "Simulated data",
} as const;

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { status, error, stats, url, setUrl, connect, disconnect, startMock } = useStream();
  const busy = status === "connected" || status === "connecting";

  return (
    <div className="shell">
      <header className="topbar">
        <h1>Re;FLEX</h1>
        <nav className="tabs">
          {TABS.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={`tab ${pathname === t.href ? "active" : ""}`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <span className={`pill pill-${status}`}>
          <i /> {STATUS_LABEL[status]}
        </span>
      </header>

      <section className="panel conn">
        <input
          className="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          spellCheck={false}
          aria-label="ESP32 WebSocket URL"
          disabled={busy}
        />
        {busy ? (
          <button onClick={disconnect}>Disconnect</button>
        ) : (
          <button className="primary" onClick={() => connect(url)}>
            Connect
          </button>
        )}
        {status === "mock" ? (
          <button onClick={disconnect}>Stop simulation</button>
        ) : (
          <button onClick={startMock} disabled={status === "connected"}>
            Simulate data
          </button>
        )}
        <div className="stats">
          <span>
            <b>{stats.sampleRate.toFixed(0)}</b> Hz/ch
          </span>
          <span>
            <b>{stats.packetRate.toFixed(0)}</b> msg/s
          </span>
          <span>
            <b>{stats.total.toLocaleString()}</b> samples
          </span>
        </div>
        {error && <p className="err">{error}</p>}
      </section>

      <main className="page">{children}</main>
    </div>
  );
}
