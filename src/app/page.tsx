import { configured } from "@/server/livekit";
import { Journey } from "@/components/journey";

import { cookies } from "next/headers";
import { connection } from "next/server";

export default async function Home() {
  await connection();
  const browserDemo = process.env.VERCEL === "1" &&
    (process.env.TOFU_MODE !== "live" || !(await cookies()).has("__Host-tofu-pilot"));
  const mockRoom = process.env.NODE_ENV === "development" && process.env.TOFU_MOCK_ROOM === "1";
  return <Journey realtime={mockRoom || configured(process.env)} browserDemo={browserDemo} external={process.env.TOFU_PLANNER?.trim() === "sarvam"} />;
}
