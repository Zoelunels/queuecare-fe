<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { api, errorMessage } from "#lib/api/index.ts";
  import { AuthResponse } from "#lib/api/schemas.ts";
  import ErrorBanner from "#lib/components/ErrorBanner.svelte";
  import { homeFor, session } from "#lib/session.svelte.ts";

  let email = $state("");
  let password = $state("");
  let error = $state<string | null>(null);
  let busy = $state(false);
  const expired = $derived(page.url.searchParams.get("expired") === "1");

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = null;
    try {
      const res = await api.post("/auth/login", { email, password }, AuthResponse);
      session.set(res.token, res.user);
      await goto(homeFor(res.user));
    } catch (err) {
      error = errorMessage(err);
    } finally {
      busy = false;
    }
  }
</script>

<div class="mx-auto max-w-sm">
  <h1 class="mb-1 text-2xl font-semibold">Sign in</h1>
  <p class="mb-6 text-sm text-slate-600">Patients, front-desk staff and clinic admins all sign in here.</p>
  {#if expired}<p class="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">Your session ended. Please sign in again.</p>{/if}
  <form class="card space-y-4" onsubmit={submit}>
    <ErrorBanner message={error} />
    <div>
      <label class="label" for="email">E-mail</label>
      <input id="email" class="input" type="email" autocomplete="username" required bind:value={email} />
    </div>
    <div>
      <label class="label" for="password">Password</label>
      <input id="password" class="input" type="password" autocomplete="current-password" required bind:value={password} />
    </div>
    <button class="btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
  </form>
  <p class="mt-4 text-center text-sm text-slate-600">New patient? <a class="font-medium text-brand-700 hover:underline" href="/register">Create an account</a></p>
</div>
