-- Let cashiers record orders without configured stock recipes.
-- Inventory is deducted only for items that have recipes; all writes stay
-- inside this transaction and the checkout RPC remains the only sale path.
alter table public.sales drop constraint if exists sales_payment_method_check;
alter table public.sales add constraint sales_payment_method_check
  check (payment_method in ('Cash', 'QRIS', 'Transfer', 'Bank Transfer', 'Credit/Debit Card'));

create or replace function public.checkout_sale(items jsonb, payment text) returns jsonb
language plpgsql security definer set search_path=public
as $$
declare
  biz uuid := public.current_business_id();
  cashier uuid := auth.uid();
  current_shift uuid;
  sale_id uuid := gen_random_uuid();
  line jsonb;
  p public.products%rowtype;
  r record;
  qty integer;
  total bigint := 0;
  inventory_tracked boolean := true;
begin
  if biz is null or cashier is null then raise exception 'Active staff profile required'; end if;
  if payment not in ('Cash', 'QRIS', 'Transfer', 'Bank Transfer', 'Credit/Debit Card') then
    raise exception 'Invalid payment method';
  end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then raise exception 'Order is empty'; end if;

  select id into current_shift from public.shifts
  where user_id=cashier and business_id=biz and closed_at is null for update;
  if current_shift is null then raise exception 'Start a shift before taking an order'; end if;

  for line in select value from jsonb_array_elements(items) loop
    qty := (line->>'quantity')::integer;
    if qty < 1 or qty > 99 then raise exception 'Invalid item quantity'; end if;
    select * into p from public.products
      where id=(line->>'product_id')::uuid and business_id=biz and active=true;
    if not found then raise exception 'Menu item unavailable'; end if;
    total := total + p.price_idr * qty;

    if exists(select 1 from public.recipes where product_id=p.id and business_id=biz) then
      for r in
        select i.name,i.stock,i.active,(rc.quantity*qty) needed
        from public.recipes rc join public.ingredients i on i.id=rc.ingredient_id
        where rc.product_id=p.id and rc.business_id=biz
        order by i.id for update of i
      loop
        if not r.active then raise exception 'Ingredient unavailable: %',r.name; end if;
        if r.stock < r.needed then raise exception 'Not enough stock: %',r.name; end if;
      end loop;
    else
      inventory_tracked := false;
    end if;
  end loop;

  insert into public.sales(id,business_id,shift_id,cashier_id,total_idr,payment_method)
    values(sale_id,biz,current_shift,cashier,total,payment);

  for line in select value from jsonb_array_elements(items) loop
    qty := (line->>'quantity')::integer;
    select * into p from public.products
      where id=(line->>'product_id')::uuid and business_id=biz and active=true;
    insert into public.sale_items(sale_id,product_id,product_name,unit_price_idr,quantity,line_total_idr)
      values(sale_id,p.id,p.name,p.price_idr,qty,p.price_idr*qty);

    for r in
      select i.id,rc.quantity*qty needed
      from public.recipes rc join public.ingredients i on i.id=rc.ingredient_id
      where rc.product_id=p.id and rc.business_id=biz
      order by i.id for update of i
    loop
      update public.ingredients set stock=stock-r.needed where id=r.id;
      insert into public.inventory_movements(business_id,ingredient_id,user_id,quantity_delta,reason,reference_id)
        values(biz,r.id,cashier,-r.needed,'sale',sale_id);
    end loop;
  end loop;

  insert into public.audit_logs(business_id,actor_id,action,entity,entity_id,details)
    values(biz,cashier,'checkout','sales',sale_id::text,
      jsonb_build_object('total_idr',total,'payment',payment,'inventory_tracked',inventory_tracked));
  return jsonb_build_object('id',sale_id,'total_idr',total,'inventory_tracked',inventory_tracked);
end;
$$;

revoke all on function public.checkout_sale(jsonb,text) from public;
grant execute on function public.checkout_sale(jsonb,text) to authenticated;

