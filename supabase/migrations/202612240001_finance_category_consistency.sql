-- Keep stock purchases separate from day-to-day operating costs everywhere.
create or replace function public.is_stock_expense_category(p_category text)
returns boolean
language sql
immutable
parallel safe
as $$
  select lower(trim(coalesce(p_category, ''))) ~ '^(ingredients?|bahan( baku)?|restock(ing)?|stock( purchases?)?|inventory)$';
$$;

create or replace function public.finance_summary(p_from date, p_until date)
returns table (
  sales_idr bigint, cash_idr bigint, noncash_idr bigint, order_count bigint,
  cups bigint, manual_sales_idr bigint, manual_cups bigint,
  operating_expense_idr bigint, stock_purchase_idr bigint, consumed_cost_idr numeric
)
language plpgsql stable security definer set search_path = public
as $$
declare biz uuid := public.current_business_id();
begin
  if auth.uid() is null or biz is null or not public.is_admin() then raise exception 'Active admin profile required'; end if;
  if p_from is null or p_until is null or p_until < p_from then raise exception 'Invalid finance date range'; end if;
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
    select coalesce(sum(amount_idr) filter (where not public.is_stock_expense_category(category)),0)::bigint expense,
      coalesce(sum(amount_idr) filter (where public.is_stock_expense_category(category)),0)::bigint stock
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

create or replace function public.finance_daily_summary(p_from date, p_until date)
returns table (
  business_date date, day_status text, revenue_idr bigint, order_count bigint,
  cups bigint, expense_idr bigint, stock_idr bigint, net_idr bigint,
  opening_cash_idr bigint, counted_cash_idr bigint
)
language plpgsql stable security definer set search_path = public
as $$
declare biz uuid := public.current_business_id();
begin
  if auth.uid() is null or biz is null or not public.is_admin() then raise exception 'Active admin profile required'; end if;
  if p_from is null or p_until is null or p_until < p_from or p_until-p_from > 3660 then raise exception 'Invalid date range'; end if;
  return query
  with days as (select d::date as day from generate_series(p_from::timestamp,p_until::timestamp,interval '1 day') d),
  bounds as (select day, day::timestamp at time zone 'Asia/Jayapura' start_at,(day+1)::timestamp at time zone 'Asia/Jayapura' end_at from days),
  pos_sales as (
    select b.day,s.id,s.total_idr from bounds b join public.sales s
      on s.business_id=biz and s.created_at>=b.start_at and s.created_at<b.end_at
      and coalesce(to_jsonb(s)->>'status','completed')<>'cancelled'
  ),
  pos as (
    select b.day,coalesce(sum(ps.total_idr),0)::bigint revenue,count(ps.id)::bigint orders,
      coalesce((select sum(si.quantity) from pos_sales ps2 join public.sale_items si on si.sale_id=ps2.id where ps2.day=b.day),0)::bigint cups
    from bounds b left join pos_sales ps on ps.day=b.day group by b.day
  ),
  finance_entries as (
    select occurred_on as business_day,
      coalesce(sum(amount_idr) filter(where entry_type='sales'),0)::bigint revenue,
      coalesce(sum(units) filter(where entry_type='sales'),0)::bigint cups,
      coalesce(sum(amount_idr) filter(where entry_type='expense'),0)::bigint expense,
      coalesce(sum(amount_idr) filter(where entry_type='stock'),0)::bigint stock
    from public.business_financial_entries where business_id=biz and occurred_on between p_from and p_until group by occurred_on
  ), expenses as (
    select b.day,
      coalesce(sum(e.amount_idr) filter(where not public.is_stock_expense_category(e.category)),0)::bigint expense,
      coalesce(sum(e.amount_idr) filter(where public.is_stock_expense_category(e.category)),0)::bigint stock
    from bounds b left join public.expenses e on e.business_id=biz and e.occurred_at>=b.start_at and e.occurred_at<b.end_at group by b.day
  )
  select b.day,coalesce(bd.status,'not opened'),(p.revenue+coalesce(f.revenue,0))::bigint,
    p.orders,(p.cups+coalesce(f.cups,0))::bigint,
    (coalesce(e.expense,0)+coalesce(f.expense,0))::bigint,
    (coalesce(e.stock,0)+coalesce(f.stock,0))::bigint,
    (p.revenue+coalesce(f.revenue,0)-coalesce(e.expense,0)-coalesce(f.expense,0)-coalesce(e.stock,0)-coalesce(f.stock,0))::bigint,
    coalesce(bd.opening_cash_idr,0),bd.counted_cash_idr
  from bounds b join pos p on p.day=b.day left join finance_entries f on f.business_day=b.day left join expenses e on e.day=b.day
  left join public.business_days bd on bd.business_id=biz and bd.business_date=b.day
  order by b.day desc;
end;
$$;
revoke all on function public.finance_daily_summary(date,date) from public;
grant execute on function public.finance_daily_summary(date,date) to authenticated;

