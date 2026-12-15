import nodemailer from "nodemailer";
import { emailConfig } from "./env";
import { isSandbox, SANDBOX_FROM } from "./sandbox/mode";
import { db } from "./supabase";

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  inReplyTo?: string;
  actionTaken: string;
  parsedInstruction?: unknown;
}

/** Send an email (SMTP, or Resend when RESEND_API_KEY is set) and write it to the audit log. */
export async function sendMail(m: OutgoingMail): Promise<string> {
  if (isSandbox()) {
    // Simulated email adapter: nothing is delivered; the message is only written to the audit log.
    const messageId = `<sandbox-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@anchorline.local>`;
    const log = await db().from("email_logs").insert({
      direction: "outbound",
      message_id: messageId,
      sender: SANDBOX_FROM,
      recipient: m.to,
      subject: m.subject,
      body_text: m.text.slice(0, 20000),
      parsed_instruction: m.parsedInstruction ?? null,
      action_taken: `[sandbox – not delivered] ${m.actionTaken}`,
    });
    if (log.error) console.error("email_logs insert failed", log.error.message);
    return messageId;
  }

  const cfg = emailConfig();
  let messageId: string;

  if (cfg.resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `Anchorline AI <${cfg.resendFrom}>`,
        to: [m.to],
        subject: m.subject,
        text: m.text,
        html: m.html,
        headers: m.inReplyTo ? { "In-Reply-To": m.inReplyTo, References: m.inReplyTo } : undefined,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) throw new Error(`Resend → ${res.status}: ${body.message ?? "send failed"}`);
    messageId = body.id ?? `resend-${Date.now()}`;
  } else {
    const transport = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpPort === 465,
      auth: { user: cfg.user, pass: cfg.pass },
    });
    const info = await transport.sendMail({
      from: `"Anchorline AI" <${cfg.user}>`,
      to: m.to,
      subject: m.subject,
      text: m.text,
      html: m.html,
      inReplyTo: m.inReplyTo,
      references: m.inReplyTo,
    });
    messageId = info.messageId;
  }

  const log = await db().from("email_logs").insert({
    direction: "outbound",
    message_id: messageId,
    sender: cfg.user,
    recipient: m.to,
    subject: m.subject,
    body_text: m.text.slice(0, 20000),
    parsed_instruction: m.parsedInstruction ?? null,
    action_taken: m.actionTaken,
  });
  if (log.error) console.error("email_logs insert failed", log.error.message);
  return messageId;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
