import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { AiSettings } from "@/lib/types";

export class AiNotConfiguredError extends Error {
  constructor() {
    super("AI is not configured. Set GEMINI_API_KEY (or GOOGLE_GENERATIVE_AI_API_KEY).");
    this.name = "AiNotConfiguredError";
  }
}

export class AiQuotaError extends Error {
  constructor(message = "AI quota exceeded") {
    super(message);
    this.name = "AiQuotaError";
  }
}

export function aiApiKey(): string | null {
  return (
    process.env.GEMINI_API_KEY ??
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ??
    process.env.GOOGLE_API_KEY ??
    null
  );
}

export function isAiConfigured(): boolean {
  return Boolean(aiApiKey());
}

let provider: ReturnType<typeof createGoogleGenerativeAI> | null = null;

function googleProvider() {
  const apiKey = aiApiKey();
  if (!apiKey) throw new AiNotConfiguredError();
  if (!provider) provider = createGoogleGenerativeAI({ apiKey });
  return provider;
}

/**
 * Interactive work uses the stronger Flash model; background classification
 * uses Flash Lite so the free daily quota lasts.
 */
export function aiModel(
  settings: Pick<AiSettings, "model">,
  kind: "interactive" | "background" = "interactive",
) {
  const id =
    kind === "background"
      ? process.env.AI_BACKGROUND_MODEL?.trim() || "gemini-2.5-flash-lite"
      : process.env.AI_MODEL?.trim() || settings.model || "gemini-2.5-flash";
  return googleProvider()(id);
}

export function modelId(
  settings: Pick<AiSettings, "model">,
  kind: "interactive" | "background" = "interactive",
): string {
  return kind === "background"
    ? process.env.AI_BACKGROUND_MODEL?.trim() || "gemini-2.5-flash-lite"
    : process.env.AI_MODEL?.trim() || settings.model || "gemini-2.5-flash";
}

export function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { statusCode?: number; status?: number; message?: string; name?: string };
  const status = record.statusCode ?? record.status;
  if (status === 429) return true;
  const message = (record.message ?? "").toLowerCase();
  return (
    message.includes("quota") ||
    message.includes("rate limit") ||
    message.includes("resource_exhausted") ||
    (record.name === "AI_APICallError" && message.includes("429"))
  );
}

export function isAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { statusCode?: number; status?: number; message?: string };
  const status = record.statusCode ?? record.status;
  if (status === 401 || status === 403) return true;
  const message = (record.message ?? "").toLowerCase();
  return (
    message.includes("api key not valid") ||
    message.includes("api_key_invalid") ||
    message.includes("invalid api key")
  );
}

/** Human-readable, non-leaky error for the UI. */
export function aiErrorCode(error: unknown): string {
  if (error instanceof AiNotConfiguredError) return "ai_not_configured";
  if (error instanceof AiQuotaError) return "ai_quota_exceeded";
  if (isAuthError(error)) return "ai_not_configured";
  if (isQuotaError(error)) return "ai_quota_exceeded";
  return "ai_failed";
}
