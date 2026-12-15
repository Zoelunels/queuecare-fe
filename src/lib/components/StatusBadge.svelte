<script lang="ts">
  import { APPOINTMENT_LABEL, QUEUE_LABEL, STATUS_TONE } from "#lib/labels.ts";
  let { status, kind = "appointment" }: { status: string; kind?: "appointment" | "queue" } = $props();
  const label = $derived(
    (kind === "queue" ? (QUEUE_LABEL as Record<string, string>)[status] : (APPOINTMENT_LABEL as Record<string, string>)[status]) ?? status,
  );
</script>

<span class="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset {STATUS_TONE[status] ?? 'bg-slate-100 text-slate-700 ring-slate-200'}" data-status={status}>{label}</span>
