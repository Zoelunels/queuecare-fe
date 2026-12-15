<script lang="ts">
  let { message }: { message: string | null } = $props();
</script>

{#if message}
  <div role="alert" class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{message}</div>
{/if}
