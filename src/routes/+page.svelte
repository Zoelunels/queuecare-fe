<script lang="ts">
  import { goto } from "$app/navigation";
  import { homeFor, session } from "#lib/session.svelte.ts";
  $effect(() => void goto(homeFor(session.user), { replaceState: true }));
</script>

<p class="text-sm text-slate-500">Loading…</p>
