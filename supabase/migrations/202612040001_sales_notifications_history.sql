-- Production foundations: retry-safe checkout, sale status, in-app notifications,
-- cashier correction requests, push subscription storage and admin correction RPCs.
-- This migration is additive; it does not delete existing business data.

alter table public.sales add column if not exists status text not null default 'completed';
alter table public.sales add column if not exists idempotency_key uuid;
alter table public.sales drop constraint if exists sales_status_check;
alter table public.sales add constraint sales_status_check check (status in ('completed','cancelled'));
create unique index if not exists sales_checkout_idempotency_idx
  on public.sales (business_id, cashier_id, idempotency_key) where idempotency_key is not null;
create index if not exists sales_business_status_date_idx on public.sales (business_id, status, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('sale','expense','inventory','shift','correction','account','system')),
  title text not null,
  body text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_inbox_idx on public.notifications(recipient_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "admins read notifications" on public.notifications;
create policy "admins read notifications" on public.notifications for select to authenticated
  using (business_id=public.current_business_id() and recipient_id=auth.uid() and public.is_admin());
drop policy if exists "admins mark notifications read" on public.notifications;
create policy "admins mark notifications read" on public.notifications for update to authenticated
  using (business_id=public.current_business_id() and recipient_id=auth.uid() and public.is_admin())
  with check (business_id=public.current_business_id() and recipient_id=auth.uid() and public.is_admin());
grant select on public.notifications to authenticated;
revoke update on public.notifications from authenticated;
create or replace function public.mark_notification_read(p_notification_id uuid)
returns void language plpgsql security definer set search_path=public
as $$
begin
  update public.notifications set read_at=coalesce(read_at,now())
    where id=p_notification_id and business_id=public.current_business_id()
      and recipient_id=auth.uid() and public.is_admin();
  if not found then raise exception 'Notification not found or access denied'; end if;
end; $$;
revoke all on function public.mark_notification_read(uuid) from public;
grant execute on function public.mark_notification_read(uuid) to authenticated;

create table if not exists public.sale_correction_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid references public.sales(id) on delete set null,
  requested_by uuid not null references public.profiles(id),
  reason text not null check (length(trim(reason)) between 3 and 1000),
  details jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists correction_requests_business_created_idx on public.sale_correction_requests(business_id, created_at desc);
alter table public.sale_correction_requests enable row level security;
drop policy if exists "staff request own sale corrections" on public.sale_correction_requests;
create policy "staff request own sale corrections" on public.sale_correction_requests for insert to authenticated
  with check (business_id=public.current_business_id() and requested_by=auth.uid()
    and exists(select 1 from public.profiles p where p.id=auth.uid() and p.active));
drop policy if exists "staff see own correction requests" on public.sale_correction_requests;
create policy "staff see own correction requests" on public.sale_correction_requests for select to authenticated
  using (business_id=public.current_business_id() and (requested_by=auth.uid() or public.is_admin()));
grant select, insert on public.sale_correction_requests to authenticated;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_secret text not null,
  created_at timestamptz not null default now(),
  unique(user_id, endpoint)
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "admins manage own push subscriptions" on public.push_subscriptions;
create policy "admins manage own push subscriptions" on public.push_subscriptions for all to authenticated
  using (business_id=public.current_business_id() and user_id=auth.uid() and public.is_admin())
  with check (business_id=public.current_business_id() and user_id=auth.uid() and public.is_admin());
grant select, insert, update, delete on public.push_subscriptions to authenticated;

create or replace function public.checkout_sale(items jsonb, payment text, request_key uuid)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare
  biz uuid := public.current_business_id();
  cashier uuid := auth.uid();
  current_shift uuid;
  sale_id uuid := gen_random_uuid();
  line jsonb;
  existing_payment text;
  p public.products%rowtype;
  r record;
  qty integer;
  total bigint := 0;
  inventory_tracked boolean := true;
begin
  if biz is null or cashier is null or request_key is null then raise exception 'Active staff and checkout request are required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(biz::text || cashier::text || request_key::text, 0));
  select id,total_idr,payment_method into sale_id,total,existing_payment from public.sales
    where business_id=biz and cashier_id=cashier and idempotency_key=request_key;
  if found then return jsonb_build_object('id',sale_id,'total_idr',total,'payment',existing_payment,'duplicate',true); end if;
  if payment not in ('Cash', 'QRIS', 'Transfer', 'Bank Transfer', 'Credit/Debit Card') then raise exception 'Invalid payment method'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then raise exception 'Order is empty'; end if;
  select id into current_shift from public.shifts where user_id=cashier and business_id=biz and closed_at is null for update;
  if current_shift is null then raise exception 'Start a shift before taking an order'; end if;
  for line in select value from jsonb_array_elements(items) loop
    qty := (line->>'quantity')::integer;
    if qty < 1 or qty > 99 then raise exception 'Invalid item quantity'; end if;
    select * into p from public.products where id=(line->>'product_id')::uuid and business_id=biz and active=true;
    if not found then raise exception 'Menu item unavailable'; end if;
    total := total + p.price_idr * qty;
    if exists(select 1 from public.recipes where product_id=p.id and business_id=biz) then
      for r in select i.name,i.stock,i.active,(rc.quantity*qty) needed from public.recipes rc
        join public.ingredients i on i.id=rc.ingredient_id where rc.product_id=p.id and rc.business_id=biz order by i.id for update of i loop
        if not r.active then raise exception 'Ingredient unavailable: %',r.name; end if;
        if r.stock < r.needed then raise exception 'Not enough stock: %',r.name; end if;
      end loop;
    else inventory_tracked := false; end if;
  end loop;
  insert into public.sales(id,business_id,shift_id,cashier_id,total_idr,payment_method,idempotency_key,status)
    values(sale_id,biz,current_shift,cashier,total,payment,request_key,'completed');
  for line in select value from jsonb_array_elements(items) loop
    qty := (line->>'quantity')::integer;
    select * into p from public.products where id=(line->>'product_id')::uuid and business_id=biz and active=true;
    insert into public.sale_items(sale_id,product_id,product_name,unit_price_idr,quantity,line_total_idr)
      values(sale_id,p.id,p.name,p.price_idr,qty,p.price_idr*qty);
    for r in select i.id,rc.quantity*qty needed from public.recipes rc join public.ingredients i on i.id=rc.ingredient_id
      where rc.product_id=p.id and rc.business_id=biz order by i.id for update of i loop
      update public.ingredients set stock=stock-r.needed where id=r.id;
      insert into public.inventory_movements(business_id,ingredient_id,user_id,quantity_delta,reason,reference_id)
        values(biz,r.id,cashier,-r.needed,'sale',sale_id);
    end loop;
  end loop;
  insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details)
    values(biz,cashier,'checkout','sales',sale_id::text,jsonb_build_object('total_idr',total,'payment',payment,'inventory_tracked',inventory_tracked,'request_key',request_key));
  return jsonb_build_object('id',sale_id,'total_idr',total,'inventory_tracked',inventory_tracked,'duplicate',false);
end; $$;
revoke all on function public.checkout_sale(jsonb,text,uuid) from public;
grant execute on function public.checkout_sale(jsonb,text,uuid) to authenticated;

create or replace function public.admin_set_sale_status(p_sale_id uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path=public
as $$
declare old_row public.sales%rowtype; rec record; factor numeric;
begin
  if not public.is_admin() or p_status not in ('completed','cancelled') or length(trim(coalesce(p_reason,''))) < 3 then
    raise exception 'Admin permission, valid status and reason are required';
  end if;
  select * into old_row from public.sales where id=p_sale_id and business_id=public.current_business_id() for update;
  if not found then raise exception 'Sale not found'; end if;
  if old_row.status=p_status then return; end if;
  factor := case when p_status='cancelled' then 1 else -1 end;
  for rec in select i.id, (r.quantity*si.quantity) quantity from public.sale_items si
    join public.recipes r on r.product_id=si.product_id and r.business_id=old_row.business_id
    join public.ingredients i on i.id=r.ingredient_id where si.sale_id=p_sale_id order by i.id for update of i loop
    update public.ingredients set stock=stock+(factor*rec.quantity) where id=rec.id;
    insert into public.inventory_movements(business_id,ingredient_id,user_id,quantity_delta,reason,reference_id)
      values(old_row.business_id,rec.id,auth.uid(),factor*rec.quantity,'adjustment',p_sale_id);
  end loop;
  update public.sales set status=p_status where id=p_sale_id;
  insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details)
    values(old_row.business_id,auth.uid(),'sale_status_changed','sales',p_sale_id::text,
      jsonb_build_object('before',jsonb_build_object('status',old_row.status,'total_idr',old_row.total_idr,'created_at',old_row.created_at),
        'after',jsonb_build_object('status',p_status,'total_idr',old_row.total_idr,'created_at',old_row.created_at),'reason',trim(p_reason)));
  insert into public.notifications(business_id,recipient_id,category,title,body,payload)
    select old_row.business_id,p.id,'correction',case when p_status='cancelled' then 'Transaksi dibatalkan admin' else 'Transaksi dipulihkan admin' end,
      'Pesanan '||upper(left(p_sale_id::text,8))||' · '||trim(p_reason),jsonb_build_object('sale_id',p_sale_id,'status',p_status)
    from public.profiles p where p.business_id=old_row.business_id and p.role='admin' and p.active;
end; $$;
revoke all on function public.admin_set_sale_status(uuid,text,text) from public;
grant execute on function public.admin_set_sale_status(uuid,text,text) to authenticated;

create or replace function public.admin_edit_sale(
  p_sale_id uuid,p_items jsonb,p_payment_method text,p_created_at timestamptz,p_status text,p_reason text
) returns jsonb language plpgsql security definer set search_path=public
as $$
declare
  old_row public.sales%rowtype;
  line jsonb;
  product public.products%rowtype;
  rec record;
  old_snapshot jsonb;
  new_snapshot jsonb:='[]'::jsonb;
  total_value bigint:=0;
  qty integer;
  unit_price bigint;
  delta numeric;
begin
  if not public.is_admin() or auth.uid() is null then raise exception 'Admin permission required'; end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'At least one sale item is required'; end if;
  if p_payment_method not in ('Cash','QRIS','Transfer','Bank Transfer','Credit/Debit Card') then raise exception 'Invalid payment method'; end if;
  if p_created_at is null or p_created_at>now() or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Date and correction reason are required'; end if;
  if p_status not in ('completed','cancelled') then raise exception 'Invalid sale status'; end if;
  select * into old_row from public.sales where id=p_sale_id and business_id=public.current_business_id() for update;
  if not found then raise exception 'Sale not found'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('product_id',product_id,'product_name',product_name,'quantity',quantity,
    'unit_price_idr',unit_price_idr,'line_total_idr',line_total_idr) order by id),'[]'::jsonb)
    into old_snapshot from public.sale_items where sale_id=p_sale_id;

  -- Restore stock for the old completed version before applying the edited version.
  if old_row.status='completed' then
    for rec in select i.id,(r.quantity*si.quantity) quantity from public.sale_items si
      join public.recipes r on r.product_id=si.product_id and r.business_id=old_row.business_id
      join public.ingredients i on i.id=r.ingredient_id where si.sale_id=p_sale_id order by i.id for update of i loop
      update public.ingredients set stock=stock+rec.quantity where id=rec.id;
      insert into public.inventory_movements(business_id,ingredient_id,user_id,quantity_delta,reason,reference_id)
        values(old_row.business_id,rec.id,auth.uid(),rec.quantity,'adjustment',p_sale_id);
    end loop;
  end if;

  for line in select value from jsonb_array_elements(p_items) loop
    qty:=(line->>'quantity')::integer;
    unit_price:=(line->>'unit_price_idr')::bigint;
    if qty<1 or qty>99 or unit_price<0 then raise exception 'Invalid quantity or price'; end if;
    select * into product from public.products where id=(line->>'product_id')::uuid and business_id=old_row.business_id;
    if not found then raise exception 'Menu item does not belong to this business'; end if;
    total_value:=total_value+(unit_price*qty);
  end loop;

  delete from public.sale_items where sale_id=p_sale_id;
  for line in select value from jsonb_array_elements(p_items) loop
    qty:=(line->>'quantity')::integer; unit_price:=(line->>'unit_price_idr')::bigint;
    select * into product from public.products where id=(line->>'product_id')::uuid and business_id=old_row.business_id;
    insert into public.sale_items(sale_id,product_id,product_name,unit_price_idr,quantity,line_total_idr)
      values(p_sale_id,product.id,product.name,unit_price,qty,unit_price*qty);
    new_snapshot:=new_snapshot||jsonb_build_array(jsonb_build_object('product_id',product.id,'product_name',product.name,
      'quantity',qty,'unit_price_idr',unit_price,'line_total_idr',unit_price*qty));
    if p_status='completed' then
      for rec in select i.id,i.name,i.stock,i.active,(r.quantity*qty) quantity from public.recipes r
        join public.ingredients i on i.id=r.ingredient_id where r.product_id=product.id and r.business_id=old_row.business_id order by i.id for update of i loop
        if not rec.active or rec.stock<rec.quantity then raise exception 'Not enough stock for corrected sale: %',rec.name; end if;
        update public.ingredients set stock=stock-rec.quantity where id=rec.id;
        insert into public.inventory_movements(business_id,ingredient_id,user_id,quantity_delta,reason,reference_id)
          values(old_row.business_id,rec.id,auth.uid(),-rec.quantity,'adjustment',p_sale_id);
      end loop;
    end if;
  end loop;
  update public.sales set total_idr=total_value,payment_method=p_payment_method,created_at=p_created_at,status=p_status where id=p_sale_id;
  insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details)
    values(old_row.business_id,auth.uid(),'sale_corrected','sales',p_sale_id::text,
      jsonb_build_object('before',jsonb_build_object('items',old_snapshot,'total_idr',old_row.total_idr,'payment_method',old_row.payment_method,'created_at',old_row.created_at,'status',old_row.status),
        'after',jsonb_build_object('items',new_snapshot,'total_idr',total_value,'payment_method',p_payment_method,'created_at',p_created_at,'status',p_status),
        'reason',trim(p_reason)));
  insert into public.notifications(business_id,recipient_id,category,title,body,payload)
    select old_row.business_id,p.id,'correction','Transaksi diperbarui admin',
      'Pesanan '||upper(left(p_sale_id::text,8))||' · '||trim(p_reason),jsonb_build_object('sale_id',p_sale_id,'status',p_status)
    from public.profiles p where p.business_id=old_row.business_id and p.role='admin' and p.active;
  return jsonb_build_object('sale_id',p_sale_id,'total_idr',total_value,'status',p_status);
end; $$;
revoke all on function public.admin_edit_sale(uuid,jsonb,text,timestamptz,text,text) from public;
grant execute on function public.admin_edit_sale(uuid,jsonb,text,timestamptz,text,text) to authenticated;

create or replace function public.create_sale_correction_request(p_sale_id uuid, p_reason text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare req_id uuid; b uuid:=public.current_business_id();
begin
  if auth.uid() is null or b is null or length(trim(coalesce(p_reason,''))) < 3 then raise exception 'A correction reason is required'; end if;
  if not exists(select 1 from public.sales where id=p_sale_id and business_id=b and cashier_id=auth.uid()) then raise exception 'Sale is unavailable'; end if;
  insert into public.sale_correction_requests(business_id,sale_id,requested_by,reason)
    values(b,p_sale_id,auth.uid(),trim(p_reason)) returning id into req_id;
  insert into public.notifications(business_id,recipient_id,category,title,body,payload)
    select b,p.id,'correction','Permintaan koreksi transaksi',trim(p_reason),jsonb_build_object('request_id',req_id,'sale_id',p_sale_id)
    from public.profiles p where p.business_id=b and p.role='admin' and p.active;
  return req_id;
end; $$;
revoke all on function public.create_sale_correction_request(uuid,text) from public;
grant execute on function public.create_sale_correction_request(uuid,text) to authenticated;

create or replace function public.notify_business_admins(p_category text,p_title text,p_body text,p_payload jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path=public
as $$
declare b uuid:=public.current_business_id();
begin
  if b is null or auth.uid() is null then raise exception 'Authenticated business staff required'; end if;
  if p_category not in ('sale','expense','inventory','shift','correction','account','system') then raise exception 'Invalid notification category'; end if;
  insert into public.notifications(business_id,recipient_id,category,title,body,payload)
    select b,p.id,p_category,left(p_title,120),left(p_body,1000),coalesce(p_payload,'{}'::jsonb)
    from public.profiles p where p.business_id=b and p.role='admin' and p.active;
end; $$;
revoke all on function public.notify_business_admins(text,text,text,jsonb) from public;
grant execute on function public.notify_business_admins(text,text,text,jsonb) to authenticated;

create or replace function public.notify_admins_on_business_event()
returns trigger language plpgsql security definer set search_path=public
as $$
declare b uuid; category_value text; title_value text; body_value text; payload_value jsonb:='{}'::jsonb;
begin
  if tg_table_name='sales' then
    b:=new.business_id; category_value:='sale'; title_value:='Pesanan baru diterima';
    body_value:='Pesanan '||upper(left(new.id::text,8))||' · '||new.total_idr::text||' IDR · '||new.payment_method;
    payload_value:=jsonb_build_object('sale_id',new.id,'total_idr',new.total_idr,'payment',new.payment_method);
  elsif tg_table_name='expenses' then
    b:=new.business_id; category_value:='expense'; title_value:='Pengeluaran dicatat';
    body_value:=new.title||' · '||new.amount_idr::text||' IDR';
    payload_value:=jsonb_build_object('expense_id',new.id,'amount_idr',new.amount_idr,'category',new.category);
  elsif tg_table_name='shifts' then
    if old.closed_at is not null or new.closed_at is null then return new; end if;
    b:=new.business_id; category_value:='shift'; title_value:='Shift ditutup';
    body_value:='Shift ditutup pada '||to_char(new.closed_at at time zone 'Asia/Jayapura','HH24:MI')||' WIT';
    payload_value:=jsonb_build_object('shift_id',new.id,'user_id',new.user_id);
  else
    if old.stock<=old.low_stock or new.stock>new.low_stock then return new; end if;
    b:=new.business_id; category_value:='inventory'; title_value:='Stok bahan menipis';
    body_value:=new.name||' · tersisa '||new.stock::text||' '||new.unit;
    payload_value:=jsonb_build_object('ingredient_id',new.id,'stock',new.stock,'unit',new.unit,'low_stock',new.low_stock);
  end if;
  insert into public.notifications(business_id,recipient_id,category,title,body,payload)
    select b,p.id,category_value,title_value,body_value,payload_value from public.profiles p
    where p.business_id=b and p.role='admin' and p.active;
  return new;
end; $$;
drop trigger if exists sales_admin_notification on public.sales;
create trigger sales_admin_notification after insert on public.sales for each row execute function public.notify_admins_on_business_event();
drop trigger if exists expenses_admin_notification on public.expenses;
create trigger expenses_admin_notification after insert on public.expenses for each row execute function public.notify_admins_on_business_event();
drop trigger if exists shifts_admin_notification on public.shifts;
create trigger shifts_admin_notification after update of closed_at on public.shifts for each row execute function public.notify_admins_on_business_event();
drop trigger if exists ingredients_low_stock_notification on public.ingredients;
create trigger ingredients_low_stock_notification after update of stock on public.ingredients for each row execute function public.notify_admins_on_business_event();

-- Enable Supabase Realtime for dashboards and the admin inbox when not already present.
do $$ begin
  alter publication supabase_realtime add table public.sales;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; when undefined_object then null; end $$;

