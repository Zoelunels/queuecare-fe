import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { LiveFeed } from "../../src/lib/live/feed.svelte";

const Snap = z.object({ n: z.number() });

/** A fetch whose stream we can push SSE text into. */
function streamingFetch() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
  const enc = new TextEncoder();
  const fetchFn = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(body, { status: 200 }));
  return {
    fetchFn,
    send: (text: string) => controller.enqueue(enc.encode(text)),
    close: () => controller.close(),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("LiveFeed", () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => vi.useRealTimers());

  test("goes live on the first snapshot and applies later ones", async () => {
    const s = streamingFetch();
    const feed = new LiveFeed({ streamUrl: "http://api/s", poll: async () => ({ n: -1 }), schema: Snap, getToken: () => "tok", fetch: s.fetchFn as unknown as typeof fetch });
    feed.start();
    expect(feed.mode).toBe("connecting");
    s.send('event: ready\ndata: {}\n\nevent: snapshot\ndata: {"n":1}\n\n');
    await vi.waitFor(() => expect(feed.mode).toBe("live"));
    expect(feed.data).toEqual({ n: 1 });
    s.send(': keep-alive\n\nevent: snapshot\ndata: {"n":2}\n\n');
    await vi.waitFor(() => expect(feed.data).toEqual({ n: 2 }));
    const init = s.fetchFn.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    feed.stop();
  });

  test("falls back to polling after repeated stream failures and says so", async () => {
    vi.useFakeTimers();
    const poll = vi.fn(async () => ({ n: 7 }));
    const failing = vi.fn(async () => new Response("no", { status: 503 }));
    const feed = new LiveFeed({ streamUrl: "http://api/s", poll, schema: Snap, getToken: () => null, pollMs: 10_000, fetch: failing as unknown as typeof fetch });
    feed.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(failing).toHaveBeenCalledTimes(1);
    expect(feed.mode).toBe("connecting");
    await vi.advanceTimersByTimeAsync(1_000); // retry once
    expect(failing).toHaveBeenCalledTimes(2);
    expect(feed.mode).toBe("polling");
    expect(feed.data).toEqual({ n: 7 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(poll).toHaveBeenCalledTimes(2);
    feed.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(poll).toHaveBeenCalledTimes(2);
  });

  test("reports offline when polling fails too", async () => {
    vi.useFakeTimers();
    const feed = new LiveFeed({
      streamUrl: "http://api/s",
      poll: async () => {
        throw new Error("down");
      },
      schema: Snap,
      getToken: () => null,
      maxStreamFailures: 1,
      fetch: (async () => {
        throw new TypeError("fetch failed");
      }) as unknown as typeof fetch,
    });
    feed.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(feed.mode).toBe("offline");
    feed.stop();
  });

  test("ignores snapshots that do not match the schema", async () => {
    const s = streamingFetch();
    const feed = new LiveFeed({ streamUrl: "http://api/s", poll: async () => ({ n: 0 }), schema: Snap, getToken: () => null, fetch: s.fetchFn as unknown as typeof fetch });
    feed.start();
    s.send('event: snapshot\ndata: {"n":"nope"}\n\n');
    await flush();
    await flush();
    expect(feed.data).toBeNull();
    expect(feed.error).toContain("does not understand");
    feed.stop();
  });
});
