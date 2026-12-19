import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanStore } from "./webhook";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createSupabasePlanStore(admin: SupabaseClient): PlanStore {
  return {
    async applyPlan(u) {
      const values = {
        plan: u.plan,
        ls_subscription_id: u.subscriptionId,
        ls_customer_id: u.customerId,
        subscription_status: u.status,
        plan_updated_at: new Date().toISOString(),
      };
      const query = admin.from("profiles").update(values);
      const filtered =
        u.userId && UUID.test(u.userId)
          ? query.eq("id", u.userId)
          : query.eq("ls_subscription_id", u.subscriptionId);
      const { data, error } = await filtered.select("id");
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
  };
}
