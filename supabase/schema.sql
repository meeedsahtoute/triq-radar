-- TriqRadar Supabase PostgreSQL Schema
-- Idempotent migration script: safe to run multiple times in Supabase SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('mobile_radar', 'checkpoint', 'traffic', 'hazard')),
  lat double precision not null,
  lng double precision not null,
  label text not null,
  note text,
  speed_limit integer,
  source text not null default 'web' check (source in ('web', 'telegram')),
  confirmations integer not null default 1,
  gone_votes integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_reports_expires_at
  on public.reports (expires_at);

create index if not exists idx_reports_lat_lng
  on public.reports (lat, lng);

alter table public.reports enable row level security;

drop policy if exists "Public read active reports" on public.reports;
create policy "Public read active reports"
  on public.reports
  for select
  to anon, authenticated
  using (expires_at > now() and gone_votes < 3);

do $$
begin
  alter publication supabase_realtime add table public.reports;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
