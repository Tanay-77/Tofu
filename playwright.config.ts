import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3197";

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  use: {
    baseURL,
    channel: process.env.TOFU_BROWSER || (process.platform === "win32" ? "msedge" : undefined),
    contextOptions: { reducedMotion: "reduce" },
    serviceWorkers: "block",
  },
  projects: [
    { name: "domain", testMatch: ["**/task.spec.ts", "**/planning.spec.ts", "**/review.spec.ts"] },
    { name: "desktop", testMatch: ["**/home.spec.ts", "**/voice.spec.ts"], use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", testMatch: ["**/home.spec.ts", "**/voice.spec.ts"], use: { viewport: { width: 360, height: 800 }, hasTouch: true } },
  ],
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3197",
    url: baseURL,
    env: { TOFU_MOCK_ROOM:"1", NEXT_TELEMETRY_DISABLED: "1", TOFU_MODE: "demo", TOFU_LIVE_CALLS_ENABLED: "false", TOFU_TEST_PROVIDER: "", BOLNA_LIVE_CALLS: "false", BOLNA_API_KEY: "", TOFU_TEST_PHONE: "", SARVAM_VOICE_API_KEY: "", TOFU_PLANNER: "fixture", TOFU_SPEECH: "mock", SARVAM_API_KEY: "" },
  },
});
