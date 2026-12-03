import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    include: ["tests/integration/**/*.test.ts"],
    hookTimeout: 30_000,
    // A workflow may cold-start several separate Functions emulator workers.
    testTimeout: 60_000
  }
});
