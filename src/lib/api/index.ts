import { goto } from "$app/navigation";
import { session } from "../session.svelte";
import { createClient } from "./client";

export const api = createClient({
  getToken: () => session.token,
  onUnauthenticated: () => {
    if (session.token) {
      session.clear();
      void goto("/login?expired=1");
    }
  },
});

export { ApiError, errorMessage } from "./client";
