import os from "node:os";
import path from "node:path";
import { opt } from "../env";

/**
 * Sandbox / Dry-Run mode.
 *
 * The app runs entirely on local, simulated adapters whenever ANY credential the live system needs is
 * missing (all-or-nothing on purpose: a half-real setup could place real paper orders that never get
 * recorded). Nothing leaves the machine in sandbox mode: no Alpaca, Gemini, Supabase or SMTP/IMAP calls.
 */
const REQUIRED = [
  "ALPACA_API_KEY",
  "ALPACA_SECRET_KEY",
  "GEMINI_API_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "EMAIL_USER",
  "EMAIL_APP_PASSWORD",
] as const;

export function sandboxMissing(): string[] {
  return REQUIRED.filter((k) => !opt(k));
}

export function isSandbox(): boolean {
  return opt("FORCE_SANDBOX").toLowerCase() === "true" || sandboxMissing().length > 0;
}

export interface SandboxInfo {
  active: boolean;
  missing: string[];
  forced: boolean;
}

export function sandboxInfo(): SandboxInfo {
  const forced = opt("FORCE_SANDBOX").toLowerCase() === "true";
  const missing = sandboxMissing();
  return { active: forced || missing.length > 0, missing, forced };
}

/** data/local-state.json (serverless hosts have a read-only project dir, so fall back to the temp dir). */
export function localStatePath(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) return path.join(os.tmpdir(), "local-state.json");
  return path.join(process.cwd(), "data", "local-state.json");
}

export const SANDBOX_FROM = "sandbox@anchorline.local";
