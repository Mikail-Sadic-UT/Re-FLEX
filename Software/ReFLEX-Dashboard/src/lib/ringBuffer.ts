export const NUM_CHANNELS = 8;
export const ADC_MAX = 4095; // ESP32 12-bit ADC

/** Fixed-size circular buffer holding the last `cap` samples for every channel. */
export class MultiRing {
  readonly cap: number;
  readonly data: Float32Array[];
  private head = 0; // next write index
  private count = 0;
  /** Total samples ever pushed (monotonic). Used to freeze the view while paused. */
  total = 0;

  constructor(cap = 60000, channels = NUM_CHANNELS) {
    this.cap = cap;
    this.data = Array.from({ length: channels }, () => new Float32Array(cap));
  }

  get length() {
    return this.count;
  }

  /** Index into `data[c]` of the newest sample (older samples are at lower indices, wrapping). */
  get newest() {
    return (this.head - 1 + this.cap) % this.cap;
  }

  push(sample: ArrayLike<number>) {
    for (let c = 0; c < this.data.length; c++) {
      this.data[c][this.head] = sample[c];
    }
    this.head = (this.head + 1) % this.cap;
    if (this.count < this.cap) this.count++;
    this.total++;
  }

  /** Sample `back` steps behind the newest one (0 = newest). */
  at(channel: number, back: number): number {
    const idx = (this.head - 1 - back + this.cap * 2) % this.cap;
    return this.data[channel][idx];
  }

  clear() {
    this.head = 0;
    this.count = 0;
    this.total = 0;
    for (const d of this.data) d.fill(0);
  }
}
