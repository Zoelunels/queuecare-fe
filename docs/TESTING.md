# Testing

## Unit tests (Vitest)

`bun run test` — `tests/unit`:

- `lib.test.ts`: the SSE parser (chunk boundaries, comments, multi-line data, CRLF), the API client
  (bearer and Idempotency-Key headers, error mapping, 401 handling, network vs contract errors), schema
  acceptance of the documented queue shape, and clinic-timezone formatting.
- `feed.test.ts`: `LiveFeed` goes *live* on the first snapshot, applies later snapshots, falls back to
  *polling* after repeated stream failures (fake timers), stops cleanly, reports *offline* when polling
  fails too, and ignores snapshots that do not match the schema.

## End-to-end tests (Playwright)

`bun run e2e` drives the real frontend (Vite dev server) against a **real, seeded queuecare-be API** —
no mocks. Start the backend first (in the backend repository: `docker compose up -d --build --wait`
then `docker compose run --rm seed`), then:

```sh
E2E_SEED_PASSWORD=<the backend's SEED_PASSWORD> bun run e2e
```

| Variable | Meaning |
| --- | --- |
| `E2E_API_URL` | API base URL (default `http://localhost:8080`) |
| `E2E_SEED_PASSWORD` | password of the seeded demo accounts (required) |
| `E2E_SCREENSHOTS` | folder for documentation screenshots (optional) |
| `PW_CHANNEL` | installed browser channel to use instead of Playwright's Chromium, e.g. `msedge` |

The suite works at any time of day: it creates its own UTC clinic, open around the clock, through the
admin API, so the next free slot is always inside the check-in window.

1. **Patient and staff journey** — a patient registers, books the first free slot (which the API then
   reports as unavailable), checks in and gets ticket `E-001`; a front-desk user in a separate browser
   session sees them on the live board, calls them — the patient's page switches to *It's your turn*
   with no reload (SSE) — starts and completes the visit. The patient sees the completed state, the
   history timeline and the notifications; the dashboard counts the visit.
2. **Access and changes** — a patient is turned away from the front desk, books for tomorrow,
   reschedules, cancels, and finds the visit under *Past*.
3. **Screenshots** (only with `E2E_SCREENSHOTS`) — the seeded demo as staff, patient and admin.

In CI the backend is checked out from its private repository with a read-only deploy key, started with
Docker Compose with fresh random secrets, and seeded; the Playwright report, traces and screenshots are
uploaded as the `e2e-results` artifact.
