import type { ProductInput, RawListing } from "@/lib/listing/types";

export type GenerateOptions = {
  /** Ask for this many additional tags, avoiding the ones listed. */
  moreTags?: { count: number; avoid: string[] };
};

export interface ListingAI {
  generate(input: ProductInput, options?: GenerateOptions): Promise<RawListing>;
}
