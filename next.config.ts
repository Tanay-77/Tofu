import type { NextConfig } from "next";

const mode = process.env.TOFU_MODE || "demo";
const enabled = process.env.TOFU_LIVE_CALLS_ENABLED || "false";
const privatePilot = mode === "live" && process.env.NODE_ENV === "production" &&
  process.env.TOFU_PILOT_DEPLOYMENT === "private-sqlite" && !process.env.CI &&
  !process.env.VERCEL && !process.env.VERCEL_ENV;
if (!["true", "false"].includes(enabled) || (!privatePilot && (mode !== "demo" || enabled !== "false"))) {
  throw new Error("Invalid pilot configuration. Disable live calls and use demo mode.");
}

const config: NextConfig = { devIndicators: false, turbopack: { root: process.cwd() } };
export default config;
