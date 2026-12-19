import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanStore } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The user id in a webhook comes from checkout custom data, which the browser can change.
 * So the first paying customer is bound to the profile, and events from any other
 * customer for that profile are ignored (audit #5).
 */
export function customerMayUpdate(profileCustomerId: string | null, eventCustomerId: string | null): boolean {
  return profileCustomerId === null || profileCustomerId === eventCustomerId;
}

export function createSupabasePlanStore(
  admin: SupabaseClient,
  log: (message: string) => void = (m) => console.warn(m),
): PlanStore {
  return {
    async applyPlan(c) {
      const values = {
        plan: c.plan,
        billing_subscription_id: c.subscriptionId,
        billing_customer_id: c.customerId,
        subscription_status: c.status,
        pro_until: c.proUntil,
        billing_event_at: c.occurredAt,
        plan_updated_at: new Date().toISOString(),
      };
      let query = admin.from("profiles").update(values);
      if (c.userId && UUID.test(c.userId)) {
        const { data: profile, error } = await admin
          .from("profiles")
          .select("billing_customer_id")
          .eq("id", c.userId)
          .maybeSingle<{ billing_customer_id: string | null }>();
        if (error) throw error;
        if (!profile) return false;
        if (!customerMayUpdate(profile.billing_customer_id, c.customerId)) {
          log(`billing webhook ${c.eventType} ignored: customer does not match the one bound to this user`);
          return false;
        }
        query = query.eq("id", c.userId);
        // Keep the check in the update itself once a customer is bound. (Not when unbound: two
        // events from the same first customer may race, and the second must still apply.)
        if (profile.billing_customer_id !== null) query = query.eq("billing_customer_id", profile.billing_customer_id);
      } else {
        query = query.eq("billing_subscription_id", c.subscriptionId);
      }
      // Webhooks can arrive out of order; never let an older event overwrite a newer one.
      if (c.occurredAt) query = query.or(`billing_event_at.is.null,billing_event_at.lte.${c.occurredAt}`);
      const { data, error } = await query.select("id");
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
  };
}
