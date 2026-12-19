"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LoginForm } from "@/app/login/LoginForm";
import { UpgradeButton } from "@/components/UpgradeButton";
import { NETWORK_MESSAGE, SERVER_MESSAGE, callJson } from "@/lib/fetch-result";
import type { LastResult } from "@/lib/listing/last-result";
import type { Listing } from "@/lib/listing/types";
import type { UsageResult } from "@/lib/usage/types";

type ApiResponse =
  | { ok: true; listing: Listing; usage: UsageResult }
  | { ok: false; code: string; message: string };

function isApiResponse(v: unknown): v is ApiResponse {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  if (r.ok === true) return Boolean(r.listing) && Boolean(r.usage);
  return r.ok === false && typeof r.code === "string" && typeof r.message === "string";
}

/** The design's result states (spec.md §8), plus the example and sign-in states for signed-out visitors. */
type ResultState =
  | "empty"
  | "example"
  | "signin"
  | "loading"
  | "success"
  | "error-service"
  | "error-ai-quota"
  | "limit"
  | "daily-cap";

type Input = { product: string; material: string; audience: string; details: string };
const FIELDS = ["product", "material", "audience", "details"] as const;

const TITLE_MAX = 140;
const COPIED_MS = 1800;
const NOTES_KEY = "listingspark:notes";

/** Shown to signed-out visitors so they can see what they will get before signing in. */
const EXAMPLE: Listing = {
  title:
    "Handmade Ceramic Mug, Speckled Stoneware Coffee Cup 12 oz, Rustic Pottery Mug, Gift for Coffee Lover, Dishwasher Safe",
  tags: [
    "handmade mug",
    "ceramic coffee mug",
    "stoneware mug",
    "pottery mug",
    "speckled mug",
    "rustic coffee cup",
    "gift for coffee fan",
    "12 oz mug",
    "handmade pottery",
    "housewarming gift",
    "tea cup handmade",
    "kitchen gift",
    "minimalist mug",
  ],
  description: `A speckled stoneware mug I shape and glaze by hand, one at a time. It holds 12 oz, enough for a full cup of coffee or a large tea.

The glaze is creamy white with natural brown speckles from the clay. Because each mug is handmade, the speckles and the shape vary a little from the photos.

Details:
- Material: stoneware clay
- Capacity: 12 oz (about 350 ml)
- Dishwasher safe

A good gift for a coffee lover, a housewarming, or for your own morning cup.`,
};

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(ta);
  if (!ok) throw new Error("copy failed");
}

function saveNotes(input: Input) {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(input));
  } catch {
    // Private mode or storage full: the notes simply are not kept across the sign-in.
  }
}

function takeSavedNotes(clear: boolean): Partial<Input> | null {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return null;
    if (clear) localStorage.removeItem(NOTES_KEY);
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Partial<Input>) : null;
  } catch {
    return null;
  }
}

function QuotaLine({ usage }: { usage: UsageResult | null }) {
  if (!usage) return null;
  if (usage.plan === "pro") {
    return (
      <p className="quota" aria-live="polite">
        <strong>Pro:</strong> no daily limit
      </p>
    );
  }
  const limit = usage.dailyLimit ?? 0;
  const left = Math.max(0, limit - usage.usedToday);
  return (
    <p className="quota" aria-live="polite">
      <strong>
        {left} of {limit}
      </strong>{" "}
      free listings left today
    </p>
  );
}

export function Generator(props: {
  signedIn: boolean;
  initialUsage: UsageResult | null;
  /** The last listing saved on the server, shown after a refresh. */
  lastResult?: LastResult | null;
}) {
  const saved = props.signedIn ? (props.lastResult ?? null) : null;
  const [state, setState] = useState<ResultState>(saved ? "success" : props.signedIn ? "empty" : "example");
  const [listing, setListing] = useState<Listing | null>(saved?.listing ?? null);
  const [fromSaved, setFromSaved] = useState(Boolean(saved));
  const savedProduct = saved?.product ?? "";
  const [usage, setUsage] = useState<UsageResult | null>(props.initialUsage);
  const [message, setMessage] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [focusTick, setFocusTick] = useState(0);
  const lastInput = useRef<Input | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const productRef = useRef<HTMLInputElement>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Notes typed before signing in are kept in this browser and put back after the magic link brings the user here.
  useEffect(() => {
    const saved = takeSavedNotes(props.signedIn);
    const form = formRef.current;
    if (!saved || !form) return;
    for (const name of FIELDS) {
      const el = form.elements.namedItem(name);
      const value = saved[name];
      if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && typeof value === "string" && !el.value) {
        el.value = value;
      }
    }
  }, [props.signedIn]);

  // After a submit changes the result, move focus there so phone users land on it (spec.md §3).
  useEffect(() => {
    if (!focusTick || !resultTitle.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultTitle.current.focus({ preventScroll: true });
    resultTitle.current.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [focusTick]);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  function show(next: ResultState) {
    setState(next);
    setFocusTick((n) => n + 1);
  }

  async function run(input: Input) {
    lastInput.current = input;
    setFromSaved(false);
    show("loading");
    const call = await callJson<ApiResponse>(
      () =>
        fetch("/api/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        }),
      isApiResponse,
    );

    if (call.kind !== "data") {
      setMessage(call.kind === "network" ? NETWORK_MESSAGE : SERVER_MESSAGE);
      show("error-service");
      return;
    }
    const data = call.data;
    if (data.ok) {
      setListing(data.listing);
      setUsage(data.usage);
      setToast("");
      show("success");
    } else if (data.code === "limit_reached") {
      setMessage(data.message);
      if (usage && usage.dailyLimit !== null) setUsage({ ...usage, allowed: false, usedToday: usage.dailyLimit });
      show("limit");
    } else if (data.code === "daily_cap") {
      setMessage(data.message);
      show("daily-cap");
    } else if (data.code === "ai_quota") {
      show("error-ai-quota");
    } else if (data.code === "unauthenticated") {
      // The session ran out: keep the notes and ask for a fresh sign-in link.
      saveNotes(input);
      show("signin");
    } else if (data.code === "bad_input") {
      setState(listing ? "success" : "empty");
      setFieldError(data.message);
      productRef.current?.focus();
    } else {
      setMessage(data.message);
      show("error-service");
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const input: Input = {
      product: String(f.get("product") ?? "").trim(),
      material: String(f.get("material") ?? "").trim(),
      audience: String(f.get("audience") ?? "").trim(),
      details: String(f.get("details") ?? "").trim(),
    };
    setFieldError(null);
    if (!input.product) {
      setFieldError("Tell us what the item is, so the title starts with the right words.");
      productRef.current?.focus();
      return;
    }
    if (!props.signedIn) {
      saveNotes(input);
      show("signin");
      return;
    }
    void run(input);
  }

  async function copy(key: string, text: string, done: string) {
    try {
      await copyText(text);
      setCopied(key);
      setToast(done);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(null), COPIED_MS);
    } catch {
      setToast("Could not copy. Select the text and copy it by hand.");
    }
  }

  function renderListing(l: Listing) {
    return (
      <>
        <div className="out">
          <div className="out__head">
            <h3>
              Title{" "}
              <span className="count">
                {l.title.length}/{TITLE_MAX}
              </span>
            </h3>
            <button
              className="btn btn-secondary copy-btn"
              type="button"
              data-copied={copied === "title" || undefined}
              onClick={() => copy("title", l.title, "Title copied.")}
            >
              {copied === "title" ? "Copied" : "Copy title"}
            </button>
          </div>
          <p className="out__title">{l.title}</p>
        </div>

        <div className="out">
          <div className="out__head">
            <h3>
              Tags{" "}
              <span className={`count${l.tags.length === 13 ? " count--full" : ""}`}>{l.tags.length}/13</span>
            </h3>
            <button
              className="btn btn-secondary copy-btn"
              type="button"
              data-copied={copied === "tags" || undefined}
              onClick={() => copy("tags", l.tags.join(", "), `All ${l.tags.length} tags copied.`)}
            >
              {copied === "tags" ? "Copied" : `Copy all ${l.tags.length} tags`}
            </button>
          </div>
          <ul className="tags" aria-describedby="tags-help">
            {l.tags.map((t) => (
              <li key={t}>
                <button
                  className="tag"
                  type="button"
                  aria-label={`Copy tag: ${t}`}
                  data-copied={copied === `tag:${t}` || undefined}
                  onClick={() => copy(`tag:${t}`, t, `Tag "${t}" copied.`)}
                >
                  {t}
                </button>
              </li>
            ))}
          </ul>
          <p className="tags-help" id="tags-help">
            Tap one tag to copy just that tag. &quot;Copy all 13 tags&quot; copies them in one line, separated by commas.
          </p>
        </div>

        <div className="out">
          <div className="out__head">
            <h3>Description</h3>
            <button
              className="btn btn-secondary copy-btn"
              type="button"
              data-copied={copied === "desc" || undefined}
              onClick={() => copy("desc", l.description, "Description copied.")}
            >
              {copied === "desc" ? "Copied" : "Copy description"}
            </button>
          </div>
          <div className="out__desc-wrap" tabIndex={0} role="region" aria-label="Description text">
            <p className="out__desc">{l.description}</p>
          </div>
        </div>
        <p className="toast" aria-live="polite">
          {toast}
        </p>
      </>
    );
  }

  const loading = state === "loading";
  const isPro = usage?.plan === "pro";
  const limit = usage?.dailyLimit ?? 3;
  const footNote = !props.signedIn
    ? "Free: 3 listings a day. We ask for your email when you press the button, so we can count them."
    : isPro
      ? "Pro plan: write as many listings as you need."
      : `Each click uses 1 of your ${limit} free listings for today. Failed tries do not count.`;

  return (
    <div className="workspace">
      <section className="panel" aria-labelledby="form-title">
        <div className="panel__head">
          <h2 id="form-title">About your item</h2>
          {props.signedIn && <QuotaLine usage={usage} />}
        </div>

        <form ref={formRef} onSubmit={onSubmit} noValidate>
          <div className={`field${fieldError ? " field--error" : ""}`}>
            <label htmlFor="product">What are you selling?</label>
            <span className="hint" id="product-hint">
              The item in a few words. Spelling mistakes are fine.
            </span>
            <input
              ref={productRef}
              className="input"
              id="product"
              name="product"
              type="text"
              autoComplete="off"
              required
              maxLength={200}
              aria-describedby={fieldError ? "product-hint product-error" : "product-hint"}
              aria-invalid={fieldError ? true : undefined}
              placeholder="e.g. handmade ceramic mug"
            />
            {fieldError && (
              <p className="field-error" id="product-error">
                {fieldError}
              </p>
            )}
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="material">
                Material <span className="optional">(optional)</span>
              </label>
              <input
                className="input"
                id="material"
                name="material"
                type="text"
                autoComplete="off"
                maxLength={200}
                placeholder="e.g. stoneware clay"
              />
            </div>
            <div className="field">
              <label htmlFor="audience">
                Who buys it, or for what occasion? <span className="optional">(optional)</span>
              </label>
              <input
                className="input"
                id="audience"
                name="audience"
                type="text"
                autoComplete="off"
                maxLength={200}
                placeholder="e.g. gift for coffee lovers"
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="details">
              Details buyers ask about <span className="optional">(optional)</span>
            </label>
            <span className="hint" id="details-hint">
              Size, color, care, personalization, how you make it.
            </span>
            <textarea
              className="textarea"
              id="details"
              name="details"
              maxLength={2000}
              aria-describedby="details-hint"
              placeholder="Write it like a note to a friend"
            />
          </div>

          <div className="form-foot">
            <button className="btn btn-primary btn-lg" type="submit" disabled={loading}>
              {loading ? "Writing..." : "Write my listing"}
            </button>
            <p className="note">
              {footNote}
            </p>
          </div>
        </form>
      </section>

      <section className="panel result" data-state={state} aria-labelledby="result-title">
        <div className="panel__head">
          <h2 id="result-title" tabIndex={-1} ref={resultTitle}>
            Your listing text
          </h2>
        </div>

        <div aria-live="polite">
          {state === "empty" && (
            <div className="empty-guide">
              <p>
                Nothing here yet. Fill in &quot;What are you selling?&quot; and press <strong>Write my listing</strong>.
                You will get:
              </p>
              <ol>
                <li>A title of up to 140 characters, with the words buyers search first.</li>
                <li>Exactly 13 tags, each 20 characters or fewer, so every Etsy tag slot is used.</li>
                <li>A description in clear English that you can edit before pasting.</li>
              </ol>
            </div>
          )}

          {state === "example" && (
            <div>
              <p className="example-label">
                <strong>Example result</strong> for a handmade ceramic mug. Fill in the form to write one for your item.
              </p>
              {renderListing(EXAMPLE)}
            </div>
          )}

          {state === "signin" && (
            <div className="notice notice--info">
              <h3>Sign in to write your listing</h3>
              <p>
                Enter your email and we send you a sign-in link, so there is no password. Your notes stay saved in this
                browser, and you get 3 free listings every day.
              </p>
              <div className="actions">
                <LoginForm next="/" />
              </div>
            </div>
          )}

          {state === "loading" && (
            <div className="loading" role="status">
              <span className="spinner" aria-hidden="true" />
              <p>
                Writing your title, 13 tags and description
                <span className="sub">Keep this page open until it finishes.</span>
              </p>
            </div>
          )}

          {state === "success" && listing && (
            <div>
              {fromSaved && (
                <p className="example-label">
                  <strong>Your last result</strong>
                  {savedProduct ? <> for &quot;{savedProduct}&quot;</> : null}. We keep your latest listing, so a page
                  refresh does not lose it.
                </p>
              )}
              {renderListing(listing)}
            </div>
          )}

          {state === "error-service" && (
            <div className="notice notice--error" role="alert">
              <h3>We could not write this listing</h3>
              <p>{message}</p>
              <p>Your notes are still in the form, and this try did not use one of your free listings.</p>
              <div className="actions">
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => lastInput.current && run(lastInput.current)}
                >
                  Try again
                </button>
              </div>
            </div>
          )}

          {state === "error-ai-quota" && (
            <div className="notice notice--error" role="alert">
              <h3>ListingSpark is out of AI capacity for today</h3>
              <p>
                Our AI provider gives us a daily limit for all users, and today&apos;s limit is used up. Nothing is
                wrong with your notes.
              </p>
              <p>
                Please come back after <strong>00:00 UTC</strong>. This try did not use one of your free listings.
              </p>
              <p className="fine">Your notes stay in the form while this tab is open.</p>
            </div>
          )}

          {state === "daily-cap" && (
            <div className="notice notice--info" role="alert">
              <h3>Time for a break</h3>
              <p>{message}</p>
              <p className="fine">Your notes stay in the form while this tab is open.</p>
            </div>
          )}

          {state === "limit" && (
            <div className="notice notice--limit" role="alert">
              <h3>{message}</h3>
              <p>
                Free listings come back at <strong>00:00 UTC</strong>. If you are listing a batch of items today, Pro
                removes the daily limit.
              </p>
              <ul className="perks">
                <li>Write as many listings as you need</li>
                <li>$9 per month, cancel any time from your billing page</li>
              </ul>
              <div className="actions">
                <UpgradeButton className="btn btn-primary">Upgrade to Pro, $9/month</UpgradeButton>
                <Link className="btn btn-secondary" href="/pricing#compare">
                  Compare Free and Pro
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
