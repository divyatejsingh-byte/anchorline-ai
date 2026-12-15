import { opt, req } from "./env";
import { llmCostUsd, LlmUsage } from "./costs";

const API = "https://generativelanguage.googleapis.com/v1beta";

export const MODELS = {
  // gemini-2.5-* now returns 404 for new API accounts, so the defaults are the current-generation models.
  trade: () => opt("GEMINI_TRADE_MODEL", "gemini-3.1-pro-preview"),
  fast: () => opt("GEMINI_FAST_MODEL", "gemini-3.8-flash"),
};

export interface GeminiSchema {
  type: "OBJECT" | "ARRAY" | "STRING" | "NUMBER" | "INTEGER" | "BOOLEAN";
  description?: string;
  nullable?: boolean;
  enum?: string[];
  properties?: Record<string, GeminiSchema>;
  items?: GeminiSchema;
  required?: string[];
  propertyOrdering?: string[];
}

interface CallOptions {
  model: string;
  system: string;
  prompt: string;
  schema: GeminiSchema;
  temperature?: number;
  /** 0 disables thinking on Flash; Pro requires >= 128. */
  thinkingBudget?: number;
  timeoutMs?: number;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  promptFeedback?: { blockReason?: string };
}

export class GeminiHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function once<T>(o: CallOptions): Promise<{ data: T; usage: LlmUsage }> {
  const body = {
    systemInstruction: { parts: [{ text: o.system }] },
    contents: [{ role: "user", parts: [{ text: o.prompt }] }],
    generationConfig: {
      temperature: o.temperature ?? 0.2,
      responseMimeType: "application/json",
      responseSchema: o.schema,
      maxOutputTokens: 8192,
      thinkingConfig: { thinkingBudget: o.thinkingBudget ?? 0 },
    },
  };
  const res = await fetch(`${API}/models/${o.model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": req("GEMINI_API_KEY") },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(o.timeoutMs ?? 50_000),
  });
  const text = await res.text();
  if (!res.ok) throw new GeminiHttpError(res.status, `Gemini ${o.model} → ${res.status}: ${text.slice(0, 400)}`);
  const json = JSON.parse(text) as GeminiResponse;
  if (json.promptFeedback?.blockReason) throw new Error(`Gemini blocked the prompt: ${json.promptFeedback.blockReason}`);
  const cand = json.candidates?.[0];
  const raw = (cand?.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!raw) throw new Error(`Gemini ${o.model} returned no content (finishReason=${cand?.finishReason ?? "unknown"})`);
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let data: T;
  try {
    data = JSON.parse(cleaned) as T;
  } catch {
    throw new Error(`Gemini ${o.model} returned invalid JSON (finishReason=${cand?.finishReason}): ${cleaned.slice(0, 200)}`);
  }
  const u = json.usageMetadata ?? {};
  const tokensIn = u.promptTokenCount ?? 0;
  const tokensOut = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
  return { data, usage: { model: o.model, tokensIn, tokensOut, costUsd: llmCostUsd(o.model, tokensIn, tokensOut) } };
}

/**
 * Structured-output call with one retry on transient errors, and automatic fall-through to the next
 * model in `fallbacks` on quota / availability errors (e.g. Pro unavailable on a free key).
 */
export async function geminiJson<T>(o: CallOptions, fallbacks: string[] = []): Promise<{ data: T; usage: LlmUsage }> {
  const chain = [o.model, ...fallbacks.filter((m) => m !== o.model)];
  let lastErr: unknown;
  for (const model of chain) {
    const isFlash = model.includes("flash");
    const budget = isFlash ? o.thinkingBudget ?? 0 : Math.max(128, o.thinkingBudget ?? 1024);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await once<T>({ ...o, model, thinkingBudget: budget });
      } catch (e) {
        lastErr = e;
        const status = e instanceof GeminiHttpError ? e.status : 0;
        const transient = status === 429 || status === 500 || status === 503 || status === 0;
        if (transient && attempt === 0 && status !== 429) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        break; // move to the next model
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
