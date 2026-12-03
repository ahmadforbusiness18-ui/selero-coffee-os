-- Cashiers may create expenses and read only expenses they entered.
-- Admins retain access to all expenses through the existing admin policy.
grant select, insert on table public.expenses to authenticated;

create policy "staff read own expenses" on public.expenses for select to authenticated
  using (business_id = public.current_business_id() and created_by = auth.uid());

create policy "staff create expenses" on public.expenses for insert to authenticated
  with check (
    business_id = public.current_business_id()
    and created_by = auth.uid()
    and public.current_role() = 'cashier'
  );
