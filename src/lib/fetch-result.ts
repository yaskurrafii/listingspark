/**
 * Telling "your internet is down" apart from "our server broke".
 * Only a request that never got an answer (fetch or a server action throws a TypeError) is a network problem.
 * An answer that is not our JSON (a 502 page from a proxy, a crash) is our fault, so the user is not told to check their connection.
 */

export const NETWORK_MESSAGE = "We could not reach ListingSpark. Check your internet connection and try again.";
export const SERVER_MESSAGE = "Something went wrong on our side. Please try again.";

/** Browsers reject fetch with a TypeError when there is no response at all (offline, DNS, connection reset). */
export function isNetworkError(e: unknown): boolean {
  return e instanceof TypeError;
}

/** The message for an error thrown while calling the server. */
export function messageForThrown(e: unknown): string {
  return isNetworkError(e) ? NETWORK_MESSAGE : SERVER_MESSAGE;
}

export type JsonCall<T> = { kind: "data"; data: T } | { kind: "network" } | { kind: "server" };

/**
 * Runs a request and reads our JSON answer.
 * `isOurs` checks the JSON is shaped like our API's answers, so a JSON error page from elsewhere counts as "server".
 */
export async function callJson<T>(request: () => Promise<Response>, isOurs: (v: unknown) => v is T): Promise<JsonCall<T>> {
  let res: Response;
  try {
    res = await request();
  } catch (e) {
    return isNetworkError(e) ? { kind: "network" } : { kind: "server" };
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    // Not JSON (an HTML 502 page), or the connection dropped mid-body: either way the server did answer.
    return { kind: "server" };
  }
  return isOurs(body) ? { kind: "data", data: body } : { kind: "server" };
}

/** Wraps a server action so a failed request comes back as an error state instead of throwing to the error page. */
export function catchThrown<S, A>(
  fn: (prev: S, arg: A) => Promise<S>,
  onThrow: (message: string) => S,
): (prev: S, arg: A) => Promise<S> {
  return async (prev, arg) => {
    try {
      return await fn(prev, arg);
    } catch (e) {
      return onThrow(messageForThrown(e));
    }
  };
}
