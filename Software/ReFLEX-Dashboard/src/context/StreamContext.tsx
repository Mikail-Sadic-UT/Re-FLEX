"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useEspStream } from "@/hooks/useEspStream";
import { MultiRing } from "@/lib/ringBuffer";

const DEFAULT_URL = "ws://192.168.4.1/ws"; // ESP32 SoftAP default; change to your device IP

type StreamValue = ReturnType<typeof useEspStream> & {
  ring: MultiRing;
  url: string;
  setUrl: (url: string) => void;
};

const StreamContext = createContext<StreamValue | null>(null);

/**
 * Lives in the root layout so the WebSocket + data buffers survive
 * switching between tabs (routes).
 */
export function StreamProvider({ children }: { children: ReactNode }) {
  const [ring] = useState(() => new MultiRing());
  const [url, setUrl] = useState(DEFAULT_URL);
  const stream = useEspStream(ring);
  return (
    <StreamContext.Provider value={{ ...stream, ring, url, setUrl }}>
      {children}
    </StreamContext.Provider>
  );
}

export function useStream(): StreamValue {
  const ctx = useContext(StreamContext);
  if (!ctx) throw new Error("useStream must be used inside <StreamProvider>");
  return ctx;
}
