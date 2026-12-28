import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

/** The tests get a home folder of their own, so they never read or write the user's. */
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    env: { HOME: mkdtempSync(path.join(os.tmpdir(), "portmind-home-")) },
  },
});
