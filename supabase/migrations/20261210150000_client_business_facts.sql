-- Any teammate fills in or changes a client's business facts on its Profile. A save sends the
-- version it read, one higher, and changes nothing once someone else has saved first. Every change
-- to a client marks who made it, and when.
create policy "Teammates edit every client"
  on public.clients for update to authenticated
  using (public.my_role() is not null)
  with check (public.my_role() is not null);

grant update (business_name, phone, email, website, address, version) on public.clients to authenticated;

-- Whoever changes a client is its last editor, now. A change made past row level security, as a
-- test sets its world up, keeps the editor it names.
create function public.mark_client_edited() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      new.edited_at := now();
      new.edited_by := coalesce((select auth.uid()), new.edited_by);
      return new;
    end
  $$;

revoke all on function public.mark_client_edited() from public, anon, authenticated;

create trigger mark_client_edited
  before update on public.clients
  for each row execute function public.mark_client_edited();
