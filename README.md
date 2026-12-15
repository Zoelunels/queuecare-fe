# QueueCare — web app

QueueCare is a clinic appointment and queue system. Patients pick a clinic, a doctor and a free slot,
book, check in on the day and follow their place in the queue live. Front-desk staff run the queue
(call next, start, complete, skip, re-queue, no-show) and see an operations dashboard; administrators
manage clinics, doctors, weekly hours, days off and staff accounts.

This repository is the **frontend** (SvelteKit, client-rendered). The API lives in a separate, private
repository (`queuecare-be`); its full contract is published here in [`docs/api/API.md`](docs/api/API.md),
so this app can be read, built and run against any server that implements it.

> Status: built and tested in CI. **Not deployed** — there is no public demo URL.

| Book | Live queue (patient) | Front desk |
| --- | --- | --- |
| ![Booking](docs/screenshots/02-booking.png) | ![Called](docs/screenshots/04-patient-called.png) | ![Desk](docs/screenshots/06-desk-seeded.png) |

More in [`docs/screenshots`](docs/screenshots) (dashboard, appointment history, admin hours). They are
produced by the end-to-end suite against the seeded demo data; every name in them is fictional.

## What it does

| Role | Pages |
| --- | --- |
| Patient | Register / sign in · **Book** (clinic → doctor → day → slot, times in the clinic's timezone) · **My appointments** (upcoming / past) · **Appointment** (check in, reschedule, cancel, live queue card, history timeline) · **Notifications** |
| Staff | **Front desk** (per doctor: live queue board, call next, start / complete / skip / re-queue / no-show, the day's appointment list with check-in, cancel, no-show) · **Dashboard** |
| Admin | Everything staff can do, for every clinic · **Admin** (clinics, doctors, weekly hours, days off, staff accounts) |

Two lifecycles are kept apart, exactly as the API defines them:

- **Appointment**: `booked → checked_in → completed`, or `cancelled` / `no_show`.
- **Queue entry** (exists only after check-in): `waiting → called → in_service → completed`, with
  `skipped` (and re-queue back to `waiting`) and `no_show`.

The ticket number (e.g. `A-007`) is assigned by the server at check-in. Whether the queue is served by
appointment time or by arrival order is a per-clinic policy, shown on the front-desk page.

## Real-time: what is actually live

The patient's queue card and the front-desk board are fed by the API's **Server-Sent Events** streams
(`/me/appointments/:id/queue/stream`, `/staff/doctors/:id/queue/stream`). The API pushes a fresh
snapshot whenever that queue changes (PostgreSQL `LISTEN/NOTIFY` on commit).

The stream is opened with `fetch` (so the bearer token travels in a header, not the URL) and parsed by
[`src/lib/live/sse.ts`](src/lib/live/sse.ts). If the stream fails twice in a row,
[`LiveFeed`](src/lib/live/feed.svelte.ts) **falls back to polling every 10 seconds** and keeps retrying
the stream every 30 seconds. The page always says which mode it is in (the indicator next to the queue:
*Live*, *Live connection unavailable — refreshing every 10 s*, *Connecting*, *Offline*) — it never claims to be live while polling.
The end-to-end test asserts the *Live* mode and that the patient's page changes without a reload when
staff call them.

Other pages (lists, dashboard, notifications) load when opened; they are not live.

## Run it locally

Requirements: [Bun](https://bun.sh) 1.4+, and a running QueueCare API.

```sh
bun install
cp .env.example .env          # VITE_API_URL, default http://localhost:8080
bun run dev                   # http://localhost:5173
```

The API must allow this origin in its `CORS_ORIGINS` (the backend's default includes
`http://localhost:5173`). With the backend's demo data seeded, these accounts exist; their password is
whatever `SEED_PASSWORD` the backend was seeded with:

| Account | Role |
| --- | --- |
| `patient@queuecare.test` | patient with past and upcoming visits |
| `frontdesk@harbor-family.test`, `frontdesk@cedar-kids.test` | staff of one clinic each |
| `admin@queuecare.test` | administrator |

You can also register a new patient account from the sign-in page.

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Vite dev server |
| `bun run typecheck` | `svelte-check`, warnings fail |
| `bun run test` | Vitest unit tests (`tests/unit`) |
| `bun run build` | Static build into `build/` (SPA fallback `200.html`) |
| `bun run e2e` | Playwright against a real API (see [docs/TESTING.md](docs/TESTING.md)) |

## Docker

```sh
docker build --build-arg VITE_API_URL=https://api.example.com -t queuecare-fe .
docker run -p 8088:8080 queuecare-fe      # http://localhost:8088
```

Unprivileged nginx serves the static build, sends every client-side route to the app shell, and
answers `/healthz`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — structure, data flow, auth, error handling
- [docs/TESTING.md](docs/TESTING.md) — unit and end-to-end tests, what they cover
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — build-time config, container, security headers
- [docs/api/](docs/api) — the published API contract and how CI checks it against the backend

## CI

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): typecheck, unit tests, build and
dependency audit; gitleaks over the full history; Docker build and probe (health, SPA fallback, CSP,
non-root user); and Playwright end-to-end tests against the real backend, which CI checks out from its
private repository with a read-only deploy key (details in [docs/api/README.md](docs/api/README.md)).

## License

MIT — see [LICENSE](LICENSE).
