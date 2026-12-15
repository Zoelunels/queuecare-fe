# Architecture

## Shape

A client-rendered SvelteKit 3 app (Svelte 5 runes, `ssr = false`), built by `@sveltejs/adapter-static`
into plain files with a `200.html` fallback. There is no server-side code in this repository: every
piece of data comes from the QueueCare API over HTTPS.

```
src/
  lib/
    api/client.ts        fetch wrapper: base URL, bearer token, Idempotency-Key, ApiError, runtime validation
    api/schemas.ts       Zod schemas for every response the app reads (mirrors docs/api/API.md)
    api/index.ts         the app's client instance; a 401 clears the session and goes to /login?expired=1
    live/sse.ts          incremental text/event-stream parser
    live/feed.svelte.ts  LiveFeed: SSE stream with honest fallback to polling
    session.svelte.ts    signed-in user + token (localStorage), home page per role
    time.ts, labels.ts   clinic-timezone formatting; human labels for statuses and events
    components/          StatusBadge, LiveIndicator, SlotPicker, ErrorBanner
  routes/
    login, register
    book                 clinic → doctor → day → slot → confirm
    appointments, appointments/[id]
    notifications
    desk                 staff front desk (queue board + day list)
    dashboard            staff/admin operations dashboard
    admin                clinics, doctors, weekly hours, days off, staff
```

## Data flow and validation

Every API call goes through `createClient`. Responses are parsed with the matching Zod schema; a
response that does not match raises a `CONTRACT` error with a clear message rather than rendering
partial data. API errors arrive as `{ error: { code, message, details, requestId } }` and become an
`ApiError`; pages show the server's message and, where it matters, react to the code (for example
`SLOT_UNAVAILABLE` reloads the slot grid so the taken slot disappears).

## Booking safely

- The booking page creates one **Idempotency-Key** per selection (clinic, doctor, slot, reason). A
  double click or a retry after a network error replays the same request, and the API returns the
  original appointment instead of booking twice.
- Double booking itself is prevented by the API (a database constraint), so two patients racing for
  one slot get one booking and one `409 SLOT_UNAVAILABLE`.

## Time zones

Slots, appointment times and dashboards are shown in the **clinic's** timezone, labelled as such,
regardless of the browser's timezone. The API sends instants in UTC (ISO 8601) and local service dates
as `YYYY-MM-DD`; `time.ts` formats with `Intl.DateTimeFormat` and the clinic's IANA zone.

## Auth and roles

`POST /auth/login` returns a JWT, stored with the user in `localStorage`. The layout redirects
unauthenticated visitors to `/login` and keeps each role in its own area (patients cannot open staff or
admin pages; the API enforces the same rules independently). Staff see only their clinics.

Storing the token in `localStorage` keeps the frontend fully static; the trade-off is that any XSS
could read it. The mitigations are a strict Content-Security-Policy (hashed inline bootstrap only,
no third-party scripts), Svelte's escaped rendering, and tokens that expire (8 hours by default, set by the API).

## Live updates

See "Real-time" in the [README](../README.md#real-time-what-is-actually-live): SSE when available,
10-second polling as a labelled fallback, never a fake live indicator.
