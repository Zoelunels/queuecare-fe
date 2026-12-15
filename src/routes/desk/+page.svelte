<script lang="ts">
  import { api, errorMessage } from "#lib/api/index.ts";
  import { Appointment, Clinic, Doctor, list, StaffQueue, type QueueEntry } from "#lib/api/schemas.ts";
  import { z } from "zod";
  import ErrorBanner from "#lib/components/ErrorBanner.svelte";
  import LiveIndicator from "#lib/components/LiveIndicator.svelte";
  import StatusBadge from "#lib/components/StatusBadge.svelte";
  import { LiveFeed } from "#lib/live/feed.svelte.ts";
  import { session } from "#lib/session.svelte.ts";
  import { addDays, formatDate, formatTime, minutesBetween, todayIn, zoneLabel } from "#lib/time.ts";

  const DayList = z.object({ date: z.string(), timezone: z.string(), data: z.array(Appointment) });

  let clinics = $state<Clinic[]>([]);
  let clinicId = $state<string | null>(null);
  let doctors = $state<Doctor[]>([]);
  let doctorId = $state<string | null>(null);
  let date = $state<string | null>(null);
  let day = $state<Appointment[]>([]);
  let error = $state<string | null>(null);
  let busy = $state<string | null>(null);
  let feed = $state<LiveFeed<z.infer<typeof StaffQueue>> | null>(null);

  const clinic = $derived(clinics.find((c) => c.id === clinicId) ?? null);
  const user = $derived(session.user);

  $effect(() => {
    api
      .get("/clinics", list(Clinic))
      .then((r) => {
        const mine = user?.role === "admin" ? r.data : r.data.filter((c) => user?.clinicIds.includes(c.id));
        clinics = mine;
        clinicId ??= mine[0]?.id ?? null;
      })
      .catch((e) => (error = errorMessage(e)));
  });

  $effect(() => {
    const c = clinic;
    doctorId = null;
    doctors = [];
    if (!c) return;
    date = todayIn(c.timezone);
    api
      .get(`/clinics/${c.id}/doctors`, list(Doctor))
      .then((r) => {
        doctors = r.data.filter((d) => d.active);
        doctorId = doctors[0]?.id ?? null;
      })
      .catch((e) => (error = errorMessage(e)));
  });

  async function loadDay() {
    if (!clinicId || !doctorId || !date) return;
    try {
      day = (await api.get(`/staff/clinics/${clinicId}/appointments?date=${date}&doctorId=${doctorId}`, DayList)).data;
    } catch (e) {
      error = errorMessage(e);
    }
  }

  $effect(() => {
    const d = doctorId;
    const dt = date;
    if (!d || !dt) return;
    void loadDay();
    const f = new LiveFeed({
      streamUrl: `${api.baseUrl}/api/v1/staff/doctors/${d}/queue/stream?date=${dt}`,
      poll: () => api.get(`/staff/doctors/${d}/queue?date=${dt}`, StaffQueue),
      schema: StaffQueue,
      getToken: () => session.token,
    });
    feed = f;
    f.start();
    return () => f.stop();
  });

  // Every queue snapshot can change the day list too (check-ins from patients' phones, completions).
  $effect(() => {
    if (feed?.updatedAt) void loadDay();
  });

  async function run(key: string, path: string, body: unknown = {}) {
    busy = key;
    error = null;
    try {
      await api.post(path, body);
      await Promise.all([loadDay(), feed?.refresh()]);
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = null;
    }
  }

  const q = $derived(feed?.data ?? null);
  const entryAction = (e: QueueEntry, action: string) => run(`${e.id}:${action}`, `/staff/queue-entries/${e.id}/${action}`);
  const waitedMin = (e: QueueEntry) => minutesBetween(e.checkedInAt, e.calledAt ?? new Date().toISOString());
</script>

<div class="mb-6 flex flex-wrap items-end gap-4">
  <div class="mr-auto">
    <h1 class="text-2xl font-semibold">Front desk</h1>
    {#if clinic}<p class="text-sm text-slate-500">{clinic.name} · {clinic.timezone} ({zoneLabel(clinic.timezone)}) · served by {clinic.queuePolicy === "arrival" ? "arrival order" : "appointment time"}</p>{/if}
  </div>
  {#if clinics.length > 1}
    <label class="text-sm">
      <span class="label">Clinic</span>
      <select class="input" bind:value={clinicId}>{#each clinics as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
    </label>
  {/if}
  {#if date}
    <div class="flex items-center gap-1">
      <button class="btn-secondary" aria-label="Previous day" onclick={() => (date = addDays(date!, -1))}>‹</button>
      <span class="min-w-40 text-center text-sm font-medium" data-testid="desk-date">{formatDate(date)}</span>
      <button class="btn-secondary" aria-label="Next day" onclick={() => (date = addDays(date!, 1))}>›</button>
    </div>
  {/if}
</div>

{#if clinics.length === 0 && !error}<p class="card text-sm text-slate-600">You are not assigned to a clinic yet. Ask an admin.</p>{/if}

<div class="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Doctor">
  {#each doctors as d (d.id)}
    <button role="tab" aria-selected={doctorId === d.id} class={doctorId === d.id ? "btn-primary" : "btn-secondary"} onclick={() => (doctorId = d.id)}>{d.fullName}</button>
  {/each}
</div>

<div class="mb-4"><ErrorBanner message={error} /></div>

{#if clinic && doctorId}
  {@const tz = clinic.timezone}
  <div class="grid gap-6 xl:grid-cols-[1fr_1fr]">
    <section class="card" data-testid="queue-board">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 class="font-medium">Queue</h2>
        {#if feed}<LiveIndicator mode={feed.mode} updatedAt={feed.updatedAt} />{/if}
      </div>
      {#if q}
        <div class="mb-4 grid grid-cols-4 gap-2 text-center text-xs">
          <div class="rounded-lg bg-slate-50 p-2"><p class="text-lg font-semibold">{q.counts.waiting}</p>waiting</div>
          <div class="rounded-lg bg-slate-50 p-2"><p class="text-lg font-semibold">{q.counts.notCheckedIn}</p>not checked in</div>
          <div class="rounded-lg bg-slate-50 p-2"><p class="text-lg font-semibold">{q.counts.completed}</p>done</div>
          <div class="rounded-lg bg-slate-50 p-2"><p class="text-lg font-semibold">{q.counts.noShow}</p>no-show</div>
        </div>
        <button class="btn-primary mb-4 w-full py-3 text-base" disabled={busy !== null || q.waiting.length === 0} onclick={() => run("call", `/staff/doctors/${doctorId}/queue/call-next?date=${date}`)}>
          {q.waiting.length ? `Call next (${q.waiting[0]!.ticketCode})` : "Nobody waiting"}
        </button>

        {#snippet row(e: QueueEntry, actions: [string, string][], extra?: string)}
          <li class="flex items-center justify-between gap-3 py-2" data-ticket={e.ticketCode}>
            <div class="flex items-center gap-3">
              <span class="w-16 font-mono font-semibold">{e.ticketCode}</span>
              <div>
                <p class="text-sm font-medium">{e.patientName}</p>
                <p class="text-xs text-slate-500">appt {formatTime(e.appointmentAt, tz)} · in {formatTime(e.checkedInAt, tz)}{extra ? ` · ${extra}` : ""}</p>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <StatusBadge kind="queue" status={e.status} />
              {#each actions as [action, label] (action)}
                <button class="btn-secondary px-2.5 py-1 text-xs" disabled={busy !== null} onclick={() => entryAction(e, action)}>{label}</button>
              {/each}
            </div>
          </li>
        {/snippet}

        <ul class="divide-y divide-slate-100">
          {#each q.inService as e (e.id)}{@render row(e, [["complete", "Complete"]], `started ${formatTime(e.serviceStartedAt!, tz)}`)}{/each}
          {#each q.called as e (e.id)}{@render row(e, [["start", "Start"], ["skip", "Not here"]], `called ${formatTime(e.calledAt!, tz)}`)}{/each}
          {#each q.waiting as e (e.id)}{@render row(e, [], `#${e.position} · waited ${waitedMin(e)} min`)}{/each}
          {#each q.skipped as e (e.id)}{@render row(e, [["requeue", "Requeue"], ["no-show", "No-show"]])}{/each}
        </ul>
        {#if q.inService.length + q.called.length + q.waiting.length + q.skipped.length === 0}
          <p class="text-sm text-slate-500">The queue is empty.</p>
        {/if}
        {#if q.finished.length}
          <details class="mt-4 text-sm">
            <summary class="cursor-pointer text-slate-600">Finished today ({q.finished.length})</summary>
            <ul class="mt-2 divide-y divide-slate-100">{#each q.finished as e (e.id)}{@render row(e, [])}{/each}</ul>
          </details>
        {/if}
      {:else}
        <p class="text-sm text-slate-500">Loading queue…</p>
      {/if}
    </section>

    <section class="card">
      <h2 class="mb-4 font-medium">Appointments</h2>
      {#if day.length === 0}
        <p class="text-sm text-slate-500">No appointments for this doctor on this day.</p>
      {:else}
        <ul class="divide-y divide-slate-100" data-testid="day-list">
          {#each day as a (a.id)}
            <li class="flex items-center justify-between gap-3 py-2" data-appointment={a.id}>
              <div>
                <p class="text-sm font-medium"><span class="mr-2 font-mono">{formatTime(a.startsAt, tz)}</span>{a.patient.fullName}</p>
                {#if a.reason}<p class="text-xs text-slate-500">{a.reason}</p>{/if}
              </div>
              <div class="flex items-center gap-2">
                {#if a.queue?.ticketCode}<span class="font-mono text-xs">{a.queue.ticketCode}</span>{/if}
                <StatusBadge status={a.status} />
                {#if a.status === "booked"}
                  <button class="btn-secondary px-2.5 py-1 text-xs" disabled={busy !== null} onclick={() => run(`${a.id}:in`, `/staff/appointments/${a.id}/check-in`)}>Check in</button>
                  <button class="btn-secondary px-2.5 py-1 text-xs" disabled={busy !== null} onclick={() => run(`${a.id}:ns`, `/staff/appointments/${a.id}/no-show`)}>No-show</button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
{/if}
