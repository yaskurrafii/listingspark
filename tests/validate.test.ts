import { describe, expect, it } from "vitest";
import {
  TAG_COUNT,
  TAG_MAX,
  TITLE_MAX,
  cleanTag,
  cleanTags,
  cleanTitle,
  parseProductInput,
} from "@/lib/listing/validate";
import { produceListing } from "@/lib/listing/produce";
import { AppError } from "@/lib/errors";
import { fakeAI, goodListing, goodTags } from "./fakes/ai";

const input = { product: "Handmade speckled ceramic coffee mug" };

function expectEtsySafe(l: { title: string; tags: string[]; description: string }) {
  expect(l.title.length).toBeGreaterThan(0);
  expect(l.title.length).toBeLessThanOrEqual(TITLE_MAX);
  expect(l.tags).toHaveLength(TAG_COUNT);
  for (const t of l.tags) {
    expect(t.length).toBeGreaterThan(0);
    expect(t.length).toBeLessThanOrEqual(TAG_MAX);
  }
  expect(new Set(l.tags).size).toBe(TAG_COUNT);
  expect(l.description.length).toBeGreaterThan(0);
}

describe("cleaning helpers", () => {
  it("cuts long titles at a word boundary to <= 140 chars", () => {
    const long = "Handmade ceramic mug ".repeat(12);
    const t = cleanTitle(long);
    expect(t.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(long.startsWith(t)).toBe(true);
    expect(t.endsWith(" ")).toBe(false);
  });

  it("cleans tags: lowercase, strips symbols and #, cuts to whole words <= 20", () => {
    expect(cleanTag("  #Coffee   Mug!! ")).toBe("coffee mug");
    expect(cleanTag("personalized coffee mug for dad")).toBe("personalized coffee");
    expect(cleanTag("supercalifragilisticexpialidocious")).toBeNull();
    expect(cleanTag("")).toBeNull();
    expect(cleanTag(42)).toBeNull();
  });

  it("dedupes tags ignoring case and spacing", () => {
    expect(cleanTags(["Gift Mug", "gift mug", "giftmug", "tea cup"])).toEqual(["gift mug", "tea cup"]);
  });

  it("validates product input", () => {
    expect(() => parseProductInput({})).toThrow(AppError);
    expect(() => parseProductInput({ product: "x".repeat(201) })).toThrow(/too long/);
    expect(parseProductInput({ product: "  mug  ", details: "" })).toEqual({
      product: "mug",
      material: undefined,
      details: undefined,
      audience: undefined,
      keywords: undefined,
    });
  });
});

describe("produceListing (fake Gemini)", () => {
  it("returns exactly 13 tags when the AI returns more, too-long and duplicate ones", async () => {
    const ai = fakeAI([
      {
        title: `"${"Very Long Handmade Ceramic Mug Title ".repeat(6)}"`,
        tags: [...goodTags, "Ceramic Mug", "this tag is definitely far too long", "extra one", "extra two"],
        description: "  Lovely mug.\r\n\r\n\r\n\r\nMade by hand.  ",
      },
    ]);
    const l = await produceListing(ai, input);
    expectEtsySafe(l);
    expect(l.tags).toEqual(goodTags);
    expect(l.description).toBe("Lovely mug.\n\nMade by hand.");
    expect(ai.calls).toHaveLength(1);
  });

  it("asks again for more tags when fewer than 13 survive cleaning", async () => {
    const ai = fakeAI([
      { ...goodListing, tags: goodTags.slice(0, 8) },
      { ...goodListing, tags: [...goodTags.slice(0, 3), ...goodTags.slice(8)] },
    ]);
    const l = await produceListing(ai, input);
    expectEtsySafe(l);
    expect(ai.calls[1].options?.moreTags?.count).toBe(5);
    expect(ai.calls[1].options?.moreTags?.avoid).toHaveLength(8);
  });

  it("fills missing tags from the title when the AI keeps returning too few", async () => {
    const few = { ...goodListing, tags: ["mug", "cup"] };
    const ai = fakeAI([few, few, few]);
    const l = await produceListing(ai, input);
    expectEtsySafe(l);
    expect(l.tags.slice(0, 2)).toEqual(["mug", "cup"]);
  });

  it("regenerates when the first answer has no title or description", async () => {
    const ai = fakeAI([{ title: "", tags: goodTags, description: "" }, goodListing]);
    const l = await produceListing(ai, input);
    expectEtsySafe(l);
    expect(ai.calls).toHaveLength(2);
  });

  it("fails with a friendly error when output is never usable", async () => {
    const ai = fakeAI([{ title: 1 }, { tags: "x" }, {}]);
    await expect(produceListing(ai, input)).rejects.toMatchObject({
      code: "ai_failed",
      message: expect.stringMatching(/try again/i),
    });
  });
});
