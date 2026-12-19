"use client";

import { useActionState } from "react";
import { sendMagicLink, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, { status: "idle" });
  if (state.status === "sent") {
    return (
      <p role="status" className="rounded border border-line bg-white p-4 font-semibold text-good">
        {state.message}
      </p>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="email" className="font-semibold">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          className="mt-1 w-full rounded border border-line bg-white px-3 py-3 text-base"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="min-h-12 w-full rounded bg-accent px-5 font-semibold text-white hover:bg-accent-dark disabled:opacity-60 sm:w-auto"
      >
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      {state.status === "error" && (
        <p role="alert" className="font-semibold text-accent-dark">
          {state.message}
        </p>
      )}
    </form>
  );
}
