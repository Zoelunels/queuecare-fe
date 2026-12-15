# QueueCare API v1

Base URL: `http://localhost:8080`. Endpoints below are relative to `/api/v1`; the
health checks are at the root.

## Conventions

- **Auth.** `Authorization: Bearer <JWT>` comes from `POST /auth/login` or
  `POST /auth/register`. Every endpoint except the health checks, register and
  login needs it. The user record is reloaded on every request, so a deactivated
  account loses access at once.
- **Roles.**
  - `patient`: books and manages their own appointments.
  - `staff`: operates only the clinics they are assigned to.
  - `admin`: manages everything and can operate every clinic.
- **Time.**
  - Instants are ISO-8601 with an explicit offset, for example `2027-03-01T02:00:00Z`.
    A time without an offset is rejected because it is ambiguous.
  - `serviceDate` and `date` parameters are calendar dates (`YYYY-MM-DD`) in the
    **clinic's** IANA timezone.
  - A date parameter left out means "today at the clinic".
- **Errors.** Every error has the same shape:
  `{ "error": { "code", "message", "requestId", "details"? } }`.

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Body, query or path failed validation (`details` lists issues) |
| `UNAUTHENTICATED` | 401 | Missing, invalid or expired token; inactive account |
| `FORBIDDEN` | 403 | Role lacks the permission, or staff not assigned to the clinic |
| `NOT_FOUND` | 404 | Unknown resource, or one you may not see (another patient's appointment) |
| `SLOT_UNAVAILABLE` | 409 | Slot taken (also when a concurrent request won it), or the patient already has an overlapping appointment |
| `INVALID_STATE` | 409 | Transition not allowed from the current state (`details.status`, `details.allowedFrom`) |
| `STALE_VERSION` | 409 | Reschedule sent an old `version` (`details.currentVersion`) |
| `CONFLICT` | 409 | Unique value taken, a second patient started while one is in service, time off over live bookings |
| `BUSINESS_RULE` | 422 | A clinic rule refused the action (check-in window, cancel cutoff, not a slot, horizon) |
| `IDEMPOTENCY_MISMATCH` | 422 | `Idempotency-Key` reused with a different body |
| `RATE_LIMITED` | 429 | Too many login or registration attempts (`Retry-After` header) |
| `INTERNAL` | 500 | Unexpected error (logged with the request id) |

- **Request ids.** Every response carries an `X-Request-Id` header. A
  well-formed incoming `X-Request-Id` is reused.
- **Pagination.** Paged lists accept `limit` (1–100, default 20) and `offset`,
  and return `{ data, page: { limit, offset, total } }`.

## Lifecycles

A booking and its place in the queue are two separate state machines.

**Appointment**

```
booked ──check-in──▶ checked_in ──(queue completed)──▶ completed
  │                      │
  ├──cancel──▶ cancelled ◀┤ (leave queue)
  └──no-show──▶ no_show ◀─┘ (queue no-show)
```

**Queue entry** (created at check-in)

```
waiting ──call──▶ called ──start──▶ in_service ──complete──▶ completed
   ▲                │
   │                ├──skip──▶ skipped ──no-show──▶ no_show
   └────requeue─────┼──────────┘
                    └──cancel──▶ cancelled   (also from waiting / skipped)
```

When a queue entry reaches `completed`, `no_show` or `cancelled`, its
appointment moves to the same outcome in the same transaction.

**Queue numbers and order**
- Tickets are numbered per doctor per local day, gap-free, with the doctor's
  prefix (`A-001`, `A-002`, …).
- The clinic's `queuePolicy` decides the serving order:
  - `appointment`: booked time, then ticket number.
  - `arrival`: check-in time.
- A requeued patient goes behind the last waiting patient.

---

## Health

### GET /health
Liveness. Returns `{ "status": "ok", "version": "1.0.0" }`.

### GET /health/ready
Readiness: checks the database. Returns `200 { "status": "ready", "database": "ok" }`,
or `503` when the database is unreachable.

## Auth

### POST /auth/register
Creates a **patient** account. A `role` field, if sent, is ignored.

```json
{ "email": "ana@example.com", "password": "at-least-10-chars-1", "fullName": "Ana Putri", "phone": "+62 812 0000 0000" }
```

- Passwords need at least 10 characters, with letters and digits.
- Returns `201 { token, user }`, where `user` is `{ id, email, fullName, role, clinicIds }`.
- A duplicate e-mail (case-insensitive) returns `409`.

### POST /auth/login
`{ "email", "password" }` → `200 { token, user }`.
- An unknown e-mail and a wrong password get the same `401` and take the same time.
- Attempts are rate limited per IP and e-mail.

### GET /auth/me
Returns the current user: `{ id, email, fullName, role, clinicIds }`.

## Catalog

### GET /clinics
Active clinics: `{ data: Clinic[] }`.

A clinic object has these fields:
- `id`, `slug`, `name`, `address`
- `timezone`, `queuePolicy`
- `checkinOpensMinutes`, `checkinClosesMinutes`, `cancelCutoffMinutes`, `bookingHorizonDays`
- `active`

### GET /clinics/:id
A Clinic, plus `today`: the clinic's current local date.

### GET /clinics/:id/doctors
Returns `{ data: Doctor[] }`.
- A doctor object has `id`, `clinicId`, `fullName`, `specialty`, `slotMinutes`, `queuePrefix` and `active`.
- Patients see active doctors only.

### GET /doctors/:id
A Doctor, plus:
- `clinic`
- `schedule`: weekly blocks `{ id, weekday (1=Mon..7=Sun), startTime "HH:MM", endTime }` in clinic local time
- `timeOff`: upcoming `{ id, localDate, reason }`

### GET /doctors/:id/slots
Query `date=YYYY-MM-DD` (clinic local date, required). Returns
`{ doctorId, date, timezone, slotMinutes, data: [{ startsAt, endsAt, available }] }`.
- Slots are generated from the weekly schedule, using the clinic's timezone and
  daylight-saving rules.
- A day off returns no slots.
- `available` is false when the slot overlaps a live appointment, is in the
  past, or is beyond the booking horizon.

## Patient: appointments

### POST /appointments
Books a slot (patients only).

```json
{ "doctorId": "uuid", "startsAt": "2027-03-01T02:00:00Z", "reason": "Follow-up" }
```

- **Validation.** `startsAt` must be one of the doctor's free slots inside the
  booking horizon. Otherwise the response is `422 BUSINESS_RULE` or
  `409 SLOT_UNAVAILABLE`.
- **Double booking** is impossible. A PostgreSQL exclusion constraint rejects
  overlapping live appointments for the same doctor, and for the same patient.
  When requests race for one slot, exactly one succeeds and the others get
  `409 SLOT_UNAVAILABLE`.
- **Idempotency.** Send `Idempotency-Key: <8–128 chars [A-Za-z0-9_-]>`.
  - A repeat with the same key and body returns the stored response with the
    header `Idempotent-Replayed: true`.
  - Concurrent repeats wait for the first and then replay it.
  - The same key with a different body returns `422 IDEMPOTENCY_MISMATCH`.
  - Only successful responses are stored. Keys expire after 24 hours.

Returns `201 Appointment`:

```json
{
  "id": "uuid", "status": "booked", "startsAt": "…", "endsAt": "…", "serviceDate": "2027-03-01",
  "reason": "", "cancelReason": null, "version": 1,
  "clinic": { "id": "…", "name": "…", "timezone": "Asia/Jakarta" },
  "doctor": { "id": "…", "fullName": "…", "specialty": "…" },
  "patient": { "id": "…", "fullName": "…" },
  "queue": null,
  "createdAt": "…", "updatedAt": "…"
}
```

After check-in, `queue` is `{ id, ticketCode, status }`.

### GET /me/appointments
Query `scope=upcoming|past|all` (default `upcoming`).
- `upcoming` covers `booked` and `checked_in`, soonest first.
- `past` covers `completed`, `cancelled` and `no_show`, newest first.

Returns `{ data: Appointment[] }`.

### GET /me/appointments/:id
An Appointment plus `timeline: [{ action, at, data }]`, built from the audit log.
Patients do not see which staff member acted. Another patient's appointment
returns `404`.

### POST /me/appointments/:id/cancel
Body `{ "reason"? }`.
- A `booked` appointment can be cancelled until `cancelCutoffMinutes` before it
  starts; after that the response is `422`.
- A `checked_in` patient may leave the queue at any time before the
  consultation starts. The queue entry and the appointment both become `cancelled`.

### POST /me/appointments/:id/reschedule
Body `{ "startsAt": "…", "version": 3 }`.
- Allowed only for `booked` appointments, before the cancel cutoff.
- An outdated `version` returns `409 STALE_VERSION`.
- The new time must be a free slot.
- The appointment keeps its id and its old slot is freed.

### POST /me/appointments/:id/check-in
Self check-in from `checkinOpensMinutes` before the start time until
`checkinClosesMinutes` after it.
- Outside the window: `422`, with `details.reason` set to `too_early` or
  `too_late` and the window times.
- Success issues a ticket number and returns the Appointment.

## Patient: live queue

### GET /me/appointments/:id/queue
Snapshot of the patient's place in the queue:

```json
{
  "appointmentId": "…", "appointmentStatus": "checked_in", "serviceDate": "2027-03-01",
  "queue": { "ticketCode": "A-004", "status": "waiting", "peopleAhead": 2, "checkedInAt": "…", "calledAt": null, "finishedAt": null },
  "nowServing": [{ "ticketCode": "A-002", "status": "in_service" }],
  "generatedAt": "…"
}
```

- `queue` is `null` before check-in.
- `peopleAhead` is `0` once called, and `null` when the visit has ended.
- Only ticket codes of other patients are shown, never their names.

### GET /me/appointments/:id/queue/stream
**Server-Sent Events** (`text/event-stream`). Events:
- `ready`, once.
- `snapshot`: the same body as above. Sent on connect, then again after every
  committed change to that doctor's day.
- `: keep-alive` comments while idle (every `SSE_HEARTBEAT_SECONDS`, default 15).

Notes:
- Changes are signalled through PostgreSQL `LISTEN/NOTIFY`, so a change made
  through any API instance reaches every stream.
- Browsers' `EventSource` cannot send an `Authorization` header. Read the
  stream with `fetch` and a stream reader instead.
- `retry: 3000` is sent for clients that reconnect automatically.

## Patient: notifications

In-app only. No e-mail or SMS is sent in this version.

### GET /me/notifications
Query `unread=true` to filter. Returns
`{ data: [{ id, kind, title, body, appointmentId, readAt, createdAt }], unread }`
with the latest 100.

`kind` is one of:
- `booking_confirmed`, `booking_rescheduled`, `booking_cancelled`
- `checked_in`
- `queue_next`: sent once, when the patient reaches the head of the waiting line
- `queue_called`
- `visit_completed`, `marked_no_show`

### POST /me/notifications/read
Body `{ "ids"?: uuid[] }`. Without `ids`, marks all as read. Returns `{ marked }`.

## Staff: appointments

Staff can use these only for their assigned clinics (otherwise `403`). Admins can use them for any clinic.

### GET /staff/clinics/:id/appointments
Query `date?`, `doctorId?`, `status?`. Returns
`{ date, timezone, data: Appointment[] }` for the clinic's day.

### GET /staff/appointments/:id
An Appointment plus `timeline`. Here each entry also includes `actor` and `actorRole`.

### POST /staff/appointments/:id/check-in
Front-desk check-in. Staff may check a patient in **early**, but not after the window closes.

### POST /staff/appointments/:id/cancel
Body `{ "reason"? }`. Staff are not bound by the patient cutoff. They cannot
cancel once the consultation has started.

### POST /staff/appointments/:id/no-show
For a `booked` patient who never checked in. Allowed only after check-in has
closed (`422` before). For patients who checked in but missed their call, use
the queue's skip, then no-show.

## Staff: queue

### GET /staff/doctors/:id/queue
Query `date?`. Returns the full day view:

```json
{
  "doctorId": "…", "serviceDate": "2027-03-01",
  "inService": [Entry], "called": [Entry], "waiting": [Entry & { "position": 1 }], "skipped": [Entry], "finished": [Entry],
  "counts": { "notCheckedIn": 3, "waiting": 2, "completed": 5, "noShow": 1 },
  "generatedAt": "…"
}
```

An Entry has these fields:
- `id`, `appointmentId`
- `ticketCode`, `ticketNumber`, `status`, `patientName`
- `appointmentAt`, `checkedInAt`, `calledAt`, `serviceStartedAt`, `finishedAt`
- `callCount`

### GET /staff/doctors/:id/queue/stream
Server-Sent Events carrying the staff day view, with the same events as the patient stream.

### POST /staff/doctors/:id/queue/call-next
Query `date?`. Calls the next waiting patient by the clinic's policy.
- Returns `{ called: { id, ticketCode, status } }`, or `{ called: null }` when
  nobody is waiting.
- Two desks pressing at once call two different patients (`FOR UPDATE SKIP LOCKED`).

### POST /staff/queue-entries/:id/start
`called` → `in_service`. A doctor has at most one patient in service, so a
second start returns `409 CONFLICT`.

### POST /staff/queue-entries/:id/complete
`in_service` → `completed`. The appointment becomes `completed`.

### POST /staff/queue-entries/:id/skip
`called` → `skipped`: the patient did not come when called.

### POST /staff/queue-entries/:id/requeue
`skipped` → `waiting`, behind the last waiting patient.

### POST /staff/queue-entries/:id/no-show
`skipped` → `no_show`. The appointment becomes `no_show`.

Every queue action returns `{ id, ticketCode, status }`. A transition that is
not allowed returns `409 INVALID_STATE` with the current status.

## Staff: operations

### GET /staff/clinics/:id/dashboard
Query `date?`. Every figure is computed from recorded rows and timestamps. A
figure with no data is `null`, never a placeholder.

```json
{
  "clinicId": "…", "date": "2027-03-02", "timezone": "Asia/Jakarta",
  "appointments": { "booked": 1, "checked_in": 0, "completed": 1, "cancelled": 0, "no_show": 1 },
  "noShowRate": 0.5,
  "waitMinutes": { "average": 10, "max": 10, "samples": 1 },
  "serviceMinutes": { "average": 12, "samples": 1 },
  "doctors": [{ "id": "…", "fullName": "…", "booked": 3, "waiting": 0, "completed": 1, "noShow": 1, "nowServing": null }]
}
```

- Wait time runs from check-in to call.
- Service time runs from start to completion.
- `noShowRate` is `no_show / (completed + no_show)`.

### GET /staff/clinics/:id/audit-logs
Paged. Returns `[{ id, action, entityType, entityId, appointmentId, data, createdAt, actorName, actorRole }]`, newest first.

## Admin

### POST /admin/clinics
`{ slug, name, timezone (IANA), address?, queuePolicy?, checkinOpensMinutes?, checkinClosesMinutes?, cancelCutoffMinutes?, bookingHorizonDays? }` → `201 Clinic`.
- An unknown timezone returns `400`.

### PATCH /admin/clinics/:id
Any clinic field except `slug`, plus `active`.
- The timezone cannot change while the clinic has upcoming appointments (`422`).

### POST /admin/clinics/:id/doctors
`{ fullName, specialty?, slotMinutes? (5,10,15,20,30,45,60), queuePrefix? (1–2 capitals) }` → `201 Doctor`.

### PATCH /admin/doctors/:id
Any doctor field, plus `active`.
- `slotMinutes` cannot change while the doctor has booked appointments (`422`).

### PUT /admin/doctors/:id/schedule
`{ blocks: [{ weekday, startTime: "HH:MM", endTime: "HH:MM" }] }` replaces the weekly schedule.
- Overlapping or inverted blocks return `400`.
- Existing bookings keep their times.

Returns `{ doctorId, schedule }`.

### POST /admin/doctors/:id/time-off
`{ localDate, reason? }` → `201`.
- Refused with `409` while the doctor has live appointments that day.

### DELETE /admin/time-off/:id
Removes a day off → `204`.

### GET /admin/users
Paged.
- Query `role?` and `q?` (name or e-mail; LIKE wildcards are matched literally).

Returns `[{ id, email, fullName, phone, role, active, createdAt, clinicIds }]`.

### POST /admin/users
`{ email, password, fullName, phone?, role: "staff"|"admin", clinicIds }` → `201`.
- Staff need at least one clinic.

### PATCH /admin/users/:id
`{ active?, clinicIds? }`.
- Admins cannot deactivate themselves.
- Only staff have clinic assignments.

### GET /admin/audit-logs
Paged audit log across all clinics, newest first.
