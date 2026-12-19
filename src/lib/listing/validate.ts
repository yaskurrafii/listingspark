import { AppError, MESSAGES } from "@/lib/errors";
import type { Listing, ProductInput, RawListing } from "./types";

export const TITLE_MAX = 140;
export const TAG_COUNT = 13;
export const TAG_MAX = 20;
export const DESCRIPTION_MAX = 5000;

const INPUT_LIMITS = { product: 200, material: 200, details: 2000, audience: 200, keywords: 300 } as const;

function collapse(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** Cut to at most `max` chars, preferring a word boundary. */
export function cutAtWord(s: string, max: number): string {
  if (s.length <= max) return s;
  const slice = s.slice(0, max + 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > 0 ? slice.slice(0, lastSpace) : s.slice(0, max);
  return cut.replace(/[\s,;:|/\-–—&]+$/u, "").trim();
}

export function cleanTitle(value: unknown): string {
  if (typeof value !== "string") return "";
  const t = collapse(value).replace(/^["'“”]+|["'“”]+$/gu, "").trim();
  return cutAtWord(t, TITLE_MAX);
}

/**
 * Normalise one tag to Etsy rules: letters, numbers, spaces, hyphens and
 * apostrophes only, max 20 chars. Returns null if nothing usable is left.
 */
export function cleanTag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let t = value.toLowerCase().replace(/^#+/, "");
  t = t.replace(/[^\p{L}\p{N}\s'\-]/gu, " ");
  t = collapse(t).replace(/^[-']+|[-']+$/g, "").trim();
  if (t.length > TAG_MAX) {
    // Cut at the last whole word that fits; a single over-long word is dropped.
    const space = t.slice(0, TAG_MAX + 1).lastIndexOf(" ");
    t = space > 0 ? t.slice(0, space).replace(/[-']+$/g, "").trim() : "";
  }
  return t.length >= 2 ? t : null;
}

function tagKey(t: string): string {
  return t.replace(/[\s'\-]/g, "");
}

/** Clean, dedupe (case/spacing-insensitive) and keep order. No count limit. */
export function cleanTags(values: unknown, existing: string[] = []): string[] {
  const list = Array.isArray(values)
    ? values
    : typeof values === "string"
      ? values.split(",")
      : [];
  const seen = new Set(existing.map(tagKey));
  const out = [...existing];
  for (const v of list) {
    const t = cleanTag(v);
    if (!t) continue;
    const k = tagKey(t);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

const STOPWORDS = new Set(
  "a an and are as at be by for from in into is it of on or our the this to with your you my".split(" "),
);

/** Fallback tag candidates (2-word phrases, then single words) from free text. */
export function deriveTags(sources: string[]): string[] {
  const words = sources
    .join(" ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'\-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  const phrases: string[] = [];
  for (let i = 0; i < words.length - 1; i++) phrases.push(`${words[i]} ${words[i + 1]}`);
  return [...phrases, ...words].filter((p) => p.length <= TAG_MAX);
}

export function cleanDescription(value: unknown): string {
  if (typeof value !== "string") return "";
  const d = value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (d.length <= DESCRIPTION_MAX) return d;
  const cut = d.slice(0, DESCRIPTION_MAX);
  const lastBreak = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(". "));
  return (lastBreak > DESCRIPTION_MAX * 0.6 ? cut.slice(0, lastBreak + 1) : cut).trim();
}

export type CleanResult = { title: string; tags: string[]; description: string };

export function cleanRawListing(raw: RawListing, existingTags: string[] = []): CleanResult {
  return {
    title: cleanTitle(raw.title),
    tags: cleanTags(raw.tags, existingTags),
    description: cleanDescription(raw.description),
  };
}

export function isCompleteListing(l: CleanResult): boolean {
  return l.title.length > 0 && l.description.length > 0 && l.tags.length >= TAG_COUNT;
}

/** Final guard: throws if the listing would break Etsy limits. */
export function assertEtsyListing(l: CleanResult): Listing {
  const tags = l.tags.slice(0, TAG_COUNT);
  const ok =
    l.title.length > 0 &&
    l.title.length <= TITLE_MAX &&
    l.description.length > 0 &&
    tags.length === TAG_COUNT &&
    tags.every((t) => t.length > 0 && t.length <= TAG_MAX);
  if (!ok) throw new AppError("ai_failed", MESSAGES.aiFailed);
  return { title: l.title, tags, description: l.description };
}

function field(v: unknown, max: number, name: string, required = false): string | undefined {
  if (v === undefined || v === null || v === "") {
    if (required) throw new AppError("bad_input", `Please enter the ${name}.`);
    return undefined;
  }
  if (typeof v !== "string") throw new AppError("bad_input", `Invalid ${name}.`);
  const s = v.trim();
  if (required && s.length < 3) throw new AppError("bad_input", `Please describe the ${name} in a few words.`);
  if (s.length > max) throw new AppError("bad_input", `The ${name} is too long (max ${max} characters).`);
  return s || undefined;
}

export function parseProductInput(body: unknown): ProductInput {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  return {
    product: field(b.product, INPUT_LIMITS.product, "product", true)!,
    material: field(b.material, INPUT_LIMITS.material, "material"),
    details: field(b.details, INPUT_LIMITS.details, "details"),
    audience: field(b.audience, INPUT_LIMITS.audience, "audience"),
    keywords: field(b.keywords, INPUT_LIMITS.keywords, "keywords"),
  };
}
