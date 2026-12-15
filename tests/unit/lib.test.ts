import { describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { ApiError, createClient } from "../../src/lib/api/client";
import { Appointment, PatientQueue } from "../../src/lib/api/schemas";
import { SseParser } from "../../src/lib/live/sse";
import { addDays, formatTime, minutesBetween, todayIn } from "../../src/lib/time";

describe("SseParser", () => {
  test("parses events split across arbitrary chunks, ignoring comments", () => {
    const p = new SseParser();
    const text = 'event: ready\ndata: {"key":"k"}\nretry: 3000\n\n: keep-alive\n\nevent: snapshot\nid: 1\ndata: {"a":1}\n\n';
    const events = [];
    for (let i = 0; i < text.length; i += 7) events.push(...p.push(text.slice(i, i + 7)));
    expect(events).toEqual([
      { event: "ready", data: '{"key":"k"}', id: undefined },
      { event: "snapshot", data: '{"a":1}', id: "1" },
    ]);
  });

  test("joins multi-line data and normalises CRLF", () => {
    const p = new SseParser();
    expect(p.push("data: line1\r\ndata: line2\r\n\r\n")).toEqual([{ event: "message", data: "line1\nline2", id: undefined }]);
  });

  test("keeps an incomplete event buffered", () => {
    const p = new SseParser();
    expect(p.push("event: snapshot\ndata: {}")).toEqual([]);
    expect(p.push("\n\n")).toHaveLength(1);
  });
});

describe("API client", () => {
  const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  test("sends the bearer token and idempotency key, and validates the response", async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => ok({ data: [] }));
    const api = createClient({ baseUrl: "http://api", getToken: () => "t0k", fetch: fetchMock as unknown as typeof fetch });
    await api.post("/appointments", { a: 1 }, z.object({ data: z.array(z.unknown()) }), "key-12345678");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://api/api/v1/appointments");
    const headers = init!.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer t0k");
    expect(headers["idempotency-key"]).toBe("key-12345678");
    expect(init!.body).toBe('{"a":1}');
  });

  test("turns API errors into ApiError with code and request id", async () => {
    const api = createClient({
      baseUrl: "http://api",
      getToken: () => null,
      fetch: (async () => ok({ error: { code: "SLOT_UNAVAILABLE", message: "Taken", requestId: "r1" } }, 409)) as unknown as typeof fetch,
    });
    const err = await api.get("/x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: "SLOT_UNAVAILABLE", message: "Taken", requestId: "r1" });
  });

  test("calls onUnauthenticated on 401", async () => {
    const onUnauthenticated = vi.fn();
    const api = createClient({
      baseUrl: "http://api",
      getToken: () => "old",
      onUnauthenticated,
      fetch: (async () => ok({ error: { code: "UNAUTHENTICATED", message: "expired" } }, 401)) as unknown as typeof fetch,
    });
    await api.get("/x").catch(() => {});
    expect(onUnauthenticated).toHaveBeenCalledOnce();
  });

  test("reports network failures and contract drift distinctly", async () => {
    const down = createClient({ baseUrl: "http://api", getToken: () => null, fetch: (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch });
    expect(await down.get("/x").catch((e) => e.code)).toBe("NETWORK");
    const drift = createClient({ baseUrl: "http://api", getToken: () => null, fetch: (async () => ok({ id: 1 })) as unknown as typeof fetch });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await drift.get("/x", Appointment).catch((e) => e.code)).toBe("CONTRACT");
  });
});

describe("schemas", () => {
  test("accept the documented patient queue shape", () => {
    const sample = {
      appointmentId: "a",
      appointmentStatus: "checked_in",
      serviceDate: "2027-03-01",
      queue: { ticketCode: "A-004", status: "waiting", peopleAhead: 2, checkedInAt: "x", calledAt: null, finishedAt: null },
      nowServing: [{ ticketCode: "A-002", status: "in_service" }],
      generatedAt: "x",
    };
    expect(PatientQueue.safeParse(sample).success).toBe(true);
    expect(PatientQueue.safeParse({ ...sample, appointmentStatus: "teleported" }).success).toBe(false);
  });
});

describe("time", () => {
  test("formats in the clinic timezone, not the browser's", () => {
    expect(formatTime("2027-03-01T02:00:00Z", "Asia/Jakarta")).toBe("09:00");
    expect(formatTime("2027-03-01T02:00:00Z", "America/New_York")).toBe("21:00");
  });
  test("local dates and day arithmetic", () => {
    expect(todayIn("Asia/Tokyo", new Date("2027-03-01T20:00:00Z"))).toBe("2027-03-02");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2027-03-14", -1)).toBe("2027-03-13");
  });
  test("minutesBetween", () => {
    expect(minutesBetween("2027-03-01T02:00:00Z", "2027-03-01T02:12:00Z")).toBe(12);
    expect(minutesBetween(null, "x")).toBeNull();
  });
});
