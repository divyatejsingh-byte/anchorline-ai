/**
 * Environment access. Everything is read lazily (inside functions) so `next build`
 * never needs secrets, and a missing variable produces a clear, actionable error.
 */

export function opt(name: string, fallback = ""): string {
  const v = process.env[name];
  return (v === undefined || v === "" ? fallback : v).trim();
}

export function req(name: string): string {
  const v = process.env[name];
  if (!v || !v.trim()) throw new Error(`Missing required environment variable ${name}. See .env.example.`);
  return v.trim();
}

export function alpacaConfig() {
  const baseUrl = (opt("ALPACA_BASE_URL") || opt("APCA_API_BASE_URL") || "https://paper-api.alpaca.markets")
    .replace(/\/+$/, "")
    .replace(/\/v2$/, "");
  if (!/paper-api\.alpaca\.markets/i.test(baseUrl)) {
    throw new Error(
      `Refusing to use ALPACA_BASE_URL=${baseUrl}. Anchorline AI is paper-trading only (https://paper-api.alpaca.markets).`,
    );
  }
  return {
    key: req("ALPACA_API_KEY"),
    secret: req("ALPACA_SECRET_KEY"),
    baseUrl,
    dataUrl: opt("ALPACA_DATA_URL", "https://data.alpaca.markets").replace(/\/+$/, ""),
    feed: opt("ALPACA_DATA_FEED", "iex"),
  };
}

export function emailConfig() {
  const user = req("EMAIL_USER");
  return {
    user,
    pass: req("EMAIL_APP_PASSWORD"),
    imapHost: opt("IMAP_HOST", "imap.gmail.com"),
    imapPort: Number(opt("IMAP_PORT", "993")),
    smtpHost: opt("SMTP_HOST", "smtp.gmail.com"),
    smtpPort: Number(opt("SMTP_PORT", "465")),
    target: opt("TARGET_REPORT_EMAIL", "squad_1@pg27.mesaschool.co").toLowerCase(),
    policySenders: policySenders(),
    resendKey: opt("RESEND_API_KEY"),
    resendFrom: opt("RESEND_FROM") || user,
  };
}

export function targetEmail(): string {
  return opt("TARGET_REPORT_EMAIL", "squad_1@pg27.mesaschool.co").toLowerCase();
}

export function policySenders(): string[] {
  const extra = opt("POLICY_EMAIL_SENDERS")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([targetEmail(), ...extra]));
}

export function initialCapital(): number {
  const n = Number(opt("PILOT_INITIAL_CAPITAL", "100000"));
  return Number.isFinite(n) && n > 0 ? n : 100000;
}

export function usdInr(): number {
  const n = Number(opt("USD_INR_RATE", "88"));
  return Number.isFinite(n) && n > 0 ? n : 88;
}
