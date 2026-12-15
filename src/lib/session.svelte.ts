import type { User } from "./api/schemas";

const KEY = "queuecare.session";

interface Stored {
  token: string;
  user: User;
}

function read(): Stored | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

/**
 * The signed-in user. The token lives in localStorage (a documented trade-off:
 * simple for an SPA talking to a separate API; an XSS bug could read it, and the
 * app renders no user-supplied HTML).
 */
class Session {
  current = $state<Stored | null>(read());

  get token() {
    return this.current?.token ?? null;
  }
  get user() {
    return this.current?.user ?? null;
  }

  set(token: string, user: User) {
    this.current = { token, user };
    localStorage.setItem(KEY, JSON.stringify(this.current));
  }

  clear() {
    this.current = null;
    if (typeof localStorage !== "undefined") localStorage.removeItem(KEY);
  }
}

export const session = new Session();

export function homeFor(user: User | null): string {
  if (!user) return "/login";
  if (user.role === "patient") return "/appointments";
  return "/desk";
}
