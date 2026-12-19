import { GoogleGenAI } from "@google/genai";
import { AppError, MESSAGES } from "@/lib/errors";
import type { RawListing } from "@/lib/listing/types";
import { LISTING_JSON_SCHEMA, buildPrompt } from "./prompt";
import type { ListingAI } from "./types";

/** Current stable free-tier Flash model (Dec 2026). Override with GEMINI_MODEL. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

/** The subset of the @google/genai client we use; lets tests pass a fake. */
export type GenAIClient = {
  models: {
    generateContent(params: {
      model: string;
      contents: string;
      config?: Record<string, unknown>;
    }): Promise<{ text?: string | undefined }>;
  };
};

function errorStatus(e: unknown): number | undefined {
  if (e && typeof e === "object") {
    const s = (e as { status?: unknown; code?: unknown }).status ?? (e as { code?: unknown }).code;
    if (typeof s === "number") return s;
  }
  return undefined;
}

/** Map any Gemini/network error to a user-safe AppError. */
export function mapGeminiError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const status = errorStatus(e);
  const msg = e instanceof Error ? e.message : String(e);
  // Billing problems (HTTP 402, depleted prepayment credits) arrive as RESOURCE_EXHAUSTED too,
  // but waiting never fixes them, so they are a setup problem, not "busy".
  if (status === 402 || /prepayment credits|credits are depleted|billing (is )?(not enabled|disabled|required)/i.test(msg)) {
    return new AppError("ai_not_configured", MESSAGES.aiNotConfigured, { cause: e });
  }
  const exhausted = status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit|too many requests/i.test(msg);
  // A per-day quota (quotaId "...PerDay...") will not recover in minutes; per-minute limits will.
  if (exhausted && /PerDay|per day|daily/i.test(msg)) {
    return new AppError("ai_quota", MESSAGES.aiQuota, { cause: e });
  }
  if (exhausted) {
    return new AppError("ai_busy", MESSAGES.aiBusy, { cause: e });
  }
  if (status === 503 || status === 504 || /UNAVAILABLE|overloaded|DEADLINE_EXCEEDED/i.test(msg)) {
    return new AppError("ai_busy", MESSAGES.aiBusy, { cause: e });
  }
  if (status === 401 || status === 403 || /API key not valid|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return new AppError("ai_not_configured", MESSAGES.aiNotConfigured, { cause: e });
  }
  return new AppError("ai_failed", MESSAGES.aiFailed, { cause: e });
}

export function createGeminiAI(opts: {
  apiKey: string | undefined;
  model?: string;
  client?: GenAIClient;
}): ListingAI {
  const model = opts.model?.trim() || DEFAULT_GEMINI_MODEL;
  let client = opts.client;

  return {
    async generate(input, options) {
      if (!client) {
        if (!opts.apiKey) throw new AppError("ai_not_configured", MESSAGES.aiNotConfigured);
        client = new GoogleGenAI({ apiKey: opts.apiKey }) as unknown as GenAIClient;
      }
      let text: string | undefined;
      try {
        const res = await client.models.generateContent({
          model,
          contents: buildPrompt(input, options),
          config: {
            responseMimeType: "application/json",
            responseJsonSchema: LISTING_JSON_SCHEMA,
            temperature: 0.7,
          },
        });
        text = res.text;
      } catch (e) {
        throw mapGeminiError(e);
      }
      if (!text) throw new AppError("ai_failed", MESSAGES.aiFailed);
      try {
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== "object") throw new Error("not an object");
        return parsed as RawListing;
      } catch (e) {
        throw new AppError("ai_failed", MESSAGES.aiFailed, { cause: e });
      }
    },
  };
}
