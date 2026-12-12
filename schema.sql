-- SafeConnect – Emergency Coordination System
-- PostgreSQL / Supabase Schema (7 tables + RLS authorization policies)

create extension if not exists "pgcrypto";

-- 1. Users table
create table if not exists public.users (
  user_id uuid primary key default gen_random_uuid(),
  name text not null,
  email text unique not null,
  phone text,
  blood_group text,
  emergency_notes text,
  default_timeout_seconds integer not null default 60,
  created_at timestamptz not null default now()
);

-- 2. Trusted contacts table
create table if not exists public.trusted_contacts (
  contact_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(user_id) on delete cascade,
  name text not null,
  relationship text not null,
  channel text not null, -- Phone number or email
  priority integer not null check (priority >= 1),
  authorized boolean not null default true,
  access_token text unique not null default encode(gen_random_bytes(12), 'hex'),
  created_at timestamptz not null default now()
);

-- 3. Emergency alerts table
create table if not exists public.emergency_alerts (
  alert_id text primary key,
  user_id uuid not null references public.users(user_id) on delete cascade,
  status text not null check (status in ('active', 'acknowledged', 'resolved', 'cancelled')),
  latitude double precision not null,
  longitude double precision not null,
  battery integer check (battery between 0 and 100),
  timeout_seconds integer not null default 60,
  current_tier integer not null default 1,
  peak_tier integer not null default 1,
  escalation_halted boolean not null default false,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- 4. Location updates history
create table if not exists public.location_updates (
  id uuid primary key default gen_random_uuid(),
  alert_id text not null references public.emergency_alerts(alert_id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  accuracy integer,
  recorded_at timestamptz not null default now()
);

-- 5. Battery updates history
create table if not exists public.battery_updates (
  id uuid primary key default gen_random_uuid(),
  alert_id text not null references public.emergency_alerts(alert_id) on delete cascade,
  battery_percentage integer not null check (battery_percentage between 0 and 100),
  charging boolean not null default false,
  recorded_at timestamptz not null default now()
);

-- 6. Responder acknowledgments
create table if not exists public.acknowledgments (
  ack_id uuid primary key default gen_random_uuid(),
  alert_id text not null references public.emergency_alerts(alert_id) on delete cascade,
  contact_id uuid not null references public.trusted_contacts(contact_id) on delete cascade,
  status text not null check (status in ('not_notified', 'waiting', 'acknowledged', 'declined')),
  notified_at timestamptz,
  responded_at timestamptz,
  unique (alert_id, contact_id)
);

-- 7. Escalation logs
create table if not exists public.escalation_logs (
  log_id uuid primary key default gen_random_uuid(),
  alert_id text not null references public.emergency_alerts(alert_id) on delete cascade,
  event_type text not null,
  message text not null,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.users enable row level security;
alter table public.trusted_contacts enable row level security;
alter table public.emergency_alerts enable row level security;
alter table public.location_updates enable row level security;
alter table public.battery_updates enable row level security;
alter table public.acknowledgments enable row level security;
alter table public.escalation_logs enable row level security;

-- Example RLS policy: only owner can manage their profile and contacts
create policy "Users manage own profile" on public.users
  for all using (auth.uid() = user_id);

create policy "Users manage own contacts" on public.trusted_contacts
  for all using (auth.uid() = user_id);

-- Only owner or authorized trusted contacts can read shared location updates
create policy "Authorized location visibility" on public.location_updates
  for select using (
    exists (
      select 1 from public.emergency_alerts ea
      where ea.alert_id = location_updates.alert_id
        and (
          ea.user_id = auth.uid()
          or exists (
            select 1 from public.trusted_contacts tc
            where tc.user_id = ea.user_id and tc.authorized = true
          )
        )
    )
  );
