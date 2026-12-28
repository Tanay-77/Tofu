import type { NextConfig } from "next";

const mode = process.env.TOFU_MODE || "demo";
const enabled = process.env.TOFU_LIVE_CALLS_ENABLED || "false";
const privatePilot = mode === "live" && process.env.NODE_ENV === "production" &&
  process.env.TOFU_PILOT_DEPLOYMENT === "private-sqlite" && !process.env.CI &&
  !process.env.VERCEL && !process.env.VERCEL_ENV;
const hostedPilot = mode === "live" && process.env.NODE_ENV === "production" &&
  process.env.VERCEL === "1" && process.env.VERCEL_ENV === "production" &&
  process.env.TOFU_PILOT_DEPLOYMENT === "supabase" && process.env.TOFU_TEST_PROVIDER === "bolna";
if (!["true", "false"].includes(enabled) || (!privatePilot && !hostedPilot && (mode !== "demo" || enabled !== "false"))) {
  throw new Error("Invalid pilot configuration. Disable live calls and use demo mode.");
}

const mockRoom = process.env.NODE_ENV === "development" && process.env.TOFU_MOCK_ROOM === "1";
const config: NextConfig = { devIndicators: false, turbopack: {
  root: process.cwd(),
  ...(mockRoom && {resolveAlias:{"livekit-client":"./tests/mock-room.ts"}}),
} };
export default config;
