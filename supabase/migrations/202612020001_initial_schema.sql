create extension if not exists pgcrypto;

create table public.businesses (
  id uuid primary key default gen_random_uuid(), name text not null,
  timezone text not null default 'Asia/Jayapura', currency text not null default 'IDR', created_at timestamptz not null default now()
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  full_name text not null, role text not null check (role in ('admin','cashier')),
  active boolean not null default true, created_at timestamptz not null default now()
);
create table public.products (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null, category text not null, price_idr bigint not null check (price_idr >= 0),
  icon text not null default '☕', color text not null default 'latte', active boolean not null default true,
  sort_order integer not null default 0, created_at timestamptz not null default now()
);
create table public.ingredients (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null, unit text not null, stock numeric(14,3) not null default 0 check (stock >= 0),
  low_stock numeric(14,3) not null default 0 check (low_stock >= 0),
  unit_cost_idr numeric(14,3) not null default 0 check (unit_cost_idr >= 0), active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.recipes (
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0), primary key(product_id, ingredient_id)
);
create table public.shifts (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id), opened_at timestamptz not null default now(), closed_at timestamptz,
  opening_cash_idr bigint not null default 0 check (opening_cash_idr >= 0), closing_cash_idr bigint check (closing_cash_idr >= 0), note text
);
create unique index one_open_shift_per_user on public.shifts(user_id) where closed_at is null;
create table public.sales (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
  shift_id uuid not null references public.shifts(id), cashier_id uuid not null references public.profiles(id),
  total_idr bigint not null check (total_idr >= 0), payment_method text not null check (payment_method in ('Cash','QRIS','Transfer')),
  created_at timestamptz not null default now()
);
create index sales_business_date_idx on public.sales(business_id, created_at desc);
create table public.sale_items (
  id uuid primary key default gen_random_uuid(), sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id), product_name text not null,
  unit_price_idr bigint not null, quantity integer not null check (quantity > 0), line_total_idr bigint not null
);
create index sale_items_sale_idx on public.sale_items(sale_id);
create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id), user_id uuid not null references public.profiles(id),
  quantity_delta numeric(14,3) not null, reason text not null check (reason in ('sale','restock','adjustment')),
  reference_id uuid, created_at timestamptz not null default now()
);
create table public.expenses (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
  created_by uuid not null references public.profiles(id), title text not null, category text not null,
  amount_idr bigint not null check (amount_idr > 0), occurred_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create table public.customers (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
  name text, phone text, stamps integer not null default 0 check (stamps between 0 and 5),
  rewards_redeemed integer not null default 0, created_at timestamptz not null default now(), unique(business_id, phone)
);
create table public.business_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  loyalty_enabled boolean not null default false, updated_at timestamptz not null default now()
);
create table public.audit_logs (
  id bigint generated always as identity primary key, business_id uuid not null references public.businesses(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null, action text not null, entity text not null,
  entity_id text, details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index audit_logs_business_created_idx on public.audit_logs(business_id, created_at desc);

create or replace function public.current_business_id() returns uuid language sql stable security definer set search_path=public
as $$ select business_id from public.profiles where id=auth.uid() and active=true $$;
create or replace function public.current_role() returns text language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() and active=true $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public
as $$ select coalesce(public.current_role()='admin', false) $$;

create or replace function public.record_audit() returns trigger language plpgsql security definer set search_path=public
as $$
declare row_data jsonb; row_business uuid; row_id text;
begin
  if tg_op='DELETE' then row_data:=to_jsonb(old); else row_data:=to_jsonb(new); end if;
  row_business := (row_data->>'business_id')::uuid;
  row_id := row_data->>'id';
  if row_business is not null then
    insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details)
    values(row_business,auth.uid(),lower(tg_op),tg_table_name,row_id,
      jsonb_build_object('after',case when tg_op='DELETE' then null else row_data end,
                         'before',case when tg_op='INSERT' then null else to_jsonb(old) end));
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end; $$;
create trigger audit_expenses after insert or update or delete on public.expenses for each row execute function public.record_audit();
create trigger audit_inventory after insert or update or delete on public.ingredients for each row execute function public.record_audit();
create trigger audit_shifts after insert or update on public.shifts for each row execute function public.record_audit();
create trigger audit_settings after insert or update on public.business_settings for each row execute function public.record_audit();
create trigger audit_profiles after insert or update or delete on public.profiles for each row execute function public.record_audit();

create or replace function public.checkout_sale(items jsonb, payment text) returns jsonb
language plpgsql security definer set search_path=public
as $$
declare biz uuid:=public.current_business_id(); cashier uuid:=auth.uid(); current_shift uuid;
  sale_id uuid:=gen_random_uuid(); line jsonb; p public.products%rowtype; r record; qty integer; total bigint:=0;
begin
  if biz is null or cashier is null then raise exception 'Active staff profile required'; end if;
  if payment not in ('Cash','QRIS','Transfer') then raise exception 'Invalid payment method'; end if;
  if jsonb_typeof(items)<>'array' or jsonb_array_length(items)=0 then raise exception 'Order is empty'; end if;
  select id into current_shift from public.shifts where user_id=cashier and business_id=biz and closed_at is null for update;
  if current_shift is null then raise exception 'Start a shift before taking an order'; end if;
  for line in select value from jsonb_array_elements(items) loop
    qty:=(line->>'quantity')::integer;
    if qty<1 or qty>99 then raise exception 'Invalid item quantity'; end if;
    select * into p from public.products where id=(line->>'product_id')::uuid and business_id=biz and active=true;
    if not found then raise exception 'Menu item unavailable'; end if;
    if not exists(select 1 from public.recipes where product_id=p.id and business_id=biz) then raise exception 'Menu item does not have a recipe'; end if;
    total:=total+p.price_idr*qty;
    for r in select i.name,i.stock,i.active,(rc.quantity*qty) needed from public.recipes rc join public.ingredients i on i.id=rc.ingredient_id
      where rc.product_id=p.id and rc.business_id=biz order by i.id for update of i
    loop
      if not r.active then raise exception 'Ingredient unavailable: %',r.name; end if;
      if r.stock<r.needed then raise exception 'Not enough stock: %',r.name; end if;
    end loop;
  end loop;
  insert into public.sales(id,business_id,shift_id,cashier_id,total_idr,payment_method)
    values(sale_id,biz,current_shift,cashier,total,payment);
  for line in select value from jsonb_array_elements(items) loop
    qty:=(line->>'quantity')::integer;
    select * into p from public.products where id=(line->>'product_id')::uuid and business_id=biz and active=true;
    insert into public.sale_items(sale_id,product_id,product_name,unit_price_idr,quantity,line_total_idr)
      values(sale_id,p.id,p.name,p.price_idr,qty,p.price_idr*qty);
    for r in select i.id,rc.quantity*qty needed from public.recipes rc join public.ingredients i on i.id=rc.ingredient_id
      where rc.product_id=p.id and rc.business_id=biz order by i.id for update of i
    loop
      update public.ingredients set stock=stock-r.needed where id=r.id;
      insert into public.inventory_movements(business_id,ingredient_id,user_id,quantity_delta,reason,reference_id)
        values(biz,r.id,cashier,-r.needed,'sale',sale_id);
    end loop;
  end loop;
  insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details)
    values(biz,cashier,'checkout','sales',sale_id::text,jsonb_build_object('total_idr',total,'payment',payment));
  return jsonb_build_object('id',sale_id,'total_idr',total);
end; $$;

create or replace function public.restock_ingredient(ingredient uuid, quantity numeric) returns void
language plpgsql security definer set search_path=public
as $$
declare biz uuid:=public.current_business_id();
begin
  if biz is null or public.current_role()<>'admin' or quantity<=0 then raise exception 'Admin profile and a positive amount required'; end if;
  update public.ingredients set stock=stock+quantity where id=ingredient and business_id=biz and active=true;
  if not found then raise exception 'Ingredient not found'; end if;
  insert into public.inventory_movements(business_id,ingredient_id,user_id,quantity_delta,reason)
    values(biz,ingredient,auth.uid(),quantity,'restock');
end; $$;
create or replace function public.close_shift(shift uuid, cash_count bigint) returns void
language plpgsql security definer set search_path=public
as $$
begin
  if cash_count<0 then raise exception 'Cash count cannot be negative'; end if;
  update public.shifts set closed_at=now(),closing_cash_idr=cash_count
    where id=shift and user_id=auth.uid() and business_id=public.current_business_id() and closed_at is null;
  if not found then raise exception 'Open shift not found'; end if;
end; $$;

alter table public.businesses enable row level security;
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.ingredients enable row level security;
alter table public.recipes enable row level security;
alter table public.shifts enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.expenses enable row level security;
alter table public.customers enable row level security;
alter table public.business_settings enable row level security;
alter table public.audit_logs enable row level security;

create policy "staff read own business" on public.businesses for select to authenticated using(id=public.current_business_id());
create policy "staff read profiles" on public.profiles for select to authenticated
  using(id=auth.uid() or (business_id=public.current_business_id() and public.is_admin()));
create policy "admin manage profiles" on public.profiles for all to authenticated
  using(business_id=public.current_business_id() and public.is_admin())
  with check(business_id=public.current_business_id() and public.is_admin());
create policy "staff read active menu" on public.products for select to authenticated
  using(business_id=public.current_business_id() and active=true);
create policy "admin manage menu" on public.products for all to authenticated
  using(business_id=public.current_business_id() and public.is_admin())
  with check(business_id=public.current_business_id() and public.is_admin());
create policy "staff read stock" on public.ingredients for select to authenticated using(business_id=public.current_business_id());
create policy "admin manage stock" on public.ingredients for all to authenticated
  using(business_id=public.current_business_id() and public.is_admin())
  with check(business_id=public.current_business_id() and public.is_admin());
create policy "staff read recipes" on public.recipes for select to authenticated using(business_id=public.current_business_id());
create policy "admin manage recipes" on public.recipes for all to authenticated
  using(business_id=public.current_business_id() and public.is_admin())
  with check(business_id=public.current_business_id() and public.is_admin());
create policy "staff read shifts" on public.shifts for select to authenticated
  using(business_id=public.current_business_id() and (user_id=auth.uid() or public.is_admin()));
create policy "staff open own shift" on public.shifts for insert to authenticated
  with check(business_id=public.current_business_id() and user_id=auth.uid());
create policy "staff close own shift" on public.shifts for update to authenticated
  using(business_id=public.current_business_id() and (user_id=auth.uid() or public.is_admin()))
  with check(business_id=public.current_business_id() and (user_id=auth.uid() or public.is_admin()));
create policy "staff read sales" on public.sales for select to authenticated
  using(business_id=public.current_business_id() and (cashier_id=auth.uid() or public.is_admin()));
create policy "staff read sale items" on public.sale_items for select to authenticated
  using(exists(select 1 from public.sales s where s.id=sale_id and s.business_id=public.current_business_id() and (s.cashier_id=auth.uid() or public.is_admin())));
create policy "staff read inventory movements" on public.inventory_movements for select to authenticated
  using(business_id=public.current_business_id() and (user_id=auth.uid() or public.is_admin()));
create policy "admin manage inventory movements" on public.inventory_movements for all to authenticated
  using(business_id=public.current_business_id() and public.is_admin())
  with check(business_id=public.current_business_id() and public.is_admin());
create policy "admins manage expenses" on public.expenses for all to authenticated
  using(business_id=public.current_business_id() and public.is_admin())
  with check(business_id=public.current_business_id() and public.is_admin() and created_by=auth.uid());
create policy "staff read customers" on public.customers for select to authenticated using(business_id=public.current_business_id());
create policy "staff manage customers" on public.customers for all to authenticated
  using(business_id=public.current_business_id()) with check(business_id=public.current_business_id());
create policy "staff read settings" on public.business_settings for select to authenticated using(business_id=public.current_business_id());
create policy "admin update settings" on public.business_settings for all to authenticated
  using(business_id=public.current_business_id() and public.is_admin())
  with check(business_id=public.current_business_id() and public.is_admin());
create policy "admins read audit log" on public.audit_logs for select to authenticated
  using(business_id=public.current_business_id() and public.is_admin());

revoke all on function public.checkout_sale(jsonb,text) from public;
grant execute on function public.checkout_sale(jsonb,text) to authenticated;
revoke all on function public.restock_ingredient(uuid,numeric) from public;
grant execute on function public.restock_ingredient(uuid,numeric) to authenticated;
revoke all on function public.close_shift(uuid,bigint) from public;
grant execute on function public.close_shift(uuid,bigint) to authenticated;
grant usage,select on sequence public.audit_logs_id_seq to authenticated;

