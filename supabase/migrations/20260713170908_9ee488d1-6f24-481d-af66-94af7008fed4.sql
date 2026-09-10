
create or replace function public._seed_vault_secret(p_name text, p_value text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid;
begin
  if not public.is_admin(auth.uid()) and current_setting('role', true) <> 'service_role' then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then
    perform vault.create_secret(p_value, p_name);
  else
    perform vault.update_secret(v_id, p_value);
  end if;
end;
$$;

revoke all on function public._seed_vault_secret(text, text) from public, anon, authenticated;
grant execute on function public._seed_vault_secret(text, text) to service_role;
