import { hosted, hostedPilot } from "@/server/supabase-pilot";
import { cookies } from "next/headers";
import { setupEnabled } from "@/server/test-setup";
import { accessFor } from "@/server/reviews";
import type { Metadata } from "next";
import "@fontsource-variable/inter/index.css";
import "./globals.css";
import { AppLayout } from "@/components/app-layout";

export const metadata: Metadata = {
  title: "Tofu · Your calling assistant",
  description: "You ask. Tofu calls. Preview your request in a local demo.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const cookie = jar.get("__Host-tofu-pilot")?.value;
  const cloud = hosted(process.env);
  let pilot = false;
  if (cloud && cookie) {
    try { pilot = await hostedPilot(process.env).signedIn(cookie); } catch { /* Unavailable setup stays locked. */ }
  } else if (!cloud && process.env.TOFU_MODE === "live") pilot = !!accessFor("", cookie).operator();
  return (
    <html lang="en">
      <body><AppLayout pilot={pilot} setup={cloud || setupEnabled(process.env)}>{children}</AppLayout></body>
    </html>
  );
}

