import type { Metadata } from "next";
import "@fontsource-variable/inter/index.css";
import "./globals.css";
import { AppLayout } from "@/components/app-layout";

export const metadata: Metadata = {
  title: "Tofu · Your calling assistant",
  description: "You ask. Tofu calls. Preview your request in a local demo.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><AppLayout>{children}</AppLayout></body>
    </html>
  );
}

