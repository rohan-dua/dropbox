create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  lock table public.users in exclusive mode;

  if (select count(*) from public.users) >= 100 then
    raise exception 'Application user limit reached';
  end if;

  insert into public.users (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;
