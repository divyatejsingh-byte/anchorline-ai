import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Anchorline AI — Pilot Dashboard",
  description: "Autonomous news-driven US equities paper-trading pilot for Anchorline Capital",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 font-sans text-slate-900 antialiased">{children}</body>
    </html>
  );
}
