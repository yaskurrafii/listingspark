import { AppError, MESSAGES } from "@/lib/errors";
import type { ListingAI } from "@/lib/ai/types";
import { produceListing } from "@/lib/listing/produce";
import type { LastResultStore } from "@/lib/listing/last-result";
import type { Listing, ProductInput } from "@/lib/listing/types";
import type { UsageResult, UsageStore } from "./types";

/**
 * Reserve one generation (atomic, server-side), run the AI, and give the
 * generation back if the AI fails so users aren't charged for our errors.
 */
export async function generateForUser(deps: {
  userId: string;
  input: ProductInput;
  usage: UsageStore;
  ai: ListingAI;
  /** Optional: keeps the result server-side so a page refresh does not lose it. */
  lastResult?: LastResultStore;
}): Promise<{ listing: Listing; usage: UsageResult }> {
  const usage = await deps.usage.consume(deps.userId);
  if (!usage.allowed && usage.plan === "pro") {
    throw new AppError("daily_cap", MESSAGES.dailyCap);
  }
  if (!usage.allowed) {
    throw new AppError("limit_reached", MESSAGES.limitReached(usage.dailyLimit ?? 0));
  }
  try {
    const listing = await produceListing(deps.ai, deps.input);
    if (deps.lastResult) {
      try {
        await deps.lastResult.save(deps.userId, { product: deps.input.product, listing });
      } catch (e) {
        // Best-effort: the user still gets this result now, it just will not survive a refresh.
        console.error("Could not save the last result", e);
      }
    }
    return { listing, usage };
  } catch (e) {
    try {
      await deps.usage.refund(deps.userId);
    } catch {
      // Refund is best-effort; the original error matters more to the user.
    }
    throw e;
  }
}
