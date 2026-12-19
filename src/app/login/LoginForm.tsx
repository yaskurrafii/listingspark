"use client";

import { startTransition, useActionState, useState } from "react";
import { catchThrown } from "@/lib/fetch-result";
import { sendMagicLink, type LoginState } from "./actions";

/** If the request never reaches the server (offline), show it inline instead of the error page. */
const sendSafely = catchThrown<LoginState, FormData>(sendMagicLink, (message) => ({ status: "error", message }));

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendSafely, { status: "idle" });
  // Controlled, and submitted without a form action, so React never clears what the user typed after an error.
  const [email, setEmail] = useState("");

  if (state.status === "sent") {
    return (
      <p className="status-note" role="status">
        {state.message}
      </p>
    );
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(() => action(formData));
  }

  const failed = state.status === "error";
  return (
    <form onSubmit={onSubmit} className="signin">
      <input type="hidden" name="next" value={next} />
      <div className={`field${failed ? " field--error" : ""}`}>
        <label htmlFor="email">Email</label>
        <input
          className="input"
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={failed || undefined}
          aria-describedby={failed ? "email-error" : undefined}
        />
        {failed && (
          <p className="field-error" id="email-error" role="alert">
            {state.message}
          </p>
        )}
      </div>
      <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={pending}>
        {pending ? "Sending..." : "Email me a sign-in link"}
      </button>
    </form>
  );
}
