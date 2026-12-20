import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3200);

/**
 * Admin end-to-end tests: a production build in `database-demo` mode against
 * the LOCAL Supabase stack (npm run db:start). `npm run test:e2e:admin`
 * prepares accounts (scripts/e2e-admin-setup.ts), builds and runs these.
 * Values come from .env.local (see .env.local.example).
 */
export default defineConfig({
  testDir: "tests/e2e-admin",
  // Its own output folder: Playwright empties it, and test-results/ holds the
  // accounts written by the setup script.
  outputDir: "test-results/playwright-admin",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    viewport: { width: 1440, height: 1000 },
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "admin", testIgnore: /auth\.setup\.ts/, dependencies: ["setup"] },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
