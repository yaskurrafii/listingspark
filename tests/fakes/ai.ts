import type { GenerateOptions, ListingAI } from "@/lib/ai/types";
import type { ProductInput, RawListing } from "@/lib/listing/types";

/** Scripted fake: returns (or throws) the queued responses in order. */
export function fakeAI(responses: Array<RawListing | Error>): ListingAI & {
  calls: Array<{ input: ProductInput; options?: GenerateOptions }>;
} {
  const queue = [...responses];
  const calls: Array<{ input: ProductInput; options?: GenerateOptions }> = [];
  return {
    calls,
    async generate(input, options) {
      calls.push({ input, options });
      const next = queue.shift();
      if (!next) throw new Error("fakeAI: no more responses");
      if (next instanceof Error) throw next;
      return next;
    },
  };
}

export const goodTags = [
  "ceramic mug",
  "handmade mug",
  "coffee lover gift",
  "pottery mug",
  "stoneware cup",
  "tea cup",
  "speckled mug",
  "gift for her",
  "rustic mug",
  "kitchen decor",
  "birthday gift",
  "unique mug",
  "artisan pottery",
];

export const goodListing: RawListing = {
  title: "Handmade Speckled Ceramic Mug, 12 oz Stoneware Coffee Cup, Rustic Pottery Gift for Coffee Lovers",
  tags: goodTags,
  description: "A cozy handmade ceramic mug.\n\nThrown on the wheel and glazed by hand.",
};
