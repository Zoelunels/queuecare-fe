<script lang="ts">
  import { api, errorMessage } from "#lib/api/index.ts";
  import { Clinic, Dashboard, list } from "#lib/api/schemas.ts";
  import ErrorBanner from "#lib/components/ErrorBanner.svelte";
  import { session } from "#lib/session.svelte.ts";
  import { addDays, formatDate, todayIn } from "#lib/time.ts";

  let clinics = $state<Clinic[]>([]);
  let clinicId = $state<string | null>(null);
  let date = $state<string | null>(null);
  let data = $state<Dashboard | null>(null);
  let error = $state<string | null>(null);

  $effect(() => {
    api
      .get("/clinics", list(Clinic))
      .then((r) => (clinics = session.user?.role === "admin" ? r.data : r.data.filter((c) => session.user?.clinicIds.includes(c.id))))
      .catch((e) => (error = errorMessage(e)));
  });

  const clinic = $derived(clinics.find((c) => c.id === clinicId) ?? null);

  $effect(() => {
    if (!clinicId && clinics.length) clinicId = clinics[0]!.id;
  });
  $effect(() => {
    if (clinic) date = todayIn(clinic.timezone);
  });
  $effect(() => {
    const c = clinicId;
    const d = date;
    if (!c || !d) return;
    data = null;
    api
      .get(`/staff/clinics/${c}/dashboard?date=${d}`, Dashboard)
      .then((r) => (data = r))
      .catch((e) => (error = errorMessage(e)));
  });

  const STATUS_ROWS: [string, string][] = [
    ["booked", "Booked, not checked in"],
    ["checked_in", "In the queue"],
    ["completed", "Completed"],
    ["cancelled", "Cancelled"],
    ["no_show", "No-show"],
  ];
  const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`);
  const mins = (x: number | null) => (x === null ? "—" : `${x} min`);
</script>

<div class="mb-6 flex flex-wrap items-end gap-4">
  <div class="mr-auto">
    <h1 class="text-2xl font-semibold">Operations dashboard</h1>
    <p class="text-sm text-slate-500">Figures are computed from the day's recorded check-in, call and completion times. "—" means there is no data yet.</p>
  </div>
  <label class="text-sm"><span class="label">Clinic</span>
    <select class="input" bind:value={clinicId}>{#each clinics as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
  </label>
  {#if date}
    <div class="flex items-center gap-1">
      <button class="btn-secondary" aria-label="Previous day" onclick={() => (date = addDays(date!, -1))}>‹</button>
      <span class="min-w-40 text-center text-sm font-medium">{formatDate(date)}</span>
      <button class="btn-secondary" aria-label="Next day" onclick={() => (date = addDays(date!, 1))}>›</button>
    </div>
  {/if}
</div>

<ErrorBanner message={error} />

{#if data}
  <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="dashboard">
    <div class="card"><p class="text-sm text-slate-500">Completed visits</p><p class="text-3xl font-semibold">{data.appointments.completed ?? 0}</p></div>
    <div class="card"><p class="text-sm text-slate-500">Average wait (check-in → call)</p><p class="text-3xl font-semibold" data-testid="avg-wait">{mins(data.waitMinutes.average)}</p><p class="text-xs text-slate-500">max {mins(data.waitMinutes.max)} · {data.waitMinutes.samples} visits</p></div>
    <div class="card"><p class="text-sm text-slate-500">Average consultation</p><p class="text-3xl font-semibold">{mins(data.serviceMinutes.average)}</p><p class="text-xs text-slate-500">{data.serviceMinutes.samples} visits</p></div>
    <div class="card"><p class="text-sm text-slate-500">No-show rate</p><p class="text-3xl font-semibold">{pct(data.noShowRate)}</p><p class="text-xs text-slate-500">of finished visits</p></div>
  </div>

  <div class="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
    <section class="card">
      <h2 class="mb-3 font-medium">Appointments by status</h2>
      <dl class="space-y-2 text-sm">
        {#each STATUS_ROWS as [k, label] (k)}
          <div class="flex justify-between"><dt class="text-slate-600">{label}</dt><dd class="font-medium">{data.appointments[k] ?? 0}</dd></div>
        {/each}
      </dl>
    </section>
    <section class="card overflow-x-auto">
      <h2 class="mb-3 font-medium">By doctor</h2>
      <table class="w-full text-sm">
        <thead class="text-left text-slate-500"><tr><th class="py-1">Doctor</th><th>Booked</th><th>Waiting</th><th>Completed</th><th>No-show</th><th>With doctor</th></tr></thead>
        <tbody>
          {#each data.doctors as d (d.id)}
            <tr class="border-t border-slate-100"><td class="py-2">{d.fullName}</td><td>{d.booked}</td><td>{d.waiting}</td><td>{d.completed}</td><td>{d.noShow}</td><td class="font-mono">{d.nowServing ?? "—"}</td></tr>
          {/each}
        </tbody>
      </table>
    </section>
  </div>
{:else if !error}
  <p class="text-sm text-slate-500">Loading…</p>
{/if}
