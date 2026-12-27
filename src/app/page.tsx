import { Journey } from "@/components/journey";

import { cookies } from "next/headers";
import { connection } from "next/server";

export default async function Home() {
  await connection();
  const browserDemo = process.env.VERCEL === "1" &&
    (process.env.TOFU_MODE !== "live" || !(await cookies()).has("__Host-tofu-pilot"));
  return <Journey browserDemo={browserDemo} external={process.env.TOFU_PLANNER === "sarvam"} />;
}
