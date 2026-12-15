<script lang="ts">
  import { goto } from "$app/navigation";
  import { api, ApiError, errorMessage } from "#lib/api/index.ts";
  import { Appointment, Clinic, Doctor, list } from "#lib/api/schemas.ts";
  import ErrorBanner from "#lib/components/ErrorBanner.svelte";
  import SlotPicker from "#lib/components/SlotPicker.svelte";
  import { formatDateTime, zoneLabel } from "#lib/time.ts";

  let clinics = $state<Clinic[]>([]);
  let doctors = $state<Doctor[]>([]);
  let clinicId = $state<string | null>(null);
  let doctorId = $state<string | null>(null);
  let startsAt = $state<string | null>(null);
  let reason = $state("");
  let error = $state<string | null>(null);
  let busy = $state(false);
  let reloadSlots = $state(0);
  // One key per intended booking: a retry or double-click replays instead of booking twice.
  let idempotencyKey = $state(crypto.randomUUID());

  const clinic = $derived(clinics.find((c) => c.id === clinicId) ?? null);
  const doctor = $derived(doctors.find((d) => d.id === doctorId) ?? null);

  $effect(() => {
    api.get("/clinics", list(Clinic)).then((r) => (clinics = r.data)).catch((e) => (error = errorMessage(e)));
  });

  $effect(() => {
    const id = clinicId;
    doctorId = null;
    doctors = [];
    if (!id) return;
    api.get(`/clinics/${id}/doctors`, list(Doctor)).then((r) => (doctors = r.data)).catch((e) => (error = errorMessage(e)));
  });

  $effect(() => {
    // A different choice is a different booking.
    void [doctorId, startsAt, reason];
    idempotencyKey = crypto.randomUUID();
  });

  async function confirm() {
    if (!doctorId || !startsAt) return;
    busy = true;
    error = null;
    try {
      const appt = await api.post("/appointments", { doctorId, startsAt, reason }, Appointment, idempotencyKey);
      await goto(`/appointments/${appt.id}?booked=1`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "SLOT_UNAVAILABLE") {
        error = `${err.message}. Please pick another time.`;
        startsAt = null;
        reloadSlots++;
      } else error = errorMessage(err);
    } finally {
      busy = false;
    }
  }
</script>

<h1 class="mb-6 text-2xl font-semibold">Book an appointment</h1>
<div class="grid gap-6 lg:grid-cols-[1fr_320px]">
  <div class="space-y-6">
    <ErrorBanner message={error} />
    <section class="card">
      <h2 class="mb-3 font-medium">1. Clinic</h2>
      <div class="grid gap-3 sm:grid-cols-2">
        {#each clinics as c (c.id)}
          <button
            type="button"
            class="rounded-lg border p-4 text-left {clinicId === c.id ? 'border-brand-700 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}"
            aria-pressed={clinicId === c.id}
            onclick={() => (clinicId = c.id)}
          >
            <p class="font-medium">{c.name}</p>
            <p class="text-xs text-slate-500">{c.address}</p>
            <p class="mt-1 text-xs text-slate-500">Times shown in {c.timezone} ({zoneLabel(c.timezone)})</p>
          </button>
        {/each}
      </div>
    </section>

    {#if clinic}
      <section class="card">
        <h2 class="mb-3 font-medium">2. Doctor</h2>
        {#if doctors.length === 0}<p class="text-sm text-slate-500">No doctors are taking bookings at this clinic.</p>{/if}
        <div class="grid gap-3 sm:grid-cols-2">
          {#each doctors as d (d.id)}
            <button
              type="button"
              class="rounded-lg border p-4 text-left {doctorId === d.id ? 'border-brand-700 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}"
              aria-pressed={doctorId === d.id}
              onclick={() => (doctorId = d.id)}
            >
              <p class="font-medium">{d.fullName}</p>
              <p class="text-xs text-slate-500">{d.specialty} · {d.slotMinutes}-minute visits</p>
            </button>
          {/each}
        </div>
      </section>
    {/if}

    {#if clinic && doctor}
      <section class="card">
        <h2 class="mb-3 font-medium">3. Time</h2>
        <SlotPicker doctorId={doctor.id} timezone={clinic.timezone} bind:selected={startsAt} reload={reloadSlots} />
      </section>
    {/if}
  </div>

  <aside class="card h-fit space-y-4 lg:sticky lg:top-6">
    <h2 class="font-medium">Summary</h2>
    <dl class="space-y-2 text-sm">
      <div><dt class="text-slate-500">Clinic</dt><dd>{clinic?.name ?? "—"}</dd></div>
      <div><dt class="text-slate-500">Doctor</dt><dd>{doctor?.fullName ?? "—"}</dd></div>
      <div><dt class="text-slate-500">Time</dt><dd data-testid="summary-time">{startsAt && clinic ? `${formatDateTime(startsAt, clinic.timezone)} (${zoneLabel(clinic.timezone)})` : "—"}</dd></div>
    </dl>
    <div>
      <label class="label" for="reason">Reason for visit <span class="font-normal text-slate-500">(optional)</span></label>
      <textarea id="reason" class="input" rows="2" maxlength="500" bind:value={reason}></textarea>
    </div>
    <button class="btn-primary w-full" disabled={!startsAt || busy} onclick={confirm}>{busy ? "Booking…" : "Confirm booking"}</button>
  </aside>
</div>
