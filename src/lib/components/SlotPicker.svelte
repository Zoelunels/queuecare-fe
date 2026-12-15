<script lang="ts">
  import { api, errorMessage } from "#lib/api/index.ts";
  import { SlotList, type Slot } from "#lib/api/schemas.ts";
  import { addDays, formatDate, formatTime, todayIn, zoneLabel } from "#lib/time.ts";

  let {
    doctorId,
    timezone,
    selected = $bindable<string | null>(null),
    exclude = null,
    reload = 0,
  }: { doctorId: string; timezone: string; selected?: string | null; exclude?: string | null; reload?: number } = $props();

  const today = $derived(todayIn(timezone));
  let date = $state("");
  let slots = $state<Slot[]>([]);
  let loading = $state(false);
  let error = $state<string | null>(null);

  $effect(() => {
    if (!date) date = today;
  });

  $effect(() => {
    const d = date;
    const id = doctorId;
    void reload;
    if (!d || !id) return;
    loading = true;
    error = null;
    selected = null;
    const ctrl = new AbortController();
    api
      .get(`/doctors/${id}/slots?date=${d}`, SlotList, ctrl.signal)
      .then((r) => (slots = r.data))
      .catch((e) => {
        if ((e as Error).name !== "AbortError") error = errorMessage(e);
      })
      .finally(() => (loading = false));
    return () => ctrl.abort();
  });

  const days = $derived(Array.from({ length: 14 }, (_, i) => addDays(today, i)));
  const free = $derived(slots.filter((s) => s.available && s.startsAt !== exclude));
</script>

<div class="space-y-4">
  <div>
    <p class="label">Day</p>
    <div class="flex gap-2 overflow-x-auto pb-1" role="listbox" aria-label="Choose a day">
      {#each days as d (d)}
        <button
          type="button"
          role="option"
          aria-selected={d === date}
          class="shrink-0 rounded-lg border px-3 py-2 text-left text-xs {d === date ? 'border-brand-700 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white hover:bg-slate-50'}"
          onclick={() => (date = d)}
        >
          {formatDate(d).replace(/ \d{4}$/, "")}
        </button>
      {/each}
    </div>
  </div>

  <div>
    <p class="label">Time <span class="font-normal text-slate-500">(clinic time, {zoneLabel(timezone)})</span></p>
    {#if error}
      <p class="text-sm text-red-700">{error}</p>
    {:else if loading}
      <p class="text-sm text-slate-500">Loading slots…</p>
    {:else if slots.length === 0}
      <p class="text-sm text-slate-500">The doctor does not see patients on this day.</p>
    {:else if free.length === 0}
      <p class="text-sm text-slate-500">No free slots left on this day. Try another day.</p>
    {:else}
      <div class="grid grid-cols-4 gap-2 sm:grid-cols-6" data-testid="slots">
        {#each slots as s (s.startsAt)}
          {@const usable = s.available && s.startsAt !== exclude}
          <button
            type="button"
            disabled={!usable}
            class="rounded-lg border px-2 py-2 text-sm {selected === s.startsAt
              ? 'border-brand-700 bg-brand-700 text-white'
              : usable
                ? 'border-slate-200 bg-white hover:border-brand-600'
                : 'border-slate-100 bg-slate-50 text-slate-300 line-through'}"
            aria-pressed={selected === s.startsAt}
            data-slot={s.startsAt}
            onclick={() => (selected = s.startsAt)}
          >
            {formatTime(s.startsAt, timezone)}
          </button>
        {/each}
      </div>
    {/if}
  </div>
</div>
