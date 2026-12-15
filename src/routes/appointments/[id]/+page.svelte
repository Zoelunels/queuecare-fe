<script lang="ts">
  import { page } from "$app/state";
  import { api, ApiError, errorMessage } from "#lib/api/index.ts";
  import { AppointmentDetail, PatientQueue } from "#lib/api/schemas.ts";
  import ErrorBanner from "#lib/components/ErrorBanner.svelte";
  import LiveIndicator from "#lib/components/LiveIndicator.svelte";
  import SlotPicker from "#lib/components/SlotPicker.svelte";
  import StatusBadge from "#lib/components/StatusBadge.svelte";
  import { TIMELINE_LABEL } from "#lib/labels.ts";
  import { LiveFeed } from "#lib/live/feed.svelte.ts";
  import { session } from "#lib/session.svelte.ts";
  import { formatDateTime, formatTime, zoneLabel } from "#lib/time.ts";

  const id = $derived(page.params.id!);
  let appt = $state<AppointmentDetail | null>(null);
  let error = $state<string | null>(null);
  let notice = $state<string | null>(page.url.searchParams.get("booked") ? "Your appointment is booked. A confirmation is in your notifications." : null);
  let busy = $state(false);
  let rescheduling = $state(false);
  let newTime = $state<string | null>(null);
  let feed = $state<LiveFeed<PatientQueue> | null>(null);

  async function load() {
    try {
      appt = await api.get(`/me/appointments/${id}`, AppointmentDetail);
    } catch (e) {
      error = errorMessage(e);
    }
  }

  $effect(() => {
    void id;
    void load();
  });

  // Follow the queue only while the visit is live (booked → waiting for check-in, or checked in).
  const live = $derived(appt !== null && (appt.status === "booked" || appt.status === "checked_in"));
  $effect(() => {
    if (!live) return;
    const f = new LiveFeed({
      streamUrl: `${api.baseUrl}/api/v1/me/appointments/${id}/queue/stream`,
      poll: () => api.get(`/me/appointments/${id}/queue`, PatientQueue),
      schema: PatientQueue,
      getToken: () => session.token,
    });
    feed = f;
    f.start();
    return () => f.stop();
  });

  // When the queue reports a different appointment status (e.g. completed by staff), reload the details.
  $effect(() => {
    const s = feed?.data?.appointmentStatus;
    if (appt && s && s !== appt.status) void load();
  });

  async function act(path: string, body: unknown = {}, done?: string) {
    busy = true;
    error = null;
    notice = null;
    try {
      await api.post(`/me/appointments/${id}/${path}`, body);
      await load();
      await feed?.refresh();
      notice = done ?? null;
    } catch (e) {
      if (e instanceof ApiError && e.code === "STALE_VERSION") {
        error = "This appointment changed in the meantime. The latest version is shown; please try again.";
        await load();
      } else error = errorMessage(e);
    } finally {
      busy = false;
    }
  }

  async function reschedule() {
    if (!appt || !newTime) return;
    await act("reschedule", { startsAt: newTime, version: appt.version }, "Appointment moved.");
    rescheduling = false;
    newTime = null;
  }

  async function cancel() {
    if (!confirm(appt?.status === "checked_in" ? "Leave the queue and cancel this visit?" : "Cancel this appointment?")) return;
    await act("cancel", {}, "Appointment cancelled.");
  }

  const q = $derived(feed?.data?.queue ?? null);
</script>

{#if !appt}
  <ErrorBanner message={error} />
  {#if !error}<p class="text-sm text-slate-500">Loading…</p>{/if}
{:else}
  {@const tz = appt.clinic.timezone}
  <a href="/appointments" class="text-sm text-brand-700 hover:underline">← My appointments</a>
  <div class="mt-3 mb-6 flex flex-wrap items-center gap-3">
    <h1 class="text-2xl font-semibold">{appt.doctor.fullName}</h1>
    <StatusBadge status={appt.status} />
  </div>

  <div class="mb-4 space-y-3">
    {#if notice}<div class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice}</div>{/if}
    <ErrorBanner message={error} />
  </div>

  <div class="grid gap-6 lg:grid-cols-[1fr_340px]">
    <div class="space-y-6">
      {#if live}
        <section class="card" data-testid="queue-card">
          <div class="mb-4 flex items-center justify-between">
            <h2 class="font-medium">Your place in the queue</h2>
            {#if feed}<LiveIndicator mode={feed.mode} updatedAt={feed.updatedAt} />{/if}
          </div>
          {#if !q}
            <p class="text-sm text-slate-600">You get a queue number when you check in. Check-in opens shortly before your appointment.</p>
          {:else}
            <div class="flex flex-wrap items-end gap-8">
              <div>
                <p class="text-xs uppercase tracking-wide text-slate-500">Ticket</p>
                <p class="font-mono text-5xl font-bold text-brand-800" data-testid="ticket">{q.ticketCode}</p>
              </div>
              <div>
                <p class="text-xs uppercase tracking-wide text-slate-500">Status</p>
                <p class="mt-1"><StatusBadge kind="queue" status={q.status} /></p>
              </div>
              {#if q.status === "waiting"}
                <div>
                  <p class="text-xs uppercase tracking-wide text-slate-500">People ahead of you</p>
                  <p class="text-3xl font-semibold" data-testid="people-ahead">{q.peopleAhead}</p>
                </div>
              {/if}
            </div>
            {#if q.status === "called"}
              <p class="mt-4 rounded-lg bg-violet-50 px-4 py-3 font-medium text-violet-900" role="status">It's your turn — please go to the consultation room.</p>
            {:else if q.status === "waiting" && q.peopleAhead === 0}
              <p class="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-amber-900">You're next. Please stay nearby.</p>
            {:else if q.status === "skipped"}
              <p class="mt-4 rounded-lg bg-orange-50 px-4 py-3 text-orange-900">You were called but missed it. Please speak to the front desk.</p>
            {/if}
            <p class="mt-4 text-sm text-slate-600">
              Now serving:
              {#if feed?.data?.nowServing.length}
                {#each feed.data.nowServing as s (s.ticketCode)}<span class="mr-2 font-mono font-semibold">{s.ticketCode}</span>{/each}
              {:else}<span class="text-slate-400">nobody yet</span>{/if}
            </p>
          {/if}
        </section>
      {/if}

      <section class="card">
        <h2 class="mb-3 font-medium">Details</h2>
        <dl class="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt class="text-slate-500">When</dt><dd>{formatDateTime(appt.startsAt, tz)} – {formatTime(appt.endsAt, tz)} ({zoneLabel(tz, new Date(appt.startsAt))})</dd></div>
          <div><dt class="text-slate-500">Where</dt><dd>{appt.clinic.name}</dd></div>
          <div><dt class="text-slate-500">Doctor</dt><dd>{appt.doctor.fullName}, {appt.doctor.specialty}</dd></div>
          <div><dt class="text-slate-500">Reason</dt><dd>{appt.reason || "—"}</dd></div>
          {#if appt.cancelReason}<div><dt class="text-slate-500">Cancellation</dt><dd>{appt.cancelReason}</dd></div>{/if}
        </dl>
      </section>

      {#if rescheduling}
        <section class="card space-y-4">
          <h2 class="font-medium">Choose a new time</h2>
          <SlotPicker doctorId={appt.doctor.id} timezone={tz} exclude={appt.startsAt} bind:selected={newTime} />
          <div class="flex gap-2">
            <button class="btn-primary" disabled={!newTime || busy} onclick={reschedule}>Move appointment</button>
            <button class="btn-secondary" onclick={() => (rescheduling = false)}>Keep current time</button>
          </div>
        </section>
      {/if}
    </div>

    <aside class="space-y-6">
      <section class="card space-y-2">
        <h2 class="mb-2 font-medium">Actions</h2>
        {#if appt.status === "booked"}
          <button class="btn-primary w-full" disabled={busy} onclick={() => act("check-in", {}, "You're checked in.")}>Check in</button>
          <button class="btn-secondary w-full" disabled={busy} onclick={() => (rescheduling = true)}>Reschedule</button>
          <button class="btn-danger w-full" disabled={busy} onclick={cancel}>Cancel appointment</button>
        {:else if appt.status === "checked_in" && q?.status !== "in_service"}
          <button class="btn-danger w-full" disabled={busy} onclick={cancel}>Leave the queue</button>
        {:else}
          <p class="text-sm text-slate-500">No actions available.</p>
        {/if}
      </section>

      <section class="card">
        <h2 class="mb-3 font-medium">History</h2>
        <ol class="space-y-3 border-l border-slate-200 pl-4 text-sm" data-testid="timeline">
          {#each appt.timeline as t, i (i)}
            <li>
              <p class="font-medium">{TIMELINE_LABEL[t.action] ?? t.action}</p>
              <p class="text-xs text-slate-500">{formatDateTime(t.at, tz)}</p>
            </li>
          {/each}
        </ol>
      </section>
    </aside>
  </div>
{/if}
