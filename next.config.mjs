import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer"],
  webpack: (config) => {
    // Explicit alias so "@/..." resolves identically in every toolchain.
    config.resolve.alias = { ...(config.resolve.alias ?? {}), "@": path.join(root, "src") };
    return config;
  },
};

export default nextConfig;
