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
  const pilot = process.env.TOFU_MODE === "live" && !!accessFor("", jar.get("__Host-tofu-pilot")?.value).operator();
  return (
    <html lang="en">
      <body><AppLayout pilot={pilot} setup={setupEnabled(process.env)}>{children}</AppLayout></body>
    </html>
  );
}

