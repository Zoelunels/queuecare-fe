<script lang="ts">
  import { api, errorMessage } from "#lib/api/index.ts";
  import { NotificationList, type Notification } from "#lib/api/schemas.ts";
  import ErrorBanner from "#lib/components/ErrorBanner.svelte";

  let items = $state<Notification[] | null>(null);
  let unread = $state(0);
  let error = $state<string | null>(null);

  async function load() {
    try {
      const r = await api.get("/me/notifications", NotificationList);
      items = r.data;
      unread = r.unread;
    } catch (e) {
      error = errorMessage(e);
    }
  }
  $effect(() => void load());

  async function markAll() {
    await api.post("/me/notifications/read", {});
    await load();
  }
</script>

<div class="mb-6 flex items-center justify-between">
  <h1 class="text-2xl font-semibold">Notifications {#if unread}<span class="ml-2 rounded-full bg-brand-700 px-2 py-0.5 text-sm text-white">{unread}</span>{/if}</h1>
  {#if unread}<button class="btn-secondary" onclick={markAll}>Mark all as read</button>{/if}
</div>
<p class="mb-4 text-sm text-slate-500">Notifications appear here in the app. QueueCare does not send e-mail or SMS.</p>
<ErrorBanner message={error} />
{#if items === null}
  <p class="text-sm text-slate-500">Loading…</p>
{:else if items.length === 0}
  <p class="card text-sm text-slate-600">Nothing yet.</p>
{:else}
  <ul class="space-y-2" data-testid="notifications">
    {#each items as n (n.id)}
      <li class="card {n.readAt ? '' : 'border-brand-600'}">
        <div class="flex items-start justify-between gap-4">
          <div>
            <p class="font-medium">{n.title}</p>
            <p class="text-sm text-slate-600">{n.body}</p>
          </div>
          <span class="shrink-0 text-xs text-slate-400">{new Date(n.createdAt).toLocaleString()}</span>
        </div>
        {#if n.appointmentId}<a class="mt-2 inline-block text-sm text-brand-700 hover:underline" href={`/appointments/${n.appointmentId}`}>View appointment</a>{/if}
      </li>
    {/each}
  </ul>
{/if}
