create table activity_logs(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 type text not null check(type in('like','comment','video','save','follow','unfollow','profile_visit','usage')),
 username text, url text, description text, notes text,
 minutes numeric check(minutes>=0),
 occurred_at timestamptz not null,
 source text not null check(source in('imported','manual','api')),
 dedupe_key text not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,dedupe_key));
create index on activity_logs(user_id,occurred_at desc);
create table import_jobs(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 file_name text not null, total int, imported int, skipped int, failed int,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table activity_logs enable row level security;
alter table import_jobs enable row level security;
create policy own on activity_logs for all using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy own on import_jobs for all using(user_id=auth.uid()) with check(user_id=auth.uid());
