import type { ProductInput } from "@/lib/listing/types";
import { TAG_COUNT, TAG_MAX, TITLE_MAX } from "@/lib/listing/validate";
import type { GenerateOptions } from "./types";

export const LISTING_JSON_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: `Etsy listing title, max ${TITLE_MAX} characters` },
    tags: {
      type: "array",
      items: { type: "string", description: `One Etsy tag, max ${TAG_MAX} characters` },
      description: `Exactly ${TAG_COUNT} unique tags`,
    },
    description: { type: "string", description: "Etsy listing description, plain text" },
  },
  required: ["title", "tags", "description"],
} as const;

export function buildPrompt(input: ProductInput, options?: GenerateOptions): string {
  const lines = [
    "You are an expert Etsy SEO copywriter. Write an Etsy listing in English for this product.",
    "The seller may write short notes or imperfect English; understand them, but never copy spelling mistakes into the output.",
    "",
    `Product: ${input.product}`,
  ];
  if (input.material) lines.push(`Material: ${input.material}`);
  if (input.details) lines.push(`Details buyers ask about (size, color, care, personalization): ${input.details}`);
  if (input.audience) lines.push(`Target buyer / occasion: ${input.audience}`);
  if (input.keywords) lines.push(`Keywords the seller wants included: ${input.keywords}`);
  lines.push(
    "",
    "Rules:",
    `- title: at most ${TITLE_MAX} characters. Put the most important search phrase first. No ALL CAPS, no emojis.`,
    `- tags: exactly ${TAG_COUNT} unique tags. Each tag at most ${TAG_MAX} characters including spaces.`,
    "  Use multi-word long-tail phrases buyers actually search. Letters, numbers and spaces only. Do not repeat the same tag.",
    "- description: 3 to 5 short paragraphs of plain text (no markdown, no HTML).",
    "  Open with a hook sentence that repeats the main search phrase, then features, materials/size, care or shipping notes, and a soft call to action.",
    "  Do not invent facts that are not implied by the product info.",
  );
  if (options?.moreTags) {
    lines.push(
      "",
      `IMPORTANT: also return at least ${options.moreTags.count} NEW tags that are different from these existing tags: ${options.moreTags.avoid.join(", ")}.`,
    );
  }
  lines.push("", "Return only JSON matching the schema.");
  return lines.join("\n");
}
