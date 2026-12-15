import { ADC_MAX, NUM_CHANNELS } from "./ringBuffer";

/**
 * Generates EMG-looking data (noisy baseline + bursts of activity) so the UI
 * can be developed without hardware. Returns batches of 8-channel samples.
 */
export class MockEmg {
  private n = 0;
  constructor(readonly sampleRate = 500) {}

  next(count: number): number[][] {
    const out: number[][] = [];
    for (let i = 0; i < count; i++) {
      const t = this.n++ / this.sampleRate;
      const s: number[] = [];
      for (let c = 0; c < NUM_CHANNELS; c++) {
        // each channel bursts at a slightly different rate/phase
        const env = Math.max(0, Math.sin(2 * Math.PI * (0.35 + c * 0.05) * t + c)) ** 3;
        const noise = (Math.random() + Math.random() + Math.random() - 1.5) * (60 + env * 1400);
        const v = 2048 + noise + (c - 3.5) * 20;
        s.push(Math.min(ADC_MAX, Math.max(0, Math.round(v))));
      }
      out.push(s);
    }
    return out;
  }
}
