import { AppError, MESSAGES } from "@/lib/errors";
import type { ListingAI } from "@/lib/ai/types";
import type { Listing, ProductInput } from "./types";
import {
  TAG_COUNT,
  assertEtsyListing,
  cleanRawListing,
  cleanTags,
  deriveTags,
  isCompleteListing,
  type CleanResult,
} from "./validate";

const MAX_ATTEMPTS = 3;

/**
 * Ask the AI for a listing and clean it until it obeys Etsy limits:
 * retry on unusable output, ask for more tags if fewer than 13 survive
 * cleaning, then fill any last gap with tags derived from the title/input.
 */
export async function produceListing(ai: ListingAI, input: ProductInput): Promise<Listing> {
  let best: CleanResult | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const needMoreTags = best && best.title && best.description && best.tags.length < TAG_COUNT;
    let raw;
    try {
      raw = await ai.generate(
        input,
        needMoreTags ? { moreTags: { count: TAG_COUNT - best!.tags.length, avoid: best!.tags } } : undefined,
      );
    } catch (e) {
      // Busy / not configured: stop immediately, retrying won't help.
      if (e instanceof AppError && e.code !== "ai_failed") throw e;
      lastError = e;
      continue;
    }
    const cleaned = cleanRawListing(raw);
    if (best && best.title && best.description) {
      best = { ...best, tags: cleanTags(cleaned.tags, best.tags) };
    } else if (cleaned.title && cleaned.description) {
      best = cleaned;
    } else if (!best) {
      best = cleaned;
    }
    if (isCompleteListing(best)) return assertEtsyListing(best);
  }

  if (best && best.title && best.description) {
    const filled = cleanTags(deriveTags([best.title, input.product, input.keywords ?? ""]), best.tags);
    return assertEtsyListing({ ...best, tags: filled });
  }
  throw lastError instanceof AppError ? lastError : new AppError("ai_failed", MESSAGES.aiFailed);
}
