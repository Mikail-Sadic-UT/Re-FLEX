"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MockEmg } from "@/lib/mockSource";
import { MultiRing, NUM_CHANNELS } from "@/lib/ringBuffer";

export type ConnStatus = "disconnected" | "connecting" | "connected" | "mock";

export interface StreamStats {
  sampleRate: number; // samples/s per channel
  packetRate: number; // websocket messages/s
  total: number;
  latest: number[];
  /** Stable rate used to scale the chart (firmware-declared, else smoothed). */
  chartRate: number;
}

const EMPTY_STATS: StreamStats = {
  chartRate: 0,
  sampleRate: 0,
  packetRate: 0,
  total: 0,
  latest: Array(NUM_CHANNELS).fill(0),
};

/**
 * Expected ESP32 message (JSON text frame), either:
 *   {"adc":[a0,a1,...,a7]}                       one sample
 *   {"samples":[[a0..a7],[a0..a7], ...]}         a batch (use for >100 Hz)
 */
export function useEspStream(ring: MultiRing) {
  const [status, setStatus] = useState<ConnStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<StreamStats>(EMPTY_STATS);

  const wsRef = useRef<WebSocket | null>(null);
  const mockTimer = useRef<number | null>(null);
  const retryTimer = useRef<number | null>(null);
  const wantConnected = useRef(false);
  const counters = useRef({ samples: 0, packets: 0 });
  const nominalHz = useRef<number | null>(null); // declared by firmware ("hz")
  const smoothedHz = useRef(0);

  const pushSample = useCallback(
    (s: unknown) => {
      if (!Array.isArray(s) || s.length < NUM_CHANNELS) return;
      const row = s.slice(0, NUM_CHANNELS).map(Number);
      if (row.some((v) => !Number.isFinite(v))) return;
      ring.push(row);
      counters.current.samples++;
    },
    [ring],
  );

  const ingest = useCallback(
    (text: string) => {
      let msg: unknown;
      try {
        msg = JSON.parse(text);
      } catch {
        return;
      }
      if (typeof msg !== "object" || msg === null) return;
      const m = msg as { adc?: unknown; samples?: unknown; hz?: unknown };
      counters.current.packets++;
      if (typeof m.hz === "number" && m.hz > 0) nominalHz.current = m.hz;
      if (Array.isArray(m.samples)) m.samples.forEach(pushSample);
      else if (m.adc) pushSample(m.adc);
    },
    [pushSample],
  );

  const clearTimers = useCallback(() => {
    if (mockTimer.current !== null) window.clearInterval(mockTimer.current);
    if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
    mockTimer.current = null;
    retryTimer.current = null;
  }, []);

  const disconnect = useCallback(() => {
    wantConnected.current = false;
    clearTimers();
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
    setStatus("disconnected");
  }, [clearTimers]);

  const connect = useCallback(
    (url: string) => {
      disconnect();
      setError(null);
      nominalHz.current = null;
      smoothedHz.current = 0;
      wantConnected.current = true;
      let attempt = 0;

      const open = () => {
        if (!wantConnected.current) return;
        setStatus("connecting");
        let ws: WebSocket;
        try {
          ws = new WebSocket(url);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Invalid URL");
          wantConnected.current = false;
          setStatus("disconnected");
          return;
        }
        wsRef.current = ws;
        ws.onopen = () => {
          attempt = 0;
          setError(null);
          setStatus("connected");
        };
        ws.onmessage = (ev) => {
          if (typeof ev.data === "string") ingest(ev.data);
        };
        ws.onerror = () => setError(`Could not reach ${url}`);
        ws.onclose = () => {
          wsRef.current = null;
          if (!wantConnected.current) return;
          setStatus("connecting");
          const delay = Math.min(500 * 2 ** attempt++, 5000);
          retryTimer.current = window.setTimeout(open, delay);
        };
      };
      open();
    },
    [disconnect, ingest],
  );

  const startMock = useCallback(() => {
    disconnect();
    setError(null);
    const mock = new MockEmg(500);
    nominalHz.current = mock.sampleRate;
    const stepMs = 20;
    mockTimer.current = window.setInterval(() => {
      const batch = mock.next(Math.round((mock.sampleRate * stepMs) / 1000));
      batch.forEach(pushSample);
      counters.current.packets++;
    }, stepMs);
    setStatus("mock");
  }, [disconnect, pushSample]);

  /** Send a command back to the ESP32 (for motors/servos later). */
  const send = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }, []);

  // Stats ticker (twice per second)
  useEffect(() => {
    let lastTotal = 0;
    let lastT = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - lastT) / 1000;
      lastT = now;
      const { samples, packets } = counters.current;
      counters.current = { samples: 0, packets: 0 };
      lastTotal += samples;
      const measured = samples / dt;
      if (measured > 0) {
        smoothedHz.current =
          smoothedHz.current === 0 ? measured : smoothedHz.current * 0.8 + measured * 0.2;
      }
      setStats({
        chartRate: nominalHz.current ?? smoothedHz.current,
        sampleRate: measured,
        packetRate: packets / dt,
        total: lastTotal,
        latest: ring.length ? Array.from({ length: NUM_CHANNELS }, (_, c) => ring.at(c, 0)) : EMPTY_STATS.latest,
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [ring]);

  // Clean up on unmount
  useEffect(() => disconnect, [disconnect]);

  return { status, error, stats, connect, disconnect, startMock, send };
}
