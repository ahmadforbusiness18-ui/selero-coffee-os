-- Add the admin-configurable monthly revenue goal used by the executive dashboard.
-- Safe additive change: preserves all existing settings and business records.
alter table public.business_financial_settings
  add column if not exists monthly_revenue_target_idr bigint not null default 0
  check (monthly_revenue_target_idr >= 0);

comment on column public.business_financial_settings.monthly_revenue_target_idr
  is 'Admin-configured monthly revenue target in IDR.';
