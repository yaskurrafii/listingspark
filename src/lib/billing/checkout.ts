/**
 * Add the Supabase user id as Lemon Squeezy custom data (comes back in every
 * subscription webhook as meta.custom_data.user_id) and prefill the email.
 */
export function buildCheckoutUrl(baseUrl: string, userId: string, email?: string | null): string {
  const url = new URL(baseUrl);
  url.searchParams.set("checkout[custom][user_id]", userId);
  if (email) url.searchParams.set("checkout[email]", email);
  return url.toString();
}
