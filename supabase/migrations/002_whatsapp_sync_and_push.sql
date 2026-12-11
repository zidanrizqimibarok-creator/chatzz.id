-- Lumo v1.6.2 — WhatsApp-Grade Cloud Sync (Google Account), Offline Delivery Queue & FCM/Web Push Tokens
-- Jalankan skrip ini di Supabase Dashboard -> SQL Editor setelah 001_profiles_rls.sql

-- 1. Kontak Pengguna (Sinkron otomatis dengan akun Google agar tidak hilang saat ganti HP / buka Web)
create table if not exists public.user_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_pin text not null,
  contact_pin text not null,
  contact_name text not null,
  custom_nickname text default '',
  avatar_url text,
  is_pinned boolean not null default false,
  is_muted boolean not null default false,
  is_archived boolean not null default false,
  is_blocked boolean not null default false,
  last_activity bigint not null default 0,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (owner_id, contact_pin)
);

create index if not exists idx_user_contacts_owner on public.user_contacts (owner_id);
alter table public.user_contacts enable row level security;

drop policy if exists "user_contacts_own_all" on public.user_contacts;
create policy "user_contacts_own_all"
  on public.user_contacts
  for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 2. Grup Pengguna (Sinkron otomatis antar Web & APK)
create table if not exists public.user_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  group_id text not null,
  name text not null,
  members jsonb not null default '[]'::jsonb,
  created_by text not null,
  avatar_url text,
  is_muted boolean not null default false,
  created_at_ms bigint not null default 0,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (owner_id, group_id)
);

create index if not exists idx_user_groups_owner on public.user_groups (owner_id);
alter table public.user_groups enable row level security;

drop policy if exists "user_groups_own_all" on public.user_groups;
create policy "user_groups_own_all"
  on public.user_groups
  for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 3. Riwayat Chat Cloud (Backup otomatis riwayat pesan 1-on-1 & Grup per akun Google)
create table if not exists public.cloud_messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  msg_uid text not null,
  conversation_key text not null,
  sender_pin text not null,
  recipient_pin text,
  group_id text,
  msg_timestamp bigint not null,
  payload jsonb not null,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (owner_id, conversation_key, msg_uid)
);

create index if not exists idx_cloud_messages_owner_conv
  on public.cloud_messages (owner_id, conversation_key, msg_timestamp desc);
alter table public.cloud_messages enable row level security;

drop policy if exists "cloud_messages_own_all" on public.cloud_messages;
create policy "cloud_messages_own_all"
  on public.cloud_messages
  for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 4. Antrean Pesan & Panggilan Offline (Terkirim otomatis saat penerima kembali online / memicu FCM Push)
create table if not exists public.pending_deliveries (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_pin text not null,
  recipient_pin text not null,
  event_type text not null,
  payload jsonb not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_pending_deliveries_recipient
  on public.pending_deliveries (recipient_pin, created_at asc);
alter table public.pending_deliveries enable row level security;

drop policy if exists "pending_deliveries_insert_sender" on public.pending_deliveries;
create policy "pending_deliveries_insert_sender"
  on public.pending_deliveries
  for insert
  to authenticated
  with check (auth.uid() = sender_id);

drop policy if exists "pending_deliveries_select_recipient" on public.pending_deliveries;
create policy "pending_deliveries_select_recipient"
  on public.pending_deliveries
  for select
  to authenticated
  using (
    auth.uid() = sender_id
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.lumo_pin = recipient_pin
    )
  );

drop policy if exists "pending_deliveries_delete_recipient" on public.pending_deliveries;
create policy "pending_deliveries_delete_recipient"
  on public.pending_deliveries
  for delete
  to authenticated
  using (
    auth.uid() = sender_id
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.lumo_pin = recipient_pin
    )
  );

-- 5. Token Push Notifikasi (FCM Android & Web Push per perangkat)
create table if not exists public.device_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lumo_pin text not null,
  device_id text not null,
  platform text not null check (platform in ('android_fcm', 'web_push', 'web_fcm')),
  token text not null,
  subscription jsonb,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, device_id, platform)
);

create index if not exists idx_device_push_tokens_pin on public.device_push_tokens (lumo_pin);
alter table public.device_push_tokens enable row level security;

drop policy if exists "device_push_tokens_own_all" on public.device_push_tokens;
create policy "device_push_tokens_own_all"
  on public.device_push_tokens
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Aktifkan Supabase Realtime untuk antrean pesan & panggilan masuk
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pending_deliveries'
  ) then
    alter publication supabase_realtime add table public.pending_deliveries;
  end if;
exception when others then
  null;
end $$;
