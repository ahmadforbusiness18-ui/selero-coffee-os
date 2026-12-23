-- Historical finance ledger and owner investment tracking.
-- Existing POS sales and expenses remain the source for live transactions.
create table if not exists public.business_financial_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  entry_type text not null check (entry_type in ('sales','expense','stock')),
  title text not null check (length(trim(title)) between 1 and 160),
  amount_idr bigint not null check (amount_idr > 0),
  units integer not null default 0 check (units >= 0),
  occurred_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists business_financial_entries_date_idx
  on public.business_financial_entries (business_id, occurred_on desc);
alter table public.business_financial_entries enable row level security;
drop policy if exists "admins manage finance entries" on public.business_financial_entries;
drop policy if exists "admins read finance entries" on public.business_financial_entries;
drop policy if exists "admins insert finance entries" on public.business_financial_entries;
drop policy if exists "admins update finance entries" on public.business_financial_entries;
drop policy if exists "admins delete finance entries" on public.business_financial_entries;
create policy "admins read finance entries" on public.business_financial_entries for select to authenticated
  using (business_id = public.current_business_id() and public.is_admin());
create policy "admins insert finance entries" on public.business_financial_entries for insert to authenticated
  with check (business_id = public.current_business_id() and public.is_admin() and created_by = auth.uid());
create policy "admins update finance entries" on public.business_financial_entries for update to authenticated
  using (business_id = public.current_business_id() and public.is_admin())
  with check (business_id = public.current_business_id() and public.is_admin());
create policy "admins delete finance entries" on public.business_financial_entries for delete to authenticated
  using (business_id = public.current_business_id() and public.is_admin());
grant select, insert, update, delete on public.business_financial_entries to authenticated;

create table if not exists public.business_financial_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  initial_investment_idr bigint not null default 0 check (initial_investment_idr >= 0),
  investment_start_date date not null default current_date,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
alter table public.business_financial_settings enable row level security;
drop policy if exists "admins manage finance settings" on public.business_financial_settings;
create policy "admins manage finance settings" on public.business_financial_settings
  for all to authenticated
  using (business_id = public.current_business_id() and public.is_admin())
  with check (business_id = public.current_business_id() and public.is_admin() and updated_by = auth.uid());
grant select, insert, update on public.business_financial_settings to authenticated;

create or replace function public.finance_summary(p_from date, p_until date)
returns table (
  sales_idr bigint,
  cash_idr bigint,
  noncash_idr bigint,
  order_count bigint,
  cups bigint,
  manual_sales_idr bigint,
  manual_cups bigint,
  operating_expense_idr bigint,
  stock_purchase_idr bigint,
  consumed_cost_idr numeric
)
language plpgsql stable security definer set search_path = public
as $$
declare biz uuid := public.current_business_id();
begin
  if auth.uid() is null or biz is null or not public.is_admin() then
    raise exception 'Active admin profile required';
  end if;
  if p_from is null or p_until is null or p_until < p_from then
    raise exception 'Invalid finance date range';
  end if;
  return query
  with bounds as (
    select p_from::timestamp at time zone 'Asia/Jayapura' as starts_at,
           (p_until + 1)::timestamp at time zone 'Asia/Jayapura' as ends_at
  ), pos as (
    select coalesce(sum(s.total_idr),0)::bigint sales,
      coalesce(sum(s.total_idr) filter (where s.payment_method = 'Cash'),0)::bigint cash,
      coalesce(sum(s.total_idr) filter (where s.payment_method <> 'Cash'),0)::bigint noncash,
      count(*)::bigint orders
    from public.sales s cross join bounds b
    where s.business_id = biz and s.created_at >= b.starts_at and s.created_at < b.ends_at
      and coalesce(to_jsonb(s)->>'status','completed') <> 'cancelled'
  ), pos_units as (
    select coalesce(sum(si.quantity),0)::bigint units
    from public.sales s join public.sale_items si on si.sale_id=s.id cross join bounds b
    where s.business_id=biz and s.created_at >= b.starts_at and s.created_at < b.ends_at
      and coalesce(to_jsonb(s)->>'status','completed') <> 'cancelled'
  ), manual as (
    select coalesce(sum(amount_idr) filter (where entry_type='sales'),0)::bigint revenue,
      coalesce(sum(units) filter (where entry_type='sales'),0)::bigint units,
      coalesce(sum(amount_idr) filter (where entry_type='expense'),0)::bigint expense,
      coalesce(sum(amount_idr) filter (where entry_type='stock'),0)::bigint stock
    from public.business_financial_entries
    where business_id=biz and occurred_on between p_from and p_until
  ), expense_rows as (
    select coalesce(sum(amount_idr) filter (where lower(category) in ('ingredients','bahan','restock','stock')),0)::bigint stock,
      coalesce(sum(amount_idr) filter (where lower(category) not in ('ingredients','bahan','restock','stock')),0)::bigint expense
    from public.expenses e cross join bounds b
    where e.business_id=biz and e.occurred_at >= b.starts_at and e.occurred_at < b.ends_at
  ), consumption as (
    select coalesce(sum((-m.quantity_delta) * i.unit_cost_idr),0)::numeric cost
    from public.inventory_movements m join public.ingredients i on i.id=m.ingredient_id cross join bounds b
    where m.business_id=biz and m.reason='sale' and m.quantity_delta < 0
      and m.created_at >= b.starts_at and m.created_at < b.ends_at
  )
  select pos.sales, pos.cash, pos.noncash, pos.orders,
    (pos_units.units + manual.units)::bigint, manual.revenue, manual.units,
    (expense_rows.expense + manual.expense)::bigint,
    (expense_rows.stock + manual.stock)::bigint, consumption.cost
  from pos, pos_units, manual, expense_rows, consumption;
end;
$$;
revoke all on function public.finance_summary(date,date) from public;
grant execute on function public.finance_summary(date,date) to authenticated;
