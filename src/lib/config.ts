/** API base URL, fixed at build time (VITE_API_URL). No trailing slash. */
export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8080").replace(/\/+$/, "");
