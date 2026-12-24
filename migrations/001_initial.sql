create table if not exists public.users (
  id uuid primary key,
  email text not null,
  name text,
  storage_used bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.files (
  id uuid primary key,
  owner_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  mime_type text,
  size_bytes bigint not null,
  object_key text not null unique,
  fingerprint text,
  status text not null default 'uploading'
    check (status in ('uploading', 'uploaded', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists files_owner_created_idx
  on public.files(owner_id, created_at desc);

create table if not exists public.shared_files (
  file_id uuid not null references public.files(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  permission text not null default 'viewer'
    check (permission in ('viewer')),
  created_at timestamptz not null default now(),
  primary key (file_id, user_id)
);

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_auth_user();
