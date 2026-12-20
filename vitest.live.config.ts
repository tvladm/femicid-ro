import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Live verification against REAL news sites and the GDELT API
 * (npm run test:live). Not part of the normal suites: it needs outbound
 * access to those hosts and makes polite real requests as FemicidBot.
 * Uses a throwaway local database (like test:db) and the rule-based
 * analyser unless FEMICID_AI_PROVIDER/ANTHROPIC_API_KEY and a budget are set.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/helpers/empty.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/live/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 20 * 60_000,
    hookTimeout: 120_000,
  },
});
