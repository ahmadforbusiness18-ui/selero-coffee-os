-- Admin-controlled business-day sessions and a date-by-date finance summary.
-- Sales and expenses remain in their existing tables.
create table if not exists public.business_days (
  business_id uuid not null references public.businesses(id) on delete cascade,
  business_date date not null,
  status text not null default 'open' check (status in ('open','closed')),
  opening_cash_idr bigint not null default 0 check (opening_cash_idr >= 0),
  counted_cash_idr bigint check (counted_cash_idr is null or counted_cash_idr >= 0),
  note text,
  opened_by uuid not null references public.profiles(id),
  closed_by uuid references public.profiles(id),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  primary key (business_id, business_date)
);
alter table public.business_days enable row level security;
drop policy if exists "admins manage business days" on public.business_days;
drop policy if exists "staff read open business day" on public.business_days;
create policy "admins manage business days" on public.business_days for all to authenticated
  using (business_id = public.current_business_id() and public.is_admin())
  with check (business_id = public.current_business_id() and public.is_admin());
create policy "staff read open business day" on public.business_days for select to authenticated
  using (business_id = public.current_business_id() and status = 'open');
grant select, insert, update, delete on public.business_days to authenticated;

create or replace function public.open_business_day(p_date date, p_opening_cash bigint default 0)
returns public.business_days language plpgsql security definer set search_path = public
as $$
declare result public.business_days;
begin
  if auth.uid() is null or not public.is_admin() or p_date is null or p_date > (now() at time zone 'Asia/Jayapura')::date or p_opening_cash < 0 then
    raise exception 'Admin, valid business date and non-negative opening cash required';
  end if;
  insert into public.business_days(business_id,business_date,status,opening_cash_idr,counted_cash_idr,note,opened_by,closed_by,opened_at,closed_at)
    values(public.current_business_id(),p_date,'open',p_opening_cash,null,null,auth.uid(),null,now(),null)
  on conflict (business_id,business_date) do update set
    status='open', opening_cash_idr=excluded.opening_cash_idr, counted_cash_idr=null,
    note=null, opened_by=auth.uid(), closed_by=null, opened_at=now(), closed_at=null
  returning * into result;
  return result;
end; $$;
revoke all on function public.open_business_day(date,bigint) from public;
grant execute on function public.open_business_day(date,bigint) to authenticated;

create or replace function public.close_business_day(p_date date, p_counted_cash bigint, p_note text default null)
returns public.business_days language plpgsql security definer set search_path = public
as $$
declare result public.business_days;
begin
  if auth.uid() is null or not public.is_admin() or p_date is null or p_counted_cash < 0 then
    raise exception 'Admin, valid business date and non-negative counted cash required';
  end if;
  update public.business_days set status='closed', counted_cash_idr=p_counted_cash,
    note=nullif(trim(coalesce(p_note,'')),''), closed_by=auth.uid(), closed_at=now()
  where business_id=public.current_business_id() and business_date=p_date and status='open'
  returning * into result;
  if not found then raise exception 'Open business day not found'; end if;
  return result;
end; $$;
revoke all on function public.close_business_day(date,bigint,text) from public;
grant execute on function public.close_business_day(date,bigint,text) to authenticated;

-- Prevent the cashier from creating a sale after the date was closed.
create or replace function public.require_open_business_day_for_sale()
returns trigger language plpgsql security definer set search_path = public
as $$
declare sale_date date;
begin
  sale_date := (coalesce(new.created_at,now()) at time zone 'Asia/Jayapura')::date;
  if not exists(select 1 from public.business_days d where d.business_id=new.business_id and d.business_date=sale_date and d.status='open') then
    raise exception 'Business day is closed. Ask an admin to open this date before checkout.';
  end if;
  return new;
end; $$;
drop trigger if exists sales_require_open_business_day on public.sales;
create trigger sales_require_open_business_day before insert on public.sales
  for each row execute function public.require_open_business_day_for_sale();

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
  finance_entries as (select occurred_on as business_day,
    coalesce(sum(amount_idr) filter(where entry_type='sales'),0)::bigint revenue,
    coalesce(sum(units) filter(where entry_type='sales'),0)::bigint cups,
    coalesce(sum(amount_idr) filter(where entry_type='expense'),0)::bigint expense,
    coalesce(sum(amount_idr) filter(where entry_type='stock'),0)::bigint stock
    from public.business_financial_entries where business_id=biz and occurred_on between p_from and p_until group by occurred_on),
  expenses as (select b.day,
    coalesce(sum(e.amount_idr) filter(where lower(e.category) not in ('ingredients','bahan','restock','stock')),0)::bigint expense,
    coalesce(sum(e.amount_idr) filter(where lower(e.category) in ('ingredients','bahan','restock','stock')),0)::bigint stock
    from bounds b left join public.expenses e on e.business_id=biz and e.occurred_at>=b.start_at and e.occurred_at<b.end_at group by b.day)
  select b.day,coalesce(bd.status,'not opened'),(p.revenue+coalesce(f.revenue,0))::bigint,
    p.orders,(p.cups+coalesce(f.cups,0))::bigint,
    (coalesce(e.expense,0)+coalesce(f.expense,0))::bigint,
    (coalesce(e.stock,0)+coalesce(f.stock,0))::bigint,
    (p.revenue+coalesce(f.revenue,0)-coalesce(e.expense,0)-coalesce(f.expense,0)-coalesce(e.stock,0)-coalesce(f.stock,0))::bigint,
    coalesce(bd.opening_cash_idr,0),bd.counted_cash_idr
  from bounds b join pos p on p.day=b.day left join finance_entries f on f.business_day=b.day left join expenses e on e.day=b.day
  left join public.business_days bd on bd.business_id=biz and bd.business_date=b.day
  order by b.day desc;
end; $$;
revoke all on function public.finance_daily_summary(date,date) from public;
grant execute on function public.finance_daily_summary(date,date) to authenticated;

