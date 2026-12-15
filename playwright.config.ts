/// <reference types="node" />
import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests drive the real frontend against a real, seeded queuecare-be API (no mocks).
 * Start the backend first (docker compose up + seed in queuecare-be), then: bun run e2e
 *
 * E2E_API_URL        API base URL (default http://localhost:8080)
 * E2E_SEED_PASSWORD  the SEED_PASSWORD the backend was seeded with (for the demo admin/staff)
 * E2E_SCREENSHOTS    folder to write documentation screenshots to (optional)
 * PW_CHANNEL         optional installed browser channel, e.g. "msedge" or "chrome"
 * E2E_PORT           port for the frontend dev server (default 5173; must be in the API's CORS_ORIGINS)
 */
const API_URL = process.env.E2E_API_URL ?? "http://localhost:8080";
const PORT = Number(process.env.E2E_PORT ?? 5173);
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1400, height: 900 },
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1400, height: 900 }, channel: process.env.PW_CHANNEL || undefined },
    },
  ],
  webServer: {
    command: `bun run dev --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    env: { VITE_API_URL: API_URL },
    timeout: 90_000,
  },
});
