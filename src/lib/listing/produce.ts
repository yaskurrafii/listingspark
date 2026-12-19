import { AppError, MESSAGES } from "@/lib/errors";
import type { ListingAI } from "@/lib/ai/types";
import type { Listing, ProductInput, RawListing } from "./types";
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
  // First answer that had a usable title and description.
  let base = null as CleanResult | null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const current: CleanResult | null = base;
    let raw: RawListing;
    try {
      raw = await ai.generate(
        input,
        current ? { moreTags: { count: TAG_COUNT - current.tags.length, avoid: current.tags } } : undefined,
      );
    } catch (e) {
      // Busy / not configured: stop immediately, retrying won't help.
      if (e instanceof AppError && e.code !== "ai_failed") throw e;
      lastError = e;
      continue;
    }
    const cleaned = cleanRawListing(raw);
    if (current) {
      base = { ...current, tags: cleanTags(cleaned.tags, current.tags) };
    } else if (cleaned.title && cleaned.description) {
      base = cleaned;
    } else {
      continue;
    }
    if (isCompleteListing(base)) return assertEtsyListing(base);
  }

  if (base) {
    const filled = cleanTags(deriveTags([base.title, input.product, input.keywords ?? ""]), base.tags);
    return assertEtsyListing({ ...base, tags: filled });
  }
  throw lastError instanceof AppError ? lastError : new AppError("ai_failed", MESSAGES.aiFailed);
}
