<script lang="ts">
  import { api, ApiError, errorMessage } from "#lib/api/index.ts";
  import { AdminUser, Clinic, Doctor, DoctorDetail, list, page, type ScheduleBlock } from "#lib/api/schemas.ts";
  import ErrorBanner from "#lib/components/ErrorBanner.svelte";

  type Tab = "clinics" | "doctors" | "staff";
  let tab = $state<Tab>("clinics");
  let error = $state<string | null>(null);
  let notice = $state<string | null>(null);

  let clinics = $state<Clinic[]>([]);
  const loadClinics = () =>
    api.get("/clinics", list(Clinic)).then((r) => (clinics = r.data)).catch((e) => (error = errorMessage(e)));
  $effect(() => void loadClinics());

  function fail(e: unknown) {
    notice = null;
    error =
      e instanceof ApiError && e.code === "VALIDATION_ERROR" && Array.isArray(e.details)
        ? (e.details as { path: string; message: string }[]).map((d) => `${d.path ? `${d.path}: ` : ""}${d.message}`).join(". ")
        : errorMessage(e);
  }
  function ok(msg: string) {
    error = null;
    notice = msg;
  }

  // ---- clinics ----
  let nc = $state({ name: "", slug: "", timezone: "Asia/Jakarta", address: "", queuePolicy: "appointment" });
  async function createClinic(e: SubmitEvent) {
    e.preventDefault();
    try {
      await api.post("/admin/clinics", nc, Clinic);
      ok(`Clinic "${nc.name}" created.`);
      nc = { name: "", slug: "", timezone: nc.timezone, address: "", queuePolicy: "appointment" };
      await loadClinics();
    } catch (err) {
      fail(err);
    }
  }

  // ---- doctors ----
  let clinicId = $state<string | null>(null);
  let doctors = $state<Doctor[]>([]);
  let selectedDoctor = $state<string | null>(null);
  let detail = $state<DoctorDetail | null>(null);
  let blocks = $state<ScheduleBlock[]>([]);
  let nd = $state({ fullName: "", specialty: "General practice", slotMinutes: 15, queuePrefix: "A" });
  let offDate = $state("");
  let offReason = $state("");
  const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  $effect(() => {
    if (!clinicId && clinics.length) clinicId = clinics[0]!.id;
  });
  const loadDoctors = () =>
    clinicId ? api.get(`/clinics/${clinicId}/doctors`, list(Doctor)).then((r) => (doctors = r.data)).catch(fail) : Promise.resolve();
  $effect(() => {
    void clinicId;
    selectedDoctor = null;
    void loadDoctors();
  });
  const loadDetail = async () => {
    if (!selectedDoctor) return (detail = null);
    detail = await api.get(`/doctors/${selectedDoctor}`, DoctorDetail);
    blocks = detail.schedule.map((b) => ({ weekday: b.weekday, startTime: b.startTime, endTime: b.endTime }));
  };
  $effect(() => {
    void selectedDoctor;
    loadDetail().catch(fail);
  });

  async function createDoctor(e: SubmitEvent) {
    e.preventDefault();
    try {
      const d = await api.post(`/admin/clinics/${clinicId}/doctors`, nd, Doctor);
      ok(`${d.fullName} added. Set their weekly hours next.`);
      nd = { fullName: "", specialty: "General practice", slotMinutes: 15, queuePrefix: nd.queuePrefix };
      await loadDoctors();
      selectedDoctor = d.id;
    } catch (err) {
      fail(err);
    }
  }
  async function saveSchedule() {
    try {
      await api.put(`/admin/doctors/${selectedDoctor}/schedule`, { blocks });
      ok("Weekly hours saved. Existing bookings keep their times.");
      await loadDetail();
    } catch (err) {
      fail(err);
    }
  }
  async function toggleDoctor(d: Doctor) {
    try {
      await api.patch(`/admin/doctors/${d.id}`, { active: !d.active });
      await loadDoctors();
    } catch (err) {
      fail(err);
    }
  }
  async function addTimeOff() {
    try {
      await api.post(`/admin/doctors/${selectedDoctor}/time-off`, { localDate: offDate, reason: offReason });
      ok(`Day off added for ${offDate}.`);
      offDate = offReason = "";
      await loadDetail();
    } catch (err) {
      fail(err);
    }
  }
  async function removeTimeOff(id: string) {
    try {
      await api.del(`/admin/time-off/${id}`);
      await loadDetail();
    } catch (err) {
      fail(err);
    }
  }

  // ---- staff ----
  let staff = $state<AdminUser[]>([]);
  let ns = $state({ fullName: "", email: "", password: "", clinicIds: [] as string[] });
  const loadStaff = () => api.get("/admin/users?role=staff&limit=100", page(AdminUser)).then((r) => (staff = r.data)).catch(fail);
  $effect(() => {
    if (tab === "staff") void loadStaff();
  });
  async function createStaff(e: SubmitEvent) {
    e.preventDefault();
    try {
      await api.post("/admin/users", { ...ns, role: "staff" });
      ok(`Staff account for ${ns.fullName} created. Share the password with them securely.`);
      ns = { fullName: "", email: "", password: "", clinicIds: [] };
      await loadStaff();
    } catch (err) {
      fail(err);
    }
  }
  async function toggleUser(u: AdminUser) {
    try {
      await api.patch(`/admin/users/${u.id}`, { active: !u.active });
      await loadStaff();
    } catch (err) {
      fail(err);
    }
  }
  const clinicName = (id: string) => clinics.find((c) => c.id === id)?.name ?? id;
</script>

<h1 class="mb-6 text-2xl font-semibold">Administration</h1>
<div class="mb-4 flex gap-2" role="tablist">
  {#each [["clinics", "Clinics"], ["doctors", "Doctors & hours"], ["staff", "Staff"]] as [v, l] (v)}
    <button role="tab" aria-selected={tab === v} class={tab === v ? "btn-primary" : "btn-secondary"} onclick={() => (tab = v as Tab)}>{l}</button>
  {/each}
</div>
<div class="mb-4 space-y-2">
  {#if notice}<div class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice}</div>{/if}
  <ErrorBanner message={error} />
</div>

{#if tab === "clinics"}
  <div class="grid gap-6 lg:grid-cols-[1fr_360px]">
    <section class="card overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-left text-slate-500"><tr><th class="py-1">Clinic</th><th>Timezone</th><th>Queue order</th><th>Check-in window</th></tr></thead>
        <tbody>
          {#each clinics as c (c.id)}
            <tr class="border-t border-slate-100"><td class="py-2 font-medium">{c.name}<p class="text-xs font-normal text-slate-500">{c.address}</p></td><td>{c.timezone}</td><td>{c.queuePolicy === "arrival" ? "Arrival" : "Appointment time"}</td><td>−{c.checkinOpensMinutes} / +{c.checkinClosesMinutes} min</td></tr>
          {/each}
        </tbody>
      </table>
    </section>
    <form class="card space-y-3" onsubmit={createClinic}>
      <h2 class="font-medium">New clinic</h2>
      <div><label class="label" for="cn">Name</label><input id="cn" class="input" required bind:value={nc.name} /></div>
      <div><label class="label" for="cs">Short name (URL)</label><input id="cs" class="input" required pattern="[a-z0-9][a-z0-9-]{'{'}1,48{'}'}" bind:value={nc.slug} /></div>
      <div><label class="label" for="ctz">Timezone (IANA)</label><input id="ctz" class="input" required bind:value={nc.timezone} /></div>
      <div><label class="label" for="ca">Address</label><input id="ca" class="input" bind:value={nc.address} /></div>
      <div>
        <label class="label" for="cp">Serve patients by</label>
        <select id="cp" class="input" bind:value={nc.queuePolicy}><option value="appointment">Appointment time</option><option value="arrival">Arrival order</option></select>
      </div>
      <button class="btn-primary w-full">Create clinic</button>
    </form>
  </div>
{:else if tab === "doctors"}
  <div class="mb-4 max-w-xs"><label class="label" for="dc">Clinic</label><select id="dc" class="input" bind:value={clinicId}>{#each clinics as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select></div>
  <div class="grid gap-6 lg:grid-cols-[320px_1fr]">
    <div class="space-y-6">
      <section class="card">
        <h2 class="mb-3 font-medium">Doctors</h2>
        <ul class="divide-y divide-slate-100">
          {#each doctors as d (d.id)}
            <li class="flex items-center justify-between py-2">
              <button class="text-left text-sm {selectedDoctor === d.id ? 'font-semibold text-brand-800' : ''} {d.active ? '' : 'text-slate-400 line-through'}" onclick={() => (selectedDoctor = d.id)}>{d.fullName}<span class="block text-xs font-normal text-slate-500">{d.specialty} · {d.slotMinutes} min · {d.queuePrefix}</span></button>
              <button class="btn-secondary px-2 py-1 text-xs" onclick={() => toggleDoctor(d)}>{d.active ? "Deactivate" : "Activate"}</button>
            </li>
          {/each}
        </ul>
      </section>
      <form class="card space-y-3" onsubmit={createDoctor}>
        <h2 class="font-medium">Add doctor</h2>
        <div><label class="label" for="dn">Name</label><input id="dn" class="input" required bind:value={nd.fullName} /></div>
        <div><label class="label" for="ds">Specialty</label><input id="ds" class="input" required bind:value={nd.specialty} /></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="label" for="dm">Visit length</label><select id="dm" class="input" bind:value={nd.slotMinutes}>{#each [10, 15, 20, 30, 45, 60] as m (m)}<option value={m}>{m} min</option>{/each}</select></div>
          <div><label class="label" for="dp">Ticket prefix</label><input id="dp" class="input" required maxlength="2" pattern="[A-Z]{'{'}1,2{'}'}" bind:value={nd.queuePrefix} /></div>
        </div>
        <button class="btn-primary w-full" disabled={!clinicId}>Add doctor</button>
      </form>
    </div>

    {#if detail}
      <div class="space-y-6">
        <section class="card space-y-3">
          <h2 class="font-medium">Weekly hours — {detail.fullName} <span class="text-sm font-normal text-slate-500">({detail.clinic.timezone} local time)</span></h2>
          {#each blocks as b, i (i)}
            <div class="flex items-center gap-2" data-testid="schedule-row">
              <select class="input w-24" bind:value={b.weekday}>{#each WEEKDAYS as w, wi (w)}<option value={wi + 1}>{w}</option>{/each}</select>
              <input class="input w-28" type="time" bind:value={b.startTime} aria-label="Start" />
              <span>–</span>
              <input class="input w-28" type="time" bind:value={b.endTime} aria-label="End" />
              <button class="btn-secondary px-2 py-1 text-xs" onclick={() => (blocks = blocks.filter((_, j) => j !== i))}>Remove</button>
            </div>
          {/each}
          <div class="flex gap-2">
            <button class="btn-secondary" onclick={() => (blocks = [...blocks, { weekday: 1, startTime: "08:00", endTime: "12:00" }])}>Add hours</button>
            <button class="btn-primary" onclick={saveSchedule}>Save weekly hours</button>
          </div>
        </section>
        <section class="card space-y-3">
          <h2 class="font-medium">Days off</h2>
          <ul class="text-sm">
            {#each detail.timeOff as t (t.id)}
              <li class="flex items-center justify-between py-1">{t.localDate} {t.reason ? `· ${t.reason}` : ""}<button class="btn-secondary px-2 py-1 text-xs" onclick={() => removeTimeOff(t.id)}>Remove</button></li>
            {:else}<li class="text-slate-500">None planned.</li>{/each}
          </ul>
          <div class="flex flex-wrap items-end gap-2">
            <div><label class="label" for="od">Date</label><input id="od" class="input" type="date" bind:value={offDate} /></div>
            <div class="flex-1"><label class="label" for="or">Reason</label><input id="or" class="input" bind:value={offReason} /></div>
            <button class="btn-secondary" disabled={!offDate} onclick={addTimeOff}>Add day off</button>
          </div>
          <p class="text-xs text-slate-500">A day off is refused while the doctor still has bookings that day — move or cancel them first.</p>
        </section>
      </div>
    {:else}
      <p class="card text-sm text-slate-500">Select a doctor to edit their hours.</p>
    {/if}
  </div>
{:else}
  <div class="grid gap-6 lg:grid-cols-[1fr_360px]">
    <section class="card overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-left text-slate-500"><tr><th class="py-1">Name</th><th>E-mail</th><th>Clinics</th><th></th></tr></thead>
        <tbody>
          {#each staff as u (u.id)}
            <tr class="border-t border-slate-100 {u.active ? '' : 'text-slate-400'}"><td class="py-2">{u.fullName}</td><td>{u.email}</td><td>{u.clinicIds.map(clinicName).join(", ")}</td><td class="text-right"><button class="btn-secondary px-2 py-1 text-xs" onclick={() => toggleUser(u)}>{u.active ? "Deactivate" : "Activate"}</button></td></tr>
          {/each}
        </tbody>
      </table>
    </section>
    <form class="card space-y-3" onsubmit={createStaff}>
      <h2 class="font-medium">New front-desk account</h2>
      <div><label class="label" for="sn">Name</label><input id="sn" class="input" required bind:value={ns.fullName} /></div>
      <div><label class="label" for="se">E-mail</label><input id="se" class="input" type="email" required bind:value={ns.email} /></div>
      <div><label class="label" for="sp">Initial password</label><input id="sp" class="input" type="password" minlength="10" autocomplete="new-password" required bind:value={ns.password} /></div>
      <fieldset>
        <legend class="label">Clinics</legend>
        {#each clinics as c (c.id)}
          <label class="flex items-center gap-2 text-sm"><input type="checkbox" value={c.id} bind:group={ns.clinicIds} /> {c.name}</label>
        {/each}
      </fieldset>
      <button class="btn-primary w-full" disabled={ns.clinicIds.length === 0}>Create account</button>
    </form>
  </div>
{/if}
