import { Journey } from "@/components/journey";

import { connection } from "next/server";

export default async function Home() {
  await connection();
  return <Journey external={process.env.TOFU_PLANNER === "sarvam"} />;
}
