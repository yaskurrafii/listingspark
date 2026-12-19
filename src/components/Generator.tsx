"use client";

import Link from "next/link";
import { useState } from "react";
import type { Listing } from "@/lib/listing/types";
import type { UsageResult } from "@/lib/usage/types";

type ApiResponse =
  | { ok: true; listing: Listing; usage: UsageResult }
  | { ok: false; code: string; message: string };

const TITLE_MAX = 140;
const TAG_MAX = 20;

function UsageLine({ usage }: { usage: UsageResult | null }) {
  if (!usage) return null;
  if (usage.plan === "pro") return <p className="text-sm text-good">Pro plan: unlimited listings.</p>;
  const left = Math.max(0, (usage.dailyLimit ?? 0) - usage.usedToday);
  return (
    <p className="text-sm text-muted">
      {left} of {usage.dailyLimit} free listings left today (resets at 00:00 UTC).
    </p>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 2000);
      }}
      className="min-h-11 rounded border border-line bg-white px-3 text-sm font-medium hover:border-ink active:bg-line"
      aria-label={`Copy ${label}`}
    >
      {state === "done" ? "Copied" : state === "failed" ? "Copy failed" : "Copy"}
    </button>
  );
}

const field =
  "mt-1 w-full rounded border border-line bg-white px-3 py-3 text-base text-ink placeholder:text-muted/80 focus:border-ink";

export function Generator(props: { signedIn: boolean; email: string | null; initialUsage: UsageResult | null }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [listing, setListing] = useState<Listing | null>(null);
  const [usage, setUsage] = useState<UsageResult | null>(props.initialUsage);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      const data = (await res.json().catch(() => null)) as ApiResponse | null;
      if (!data) {
        setError({ code: "network", message: "Something went wrong. Please try again." });
      } else if (data.ok) {
        setListing(data.listing);
        setUsage(data.usage);
      } else {
        setError({ code: data.code, message: data.message });
        if (data.code === "limit_reached" && usage) setUsage({ ...usage, allowed: false, usedToday: usage.dailyLimit ?? usage.usedToday });
      }
    } catch {
      setError({ code: "network", message: "Can't reach ListingSpark. Check your connection and try again." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <form onSubmit={onSubmit} className="space-y-4 rounded-lg border border-line bg-white/60 p-4 sm:p-6">
        <div>
          <label htmlFor="product" className="font-semibold">
            What are you selling?
          </label>
          <input
            id="product"
            name="product"
            required
            minLength={3}
            maxLength={200}
            placeholder="Handmade speckled ceramic coffee mug"
            className={field}
          />
        </div>
        <div>
          <label htmlFor="details" className="font-semibold">
            Details <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            id="details"
            name="details"
            rows={4}
            maxLength={2000}
            placeholder="Materials, size, colors, personalization, what makes it special"
            className={field}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="audience" className="font-semibold">
              Who is it for? <span className="font-normal text-muted">(optional)</span>
            </label>
            <input id="audience" name="audience" maxLength={200} placeholder="Coffee lovers, Mother's Day" className={field} />
          </div>
          <div>
            <label htmlFor="keywords" className="font-semibold">
              Must-use keywords <span className="font-normal text-muted">(optional)</span>
            </label>
            <input id="keywords" name="keywords" maxLength={300} placeholder="stoneware, rustic" className={field} />
          </div>
        </div>

        {props.signedIn ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="submit"
              disabled={loading}
              className="min-h-12 rounded bg-accent px-5 font-semibold text-white hover:bg-accent-dark disabled:opacity-60"
            >
              {loading ? "Writing your listing…" : "Write my listing"}
            </button>
            <UsageLine usage={usage} />
          </div>
        ) : (
          <div className="rounded border border-line bg-warn-bg p-4">
            <p className="font-semibold">Sign in to write your listing</p>
            <p className="mt-1 text-sm text-muted">We email you a sign-in link. No password. 3 free listings a day.</p>
            <Link
              href="/login"
              className="mt-3 inline-flex min-h-11 items-center rounded bg-accent px-4 font-semibold text-white hover:bg-accent-dark"
            >
              Email me a sign-in link
            </Link>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded border border-accent/40 bg-warn-bg p-4">
            <p className="font-semibold text-accent-dark">{error.message}</p>
            {error.code === "limit_reached" && (
              <a
                href="/api/checkout"
                className="mt-3 inline-flex min-h-11 items-center rounded bg-accent px-4 font-semibold text-white hover:bg-accent-dark"
              >
                Upgrade to Pro, $9/month
              </a>
            )}
            {error.code === "unauthenticated" && (
              <Link href="/login" className="mt-2 inline-block font-semibold text-accent underline">
                Sign in again
              </Link>
            )}
          </div>
        )}
      </form>

      <section aria-labelledby="result-heading" aria-live="polite" aria-busy={loading}>
        <h2 id="result-heading" className="font-display text-2xl font-bold">
          Your listing
        </h2>
        {loading && <p className="mt-3 text-muted">Writing your title, tags and description. This takes a few seconds.</p>}
        {!loading && !listing && (
          <p className="mt-3 text-muted">Your title, 13 tags and description will appear here.</p>
        )}
        {!loading && listing && (
          <div className="mt-4 space-y-6">
            <div>
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">
                  Title <span className="font-normal text-muted">({listing.title.length}/{TITLE_MAX})</span>
                </h3>
                <CopyButton text={listing.title} label="title" />
              </div>
              <p className="mt-2 break-words rounded border border-line bg-white p-3">{listing.title}</p>
            </div>
            <div>
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">
                  Tags <span className="font-normal text-muted">({listing.tags.length}/13)</span>
                </h3>
                <CopyButton text={listing.tags.join(", ")} label="all tags" />
              </div>
              <ul className="mt-2 flex flex-wrap gap-2">
                {listing.tags.map((t) => (
                  <li key={t} className="rounded border border-line bg-white px-2 py-1 text-sm">
                    {t} <span className="text-xs text-muted">{t.length}/{TAG_MAX}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">Description</h3>
                <CopyButton text={listing.description} label="description" />
              </div>
              <p className="mt-2 whitespace-pre-line break-words rounded border border-line bg-white p-3">
                {listing.description}
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
