import type { SupabaseClient } from "@supabase/supabase-js";
import type { Listing } from "./types";

/** The user's most recent listing, kept server-side so a refresh does not lose a result they already paid a try for. */
export type LastResult = { product: string; listing: Listing };

export interface LastResultStore {
  save(userId: string, result: LastResult): Promise<void>;
  load(userId: string): Promise<LastResult | null>;
}

/** Stored JSON is checked before it reaches the page. */
export function toLastResult(product: unknown, listing: unknown): LastResult | null {
  if (!listing || typeof listing !== "object") return null;
  const l = listing as Record<string, unknown>;
  if (typeof l.title !== "string" || typeof l.description !== "string") return null;
  if (!Array.isArray(l.tags) || !l.tags.every((t) => typeof t === "string")) return null;
  return {
    product: typeof product === "string" ? product : "",
    listing: { title: l.title, tags: l.tags as string[], description: l.description },
  };
}

/** Uses the service-role client: users can only read their own row, never write it. */
export function createSupabaseLastResultStore(admin: SupabaseClient): LastResultStore {
  return {
    async save(userId, result) {
      const { error } = await admin.from("last_results").upsert({
        user_id: userId,
        product: result.product,
        listing: result.listing,
        created_at: new Date().toISOString(),
      });
      if (error) throw error;
    },
    async load(userId) {
      const { data, error } = await admin
        .from("last_results")
        .select("product, listing")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data ? toLastResult(data.product, data.listing) : null;
    },
  };
}
