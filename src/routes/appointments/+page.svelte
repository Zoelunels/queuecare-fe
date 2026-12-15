<script lang="ts">
  import { api, errorMessage } from "#lib/api/index.ts";
  import { Appointment, list } from "#lib/api/schemas.ts";
  import ErrorBanner from "#lib/components/ErrorBanner.svelte";
  import StatusBadge from "#lib/components/StatusBadge.svelte";
  import { formatDateTime, zoneLabel } from "#lib/time.ts";

  let scope = $state<"upcoming" | "past">("upcoming");
  let items = $state<Appointment[] | null>(null);
  let error = $state<string | null>(null);

  $effect(() => {
    const s = scope;
    items = null;
    api.get(`/me/appointments?scope=${s}`, list(Appointment)).then((r) => (items = r.data)).catch((e) => (error = errorMessage(e)));
  });
</script>

<div class="mb-6 flex items-center justify-between">
  <h1 class="text-2xl font-semibold">My appointments</h1>
  <a class="btn-primary" href="/book">Book an appointment</a>
</div>
<div class="mb-4 flex gap-2" role="tablist">
  {#each [["upcoming", "Upcoming"], ["past", "Past"]] as [value, label] (value)}
    <button role="tab" aria-selected={scope === value} class={scope === value ? "btn-primary" : "btn-secondary"} onclick={() => (scope = value as "upcoming" | "past")}>{label}</button>
  {/each}
</div>
<ErrorBanner message={error} />
{#if items === null}
  <p class="text-sm text-slate-500">Loading…</p>
{:else if items.length === 0}
  <div class="card text-sm text-slate-600">
    {scope === "upcoming" ? "You have no upcoming appointments." : "No past appointments yet."}
    {#if scope === "upcoming"}<a class="ml-1 font-medium text-brand-700 hover:underline" href="/book">Book one</a>{/if}
  </div>
{:else}
  <ul class="space-y-3" data-testid="appointment-list">
    {#each items as a (a.id)}
      <li>
        <a href={`/appointments/${a.id}`} class="card flex items-center justify-between gap-4 hover:border-brand-600">
          <div>
            <p class="font-medium">{a.doctor.fullName} <span class="font-normal text-slate-500">· {a.doctor.specialty}</span></p>
            <p class="text-sm text-slate-600">{a.clinic.name} · {formatDateTime(a.startsAt, a.clinic.timezone)} ({zoneLabel(a.clinic.timezone, new Date(a.startsAt))})</p>
          </div>
          <div class="flex items-center gap-3">
            {#if a.queue?.ticketCode}<span class="font-mono text-sm font-semibold">{a.queue.ticketCode}</span>{/if}
            <StatusBadge status={a.status} />
          </div>
        </a>
      </li>
    {/each}
  </ul>
{/if}
