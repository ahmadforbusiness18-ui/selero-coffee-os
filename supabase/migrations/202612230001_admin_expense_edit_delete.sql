-- Allow admins to edit and delete expenses while keeping cashier expense access read/insert only.
grant select, insert, update, delete on table public.expenses to authenticated;

drop policy if exists "admins manage expenses" on public.expenses;
drop policy if exists "admins read expenses" on public.expenses;
drop policy if exists "admins insert expenses" on public.expenses;
drop policy if exists "admins update expenses" on public.expenses;
drop policy if exists "admins delete expenses" on public.expenses;

create policy "admins read expenses" on public.expenses for select to authenticated
  using (business_id = public.current_business_id() and public.is_admin());
create policy "admins insert expenses" on public.expenses for insert to authenticated
  with check (business_id = public.current_business_id() and public.is_admin() and created_by = auth.uid());
create policy "admins update expenses" on public.expenses for update to authenticated
  using (business_id = public.current_business_id() and public.is_admin())
  with check (business_id = public.current_business_id() and public.is_admin());
create policy "admins delete expenses" on public.expenses for delete to authenticated
  using (business_id = public.current_business_id() and public.is_admin());
