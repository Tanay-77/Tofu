import type { NextConfig } from "next";

// Fail before starting a server or building a static demo with live settings.
if ((process.env.TOFU_MODE || "demo") !== "demo" ||
    (process.env.TOFU_LIVE_CALLS_ENABLED || "false") !== "false") {
  throw new Error("Stage 03 supports demo mode only. Disable live calls.");
}

const config: NextConfig = { devIndicators: false, turbopack: { root: process.cwd() } };
export default config;
