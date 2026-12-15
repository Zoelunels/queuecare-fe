<script lang="ts">
  import { goto } from "$app/navigation";
  import { api, ApiError, errorMessage } from "#lib/api/index.ts";
  import { AuthResponse } from "#lib/api/schemas.ts";
  import ErrorBanner from "#lib/components/ErrorBanner.svelte";
  import { session } from "#lib/session.svelte.ts";

  let fullName = $state("");
  let email = $state("");
  let phone = $state("");
  let password = $state("");
  let error = $state<string | null>(null);
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = null;
    try {
      const res = await api.post("/auth/register", { fullName, email, password, ...(phone ? { phone } : {}) }, AuthResponse);
      session.set(res.token, res.user);
      await goto("/book");
    } catch (err) {
      if (err instanceof ApiError && err.code === "VALIDATION_ERROR" && Array.isArray(err.details))
        error = (err.details as { message: string }[]).map((d) => d.message).join(". ");
      else if (err instanceof ApiError && err.status === 409) error = "An account with this e-mail already exists.";
      else error = errorMessage(err);
    } finally {
      busy = false;
    }
  }
</script>

<div class="mx-auto max-w-sm">
  <h1 class="mb-1 text-2xl font-semibold">Create a patient account</h1>
  <p class="mb-6 text-sm text-slate-600">Book appointments and follow your place in the queue.</p>
  <form class="card space-y-4" onsubmit={submit}>
    <ErrorBanner message={error} />
    <div><label class="label" for="name">Full name</label><input id="name" class="input" required bind:value={fullName} /></div>
    <div><label class="label" for="email">E-mail</label><input id="email" class="input" type="email" autocomplete="email" required bind:value={email} /></div>
    <div><label class="label" for="phone">Phone <span class="font-normal text-slate-500">(optional)</span></label><input id="phone" class="input" type="tel" bind:value={phone} /></div>
    <div>
      <label class="label" for="password">Password</label>
      <input id="password" class="input" type="password" autocomplete="new-password" minlength="10" required bind:value={password} />
      <p class="mt-1 text-xs text-slate-500">At least 10 characters, with letters and digits.</p>
    </div>
    <button class="btn-primary w-full" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
  </form>
  <p class="mt-4 text-center text-sm text-slate-600">Already registered? <a class="font-medium text-brand-700 hover:underline" href="/login">Sign in</a></p>
</div>
