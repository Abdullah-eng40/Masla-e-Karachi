import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests only (tests/unit).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    restoreMocks: true,
    // Fake secrets, only for tests. Real keys are never needed by the unit tests.
    env: {
      TRACKING_CODE_SECRET: "unit-test-secret-0123456789abcdef",
    },
  },
});
