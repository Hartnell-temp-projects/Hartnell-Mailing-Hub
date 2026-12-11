import { defineConfig, devices } from "@playwright/test";

const testPort = process.env.PW_PORT ?? "3000";
const testBaseUrl = `http://127.0.0.1:${testPort}`;
const useProductionServer = process.env.PW_PRODUCTION === "1";

export default defineConfig({
  testDir: "./tests/browser",
  timeout: 30_000,
  fullyParallel: true,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: testBaseUrl,
    trace: "retain-on-failure",
  },
  webServer: {
    command: useProductionServer
      ? `npx next start --hostname 127.0.0.1 --port ${testPort}`
      : `npm run dev -- --hostname 127.0.0.1 --port ${testPort}`,
    url: testBaseUrl,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
    },
  ],
});
