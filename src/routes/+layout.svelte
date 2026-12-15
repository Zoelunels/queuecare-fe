<script lang="ts">
  import "../app.css";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { session } from "#lib/session.svelte.ts";

  let { children } = $props();

  const PUBLIC = ["/login", "/register"];
  const ROLE_AREAS: Record<string, string[]> = {
    patient: ["/appointments", "/book", "/notifications"],
    staff: ["/desk", "/dashboard"],
    admin: ["/desk", "/dashboard", "/admin"],
  };

  const path = $derived(page.url.pathname);
  const user = $derived(session.user);

  $effect(() => {
    if (!user && !PUBLIC.includes(path)) void goto("/login");
    else if (user && path !== "/" && !PUBLIC.includes(path) && !ROLE_AREAS[user.role]!.some((a) => path.startsWith(a))) void goto("/");
  });

  const links = $derived(
    !user
      ? []
      : user.role === "patient"
        ? [
            { href: "/appointments", label: "My appointments" },
            { href: "/book", label: "Book" },
            { href: "/notifications", label: "Notifications" },
          ]
        : [
            { href: "/desk", label: "Front desk" },
            { href: "/dashboard", label: "Dashboard" },
            ...(user.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
          ],
  );

  function logout() {
    session.clear();
    void goto("/login");
  }
</script>

<div class="min-h-screen">
  <header class="border-b border-slate-200 bg-white">
    <div class="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
      <a href="/" class="flex items-center gap-2 font-semibold text-brand-800">
        <img src="/favicon.svg" alt="" class="h-7 w-7" /> QueueCare
      </a>
      <nav class="flex flex-1 gap-1 text-sm" aria-label="Main">
        {#each links as l (l.href)}
          <a
            href={l.href}
            class="rounded-md px-3 py-1.5 {path.startsWith(l.href) ? 'bg-brand-50 font-medium text-brand-800' : 'text-slate-600 hover:bg-slate-100'}"
            aria-current={path.startsWith(l.href) ? "page" : undefined}>{l.label}</a
          >
        {/each}
      </nav>
      {#if user}
        <div class="flex items-center gap-3 text-sm">
          <span class="text-slate-600"><span class="font-medium text-slate-800">{user.fullName}</span> · {user.role}</span>
          <button class="btn-secondary" onclick={logout}>Sign out</button>
        </div>
      {/if}
    </div>
  </header>
  <main class="mx-auto max-w-6xl px-4 py-8">
    {@render children()}
  </main>
</div>
