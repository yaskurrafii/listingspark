import { ApiError } from "@google/genai";
import { describe, expect, it } from "vitest";
import { createGeminiAI, mapGeminiError, type GenAIClient } from "@/lib/ai/gemini";
import { generateForUser } from "@/lib/usage/generate-for-user";
import { MESSAGES } from "@/lib/errors";
import { fakeUsageStore } from "./fakes/usage";
import { goodListing } from "./fakes/ai";

const input = { product: "Handmade ceramic mug" };

function clientThatThrows(err: unknown): GenAIClient {
  return { models: { generateContent: async () => Promise.reject(err) } };
}

describe("Gemini adapter (fake client)", () => {
  it("maps a 429 ApiError to the friendly busy message", async () => {
    const err = new ApiError({
      status: 429,
      message: '{"error":{"code":429,"message":"Quota exceeded","status":"RESOURCE_EXHAUSTED"}}',
    });
    const ai = createGeminiAI({ apiKey: "fake", client: clientThatThrows(err) });
    await expect(ai.generate(input)).rejects.toMatchObject({ code: "ai_busy", message: MESSAGES.aiBusy });
  });

  it("maps RESOURCE_EXHAUSTED without a status code to busy too", () => {
    expect(mapGeminiError(new Error("got status: RESOURCE_EXHAUSTED")).code).toBe("ai_busy");
    expect(mapGeminiError(new ApiError({ status: 503, message: "UNAVAILABLE" })).code).toBe("ai_busy");
  });

  it("maps a per-day Gemini quota (all users) to the out-of-capacity message", async () => {
    const err = new ApiError({
      status: 429,
      message:
        '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"violations":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}',
    });
    const ai = createGeminiAI({ apiKey: "fake", client: clientThatThrows(err) });
    await expect(ai.generate(input)).rejects.toMatchObject({ code: "ai_quota", message: MESSAGES.aiQuota });
  });

  it("gives a friendly error when the API key is missing (no crash)", async () => {
    const ai = createGeminiAI({ apiKey: undefined });
    await expect(ai.generate(input)).rejects.toMatchObject({
      code: "ai_not_configured",
      message: MESSAGES.aiNotConfigured,
    });
  });

  it("maps an invalid key to not-configured", () => {
    expect(mapGeminiError(new ApiError({ status: 400, message: "API key not valid" })).code).toBe(
      "ai_not_configured",
    );
  });

  it("maps depleted prepayment credits (HTTP 402) to not-configured, not busy", async () => {
    const message =
      "Your prepayment credits are depleted. Please go to AI Studio ... billing ...";
    const err = new ApiError({
      status: 402,
      message: JSON.stringify({ error: { code: 402, message, status: "RESOURCE_EXHAUSTED" } }),
    });
    const ai = createGeminiAI({ apiKey: "fake", client: clientThatThrows(err) });
    await expect(ai.generate(input)).rejects.toMatchObject({
      code: "ai_not_configured",
      message: MESSAGES.aiNotConfigured,
    });
    // Same text without a status code (e.g. a plain Error) is still not "busy".
    expect(mapGeminiError(new Error(`RESOURCE_EXHAUSTED: ${message}`)).code).toBe("ai_not_configured");
    // An ordinary rate limit also mentions billing ("check your plan and billing details") and must stay "busy".
    const rateLimit = new ApiError({
      status: 429,
      message: "You exceeded your current quota, please check your plan and billing details. RESOURCE_EXHAUSTED",
    });
    expect(mapGeminiError(rateLimit).code).toBe("ai_busy");
  });

  it("parses JSON output and sends the model + JSON schema config", async () => {
    let seen: { model: string; config?: Record<string, unknown> } | undefined;
    const client: GenAIClient = {
      models: {
        generateContent: async (p) => {
          seen = p;
          return { text: JSON.stringify(goodListing) };
        },
      },
    };
    const ai = createGeminiAI({ apiKey: "fake", model: "gemini-test-model", client });
    expect(await ai.generate(input)).toEqual(goodListing);
    expect(seen?.model).toBe("gemini-test-model");
    expect(seen?.config?.responseMimeType).toBe("application/json");
  });

  it("treats non-JSON output as a retryable failure", async () => {
    const client: GenAIClient = { models: { generateContent: async () => ({ text: "not json" }) } };
    await expect(createGeminiAI({ apiKey: "fake", client }).generate(input)).rejects.toMatchObject({
      code: "ai_failed",
    });
  });

  it("refunds the user's generation when Gemini is busy", async () => {
    const usage = fakeUsageStore();
    const ai = createGeminiAI({
      apiKey: "fake",
      client: clientThatThrows(new ApiError({ status: 429, message: "RESOURCE_EXHAUSTED" })),
    });
    await expect(generateForUser({ userId: "u1", input, usage, ai })).rejects.toMatchObject({ code: "ai_busy" });
    expect(usage.refunds).toBe(1);
    expect((await usage.status("u1")).usedToday).toBe(0);
  });
});
