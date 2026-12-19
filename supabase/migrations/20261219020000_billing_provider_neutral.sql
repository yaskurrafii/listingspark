-- Payments moved from Lemon Squeezy to Paddle. Column names are now provider-neutral.
alter table public.profiles rename column ls_customer_id to billing_customer_id;
alter table public.profiles rename column ls_subscription_id to billing_subscription_id;
-- When a cancelled subscription stops being Pro (end of the paid period). Null = renews, or already Free.
alter table public.profiles add column if not exists pro_until timestamptz;
-- occurred_at of the last billing event applied, so an older event never overwrites a newer one.
alter table public.profiles add column if not exists billing_event_at timestamptz;
