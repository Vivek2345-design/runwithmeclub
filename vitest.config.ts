import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    globalSetup: ["./tests/global-setup.ts"], testTimeout: 30000, hookTimeout: 120000, include: ["src/**/*.test.ts"],
    // A made-up secret, so the tests run the same on a machine with no .env file (such as the CI server).
    env: { SESSION_SECRET: "test-only-secret-0123456789abcdef0123456789" },
  },
});
