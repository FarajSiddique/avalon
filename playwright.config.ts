import { defineConfig } from "@playwright/test";
import { serverPort } from "./scripts/lib/worktree-port";

const port = serverPort("e2e");
const remoteURL = process.env.E2E_BASE_URL;
const baseURL = remoteURL ?? `http://localhost:${port}`;
const slow = remoteURL ? 2 : 1;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  timeout: 30_000 * slow,
  expect: { timeout: 5000 * slow },
  use: {
    baseURL,
    trace: "retain-on-failure",
    actionTimeout: 10_000 * slow,
    launchOptions: {
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
  projects: [
    {
      name: "e2e",
      testMatch: /.*\.e2e\.ts/,
      timeout: 180_000 * slow,
      expect: { timeout: 15_000 * slow },
      use: {
        reducedMotion: "reduce",
        deviceScaleFactor: 0.25,
      },
    },
    {
      name: "screenshots",
      testMatch: /.*\.shots\.ts/,
      timeout: 180_000 * slow,
      expect: { timeout: 30_000 * slow },
      use: {
        reducedMotion: "reduce",
        video: "on",
        actionTimeout: 30_000 * slow,
      },
    },
  ],
  webServer: remoteURL
    ? undefined
    : {
        command: `pnpm exec vite preview --port ${port} --strictPort`,
        env: {
          CLOUDFLARE_INCLUDE_PROCESS_ENV: "true",
          AVALON_SEED: process.env.AVALON_SEED ?? "7",
        },
        url: `${baseURL}/api/health`,
        reuseExistingServer: false,
        timeout: 60_000,
      },
});
