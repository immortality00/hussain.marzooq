import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./e2e/fixtures";

// localhost, not 127.0.0.1: passkeys refuse an IP address as the site name.
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${E2E.port}`;

// The suite only ever talks to the seeded end-to-end database. MONGODB_URI is
// inherited (a local cluster or the CI service container); the database name is
// forced here so a stray .env.local can never point the run at real content.
const serverEnv = {
  MONGODB_DB_NAME: E2E.dbName,
  ADMIN_PASSWORD_HASH: E2E.adminPasswordHash,
  ADMIN_COOKIE_SECRET: E2E.adminCookieSecret,
  PRIVATE_GALLERY_COOKIE_SECRET: E2E.galleryCookieSecret,
  PERSON_GATE_COOKIE_SECRET: E2E.galleryCookieSecret,
  RESEND_API_KEY: "e2e_resend_key",
  // Dummy values that make the blog's subscribe form render; the spec answers /api/subscribe in the browser, so
  // nothing reaches Resend, and a real key in .env.local can never be used by a run. Alerts stay off.
  RESEND_DOMAIN: "hussain.art",
  RESEND_AUDIENCE_KEY: "e2e_audience_key",
  NOTIFICATION_EMAIL: "",
  NEXT_PUBLIC_SITE_URL: baseURL,
  // The test setup mints on Shadownet; hussain.art itself only mints once the contracts are on mainnet.
  NEXT_PUBLIC_TEZOS_NETWORK: "shadownet",
  NFT_TEST_MINTING: "1",
  CLOUDINARY_CLOUD_NAME: E2E.cloudName,
  NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: E2E.cloudName,
  CLOUDINARY_API_KEY: "",
  CLOUDINARY_API_SECRET: "",
};

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // The html report (with the retry's trace) is what CI uploads when a test fails.
  reporter: process.env.CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"]],
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "on-first-retry",
    ...devices["Desktop Chrome"],
    // Falls back to the machine's installed Chrome when Playwright's own
    // browser download is unavailable; PLAYWRIGHT_CHANNEL is unset in CI, where
    // the job's Playwright container image provides the bundled build.
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    command: `npm run build && npx next start -p ${E2E.port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    stdout: "pipe",
    stderr: "pipe",
    env: serverEnv,
  },
});
