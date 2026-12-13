// End-to-end tests in a real browser against a throwaway test backend + database.
//   npm run test:e2e
// Builds the app, then starts the backend on port 8003 serving it (database foundix_lms_test, rebuilt every run).
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "./e2e/.results",
  use: {
    baseURL: "http://127.0.0.1:8003",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    acceptDownloads: true,
  },
  // Uses the Microsoft Edge (Chromium) already installed on Windows; set E2E_CHANNEL=chromium to use Playwright's own browser.
  projects: [{ name: "edge", use: { ...devices["Desktop Chrome"], channel: process.env.E2E_CHANNEL || "msedge", viewport: { width: 1440, height: 900 } } }],
  // Production setup, exactly as on Hostinger: the built React app is served by the Node backend (one origin).
  // The test backend uses its own database (foundix_lms_test), rebuilt on every run.
  webServer: {
    command: "npm run build && node ../backend/tests/e2e-server.js",
    env: { PORT: "8003", SERVE_FRONTEND: "true", FRONTEND_DIST: "../frontend/dist", COOKIE_SECURE: "false" },
    url: "http://127.0.0.1:8003/api/health",
    timeout: 240_000,
    reuseExistingServer: false,
  },
});
