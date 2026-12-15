import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Anchorline AI — Pilot Dashboard",
  description: "Autonomous news-driven US equities paper-trading pilot for Anchorline Capital",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0c0f14",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-ivory font-sans text-slate-900 antialiased">{children}</body>
    </html>
  );
}
