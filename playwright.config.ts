import { defineConfig } from "@playwright/test";

const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  use: { baseURL: external ?? "http://localhost:5198", launchOptions: { args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } },
  // Needs a Convex dev deployment in .env.local (npx convex dev).
  webServer: external ? undefined : { command: "npx vite --port 5198 --strictPort", url: "http://localhost:5198", reuseExistingServer: true },
});
