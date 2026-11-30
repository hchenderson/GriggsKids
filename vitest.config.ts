import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["packages/**/*.test.ts", "src/**/*.test.ts"],
    coverage: {
      reporter: ["text", "html"],
      include: ["packages/domain/src/**/*.ts", "src/lib/**/*.ts"]
    }
  }
});
