<script lang="ts">
  import type { FeedMode } from "#lib/live/feed.svelte.ts";
  let { mode, updatedAt }: { mode: FeedMode; updatedAt: Date | null } = $props();
  const text = $derived(
    {
      live: "Live — updates the moment the queue changes",
      polling: "Live connection unavailable — refreshing every 10 s",
      connecting: "Connecting…",
      offline: "Offline — showing the last known state",
    }[mode],
  );
  const dot = $derived({ live: "bg-emerald-500", polling: "bg-amber-500", connecting: "bg-slate-400", offline: "bg-red-500" }[mode]);
</script>

<p class="flex items-center gap-2 text-xs text-slate-600" data-testid="live-indicator" data-mode={mode} aria-live="polite">
  <span class="relative flex h-2.5 w-2.5">
    {#if mode === "live"}<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60"></span>{/if}
    <span class="relative inline-flex h-2.5 w-2.5 rounded-full {dot}"></span>
  </span>
  <span>{text}</span>
  {#if updatedAt}<span class="text-slate-400">· updated {updatedAt.toLocaleTimeString()}</span>{/if}
</p>
