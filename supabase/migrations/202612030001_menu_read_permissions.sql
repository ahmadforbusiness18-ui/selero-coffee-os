-- Staff menu reads must pass both table privileges and the existing RLS policies.
-- Do not grant access unless the expected row-level policies are enabled.
do $$
declare
  item record;
  rls_enabled boolean;
  policy_exists boolean;
  admin_policy_exists boolean;
begin
  for item in
    select * from (values
      ('products', 'staff read active menu'),
      ('ingredients', 'staff read stock'),
      ('recipes', 'staff read recipes')
    ) as required(table_name, policy_name)
  loop
    select c.relrowsecurity into rls_enabled
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = item.table_name;

    select exists (
      select 1
      from pg_policies p
      where p.schemaname = 'public'
        and p.tablename = item.table_name
        and p.policyname = item.policy_name
        and p.cmd in ('SELECT', 'ALL')
        and 'authenticated' = any(p.roles)
    ) into policy_exists;

    select exists (
      select 1
      from pg_policies p
      where p.schemaname = 'public'
        and p.tablename = item.table_name
        and p.cmd = 'ALL'
        and 'authenticated' = any(p.roles)
        and coalesce(p.qual, '') like '%is_admin%'
    ) into admin_policy_exists;

    if coalesce(rls_enabled, false) and policy_exists then
      if item.table_name = 'products' then
        execute 'grant select on table public.products to authenticated';
      elsif admin_policy_exists then
        execute format('grant select, insert, update, delete on table public.%I to authenticated', item.table_name);
      else
        raise exception 'Expected admin-only RLS policy is missing on public.%; no write grant applied', item.table_name;
      end if;
    else
      raise exception 'Expected RLS protection is missing on public.%; no read grant applied', item.table_name;
    end if;
  end loop;
end $$;

