-- Allow authenticated staff to read sales and line items.
-- Existing row-level security policies continue limiting rows by business and role.
grant select on table public.sales, public.sale_items to authenticated;
