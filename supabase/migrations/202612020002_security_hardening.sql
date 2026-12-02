-- Keep recipe and inventory references inside the owning business.
alter table public.profiles
  add constraint profiles_business_id_id_unique unique (business_id, id);
alter table public.products
  add constraint products_business_id_id_unique unique (business_id, id);
alter table public.ingredients
  add constraint ingredients_business_id_id_unique unique (business_id, id);

alter table public.recipes
  add constraint recipes_product_business_fk
    foreign key (business_id, product_id) references public.products(business_id, id) on delete cascade,
  add constraint recipes_ingredient_business_fk
    foreign key (business_id, ingredient_id) references public.ingredients(business_id, id) on delete restrict;

alter table public.inventory_movements
  add constraint inventory_movements_ingredient_business_fk
    foreign key (business_id, ingredient_id) references public.ingredients(business_id, id) on delete restrict,
  add constraint inventory_movements_user_business_fk
    foreign key (business_id, user_id) references public.profiles(business_id, id) on delete restrict;

-- Shift writes go through RPCs so a cashier cannot forge or rewrite shift times/cash.
drop policy if exists "staff open own shift" on public.shifts;
drop policy if exists "staff close own shift" on public.shifts;
revoke insert, update, delete on public.shifts from anon, authenticated;
grant select on public.shifts to authenticated;

create or replace function public.open_shift(opening_cash bigint default 0) returns uuid
language plpgsql security definer set search_path=public
as $$
declare
  biz uuid := public.current_business_id();
  cashier uuid := auth.uid();
  new_shift uuid := gen_random_uuid();
begin
  if biz is null or cashier is null or public.current_role() not in ('admin','cashier') then
    raise exception 'Active staff profile required';
  end if;
  if opening_cash < 0 then raise exception 'Opening cash cannot be negative'; end if;
  insert into public.shifts(id,business_id,user_id,opening_cash_idr)
    values(new_shift,biz,cashier,opening_cash);
  return new_shift;
end;
$$;

create or replace function public.close_shift(shift uuid, cash_count bigint) returns void
language plpgsql security definer set search_path=public
as $$
begin
  if auth.uid() is null or public.current_business_id() is null then
    raise exception 'Active staff profile required';
  end if;
  if cash_count < 0 then raise exception 'Cash count cannot be negative'; end if;
  update public.shifts set closed_at=now(),closing_cash_idr=cash_count
    where id=shift and user_id=auth.uid()
      and business_id=public.current_business_id() and closed_at is null;
  if not found then raise exception 'Open shift not found'; end if;
end;
$$;

revoke all on function public.open_shift(bigint) from public;
grant execute on function public.open_shift(bigint) to authenticated;
revoke all on function public.close_shift(uuid,bigint) from public;
grant execute on function public.close_shift(uuid,bigint) to authenticated;

-- Customer phone numbers and loyalty balances are admin-only until cashier
-- lookup and reward operations are implemented through narrowly scoped RPCs.
drop policy if exists "staff read customers" on public.customers;
drop policy if exists "staff manage customers" on public.customers;
create policy "admins manage customers" on public.customers for all to authenticated
  using (business_id=public.current_business_id() and public.is_admin())
  with check (business_id=public.current_business_id() and public.is_admin());

