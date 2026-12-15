import type { z } from "zod";
import { SseParser } from "./sse";

export type FeedMode = "connecting" | "live" | "polling" | "offline";

export interface FeedOptions<T> {
  /** Full URL of the SSE endpoint. */
  streamUrl: string;
  /** Loads the same snapshot over plain HTTP (used while polling). */
  poll: () => Promise<T>;
  schema: z.ZodType<T>;
  getToken: () => string | null;
  pollMs?: number;
  /** Consecutive stream failures before falling back to polling. */
  maxStreamFailures?: number;
  fetch?: typeof fetch;
}

/**
 * Live data with an honest status:
 * - "live": an SSE stream is open and pushing snapshots after every change;
 * - "polling": the stream failed repeatedly, so the snapshot is re-fetched every
 *   pollMs while the stream is retried in the background;
 * - "offline": neither works right now.
 * The UI shows this mode, so users never mistake a polled view for a live one.
 */
export class LiveFeed<T> {
  data = $state<T | null>(null);
  mode = $state<FeedMode>("connecting");
  updatedAt = $state<Date | null>(null);
  error = $state<string | null>(null);

  private stopped = false;
  private abort: AbortController | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private readonly o: Required<Omit<FeedOptions<T>, "fetch">> & { fetch: typeof fetch };

  constructor(opts: FeedOptions<T>) {
    this.o = {
      pollMs: 10_000,
      maxStreamFailures: 2,
      ...opts,
      fetch: opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a)),
    };
  }

  start() {
    this.stopped = false;
    void this.connect();
  }

  stop() {
    this.stopped = true;
    this.abort?.abort();
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.pollTimer = this.retryTimer = null;
  }

  /** Re-fetch now (after the user's own action), whatever the mode. */
  async refresh() {
    try {
      this.accept(await this.o.poll());
    } catch (err) {
      this.error = (err as Error).message;
    }
  }

  private accept(value: unknown) {
    const parsed = this.o.schema.safeParse(value);
    if (!parsed.success) {
      this.error = "Received an update this app does not understand.";
      return;
    }
    this.data = parsed.data;
    this.updatedAt = new Date();
    this.error = null;
  }

  private async connect() {
    if (this.stopped) return;
    this.abort = new AbortController();
    const headers: Record<string, string> = { accept: "text/event-stream" };
    const token = this.o.getToken();
    if (token) headers.authorization = `Bearer ${token}`;
    try {
      const res = await this.o.fetch(this.o.streamUrl, { headers, signal: this.abort.signal });
      if (!res.ok || !res.body) throw new Error(`stream refused (${res.status})`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const parser = new SseParser();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const ev of parser.push(decoder.decode(value, { stream: true }))) {
          if (ev.event !== "snapshot") continue;
          this.accept(JSON.parse(ev.data));
          this.failures = 0;
          this.stopPolling();
          this.mode = "live";
        }
      }
      throw new Error("stream closed");
    } catch (err) {
      if (this.stopped) return;
      this.failures++;
      if (this.failures >= this.o.maxStreamFailures) await this.startPolling();
      else this.mode = "connecting";
      // Keep trying the stream: quickly at first, then every 30 s while polling.
      const delay = this.mode === "polling" || this.mode === "offline" ? 30_000 : 1_000 * this.failures;
      this.retryTimer = setTimeout(() => void this.connect(), delay);
      void err;
    }
  }

  private async startPolling() {
    if (this.pollTimer) return;
    const tick = async () => {
      try {
        this.accept(await this.o.poll());
        this.mode = "polling";
      } catch {
        this.mode = "offline";
      }
    };
    await tick();
    this.pollTimer = setInterval(() => void tick(), this.o.pollMs);
  }

  private stopPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }
}
