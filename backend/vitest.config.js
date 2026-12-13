import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./tests/globalSetup.js"],
    fileParallelism: false, // all test files share one throw-away database
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
