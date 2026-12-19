"use client";

import { useActionState } from "react";
import { sendMagicLink, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, { status: "idle" });
  if (state.status === "sent") {
    return (
      <p className="status-note" role="status">
        {state.message}
      </p>
    );
  }
  const failed = state.status === "error";
  return (
    <form action={action} className="signin">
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
