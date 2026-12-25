-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor
-- untuk menyiapkan tabel CutiKu (users, leaves, holidays)

create table if not exists public.cutiku_users (
  id text primary key,
  name text not null,
  email text unique not null,
  password text not null,
  role text not null check (role in ('manager', 'member')),
  division text not null default 'Umum',
  created_at timestamptz not null default now()
);

create table if not exists public.cutiku_leaves (
  id text primary key,
  user_id text not null references public.cutiku_users(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  type text not null,
  reason text not null,
  status text not null check (status in ('pending', 'approved', 'rejected')) default 'pending',
  manager_note text default '',
  reviewed_by text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.cutiku_holidays (
  id text primary key,
  date date unique not null,
  name text not null,
  created_at timestamptz not null default now()
);

-- Aktifkan akses public sementara (untuk prototype / internal tim)
grant usage on schema public to anon, authenticated;
grant all on table public.cutiku_users to anon, authenticated;
grant all on table public.cutiku_leaves to anon, authenticated;
grant all on table public.cutiku_holidays to anon, authenticated;

alter table public.cutiku_users enable row level security;
alter table public.cutiku_leaves enable row level security;
alter table public.cutiku_holidays enable row level security;

drop policy if exists "Allow all on cutiku_users" on public.cutiku_users;
drop policy if exists "Allow all on cutiku_leaves" on public.cutiku_leaves;
drop policy if exists "Allow all on cutiku_holidays" on public.cutiku_holidays;

create policy "Allow all on cutiku_users" on public.cutiku_users for all to anon, authenticated using (true) with check (true);
create policy "Allow all on cutiku_leaves" on public.cutiku_leaves for all to anon, authenticated using (true) with check (true);
create policy "Allow all on cutiku_holidays" on public.cutiku_holidays for all to anon, authenticated using (true) with check (true);
