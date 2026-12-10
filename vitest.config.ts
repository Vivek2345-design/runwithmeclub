import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { globalSetup: ["./tests/global-setup.ts"], testTimeout: 30000, hookTimeout: 120000, include: ["src/**/*.test.ts"] },
});
