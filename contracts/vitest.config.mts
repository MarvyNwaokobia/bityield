/// <reference types="vitest" />
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "clarinet",
    // One shared simnet: run test files in a single worker.
    pool: "forks",
    maxWorkers: 1,
    isolate: false,
    environmentOptions: {
      clarinet: {
        manifestPath: "./Clarinet.toml",
        coverage: false,
        costs: false,
      },
    },
  },
});
