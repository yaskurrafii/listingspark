import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanStore } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createSupabasePlanStore(admin: SupabaseClient): PlanStore {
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
      query =
        c.userId && UUID.test(c.userId)
          ? query.eq("id", c.userId)
          : query.eq("billing_subscription_id", c.subscriptionId);
      // Webhooks can arrive out of order; never let an older event overwrite a newer one.
      if (c.occurredAt) query = query.or(`billing_event_at.is.null,billing_event_at.lte.${c.occurredAt}`);
      const { data, error } = await query.select("id");
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
  };
}
