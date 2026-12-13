-- VC STUDIO KULIM: marketer tracking + RM25 commission
-- Run ONCE in Supabase SQL Editor before enabling public booking.
-- Does not delete or rewrite existing bookings. Existing bookings remain unattributed.

begin;

create table if not exists public.marketers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{4,32}$'),
  display_name text not null check (length(trim(display_name)) between 2 and 100),
  email text not null,
  commission_amount integer not null default 25 check (commission_amount = 25),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.marketer_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  marketer_id uuid not null unique references public.marketers(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.studio_bookings
  add column if not exists marketer_id uuid references public.marketers(id) on delete set null,
  add column if not exists marketer_code text,
  add column if not exists deposit_verified_at timestamptz,
  add column if not exists deposit_verified_by uuid;

create table if not exists public.marketer_commissions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.studio_bookings(id) on delete cascade,
  marketer_id uuid not null references public.marketers(id) on delete restrict,
  booking_ref text not null,
  booking_date date not null,
  slot_time time not null,
  concept text not null check (concept in ('A','B')),
  commission_amount integer not null default 25 check (commission_amount = 25),
  status text not null default 'unpaid' check (status in ('unpaid','paid')),
  earned_at timestamptz not null default now(),
  paid_at timestamptz,
  paid_by uuid references auth.users(id) on delete set null
);

create index if not exists marketer_commissions_marketer_idx
  on public.marketer_commissions(marketer_id, earned_at desc);
create index if not exists studio_bookings_marketer_idx
  on public.studio_bookings(marketer_id, created_at desc);

alter table public.marketers enable row level security;
alter table public.marketer_users enable row level security;
alter table public.marketer_commissions enable row level security;

revoke all on public.marketers, public.marketer_users, public.marketer_commissions from anon;
grant select, insert, update on public.marketers to authenticated;
grant select on public.marketer_users to authenticated;
grant select, update on public.marketer_commissions to authenticated;

drop policy if exists marketers_admin_all on public.marketers;
create policy marketers_admin_all on public.marketers
  for all to authenticated
  using (public.is_studio_admin())
  with check (public.is_studio_admin());

drop policy if exists marketers_self_read on public.marketers;
create policy marketers_self_read on public.marketers
  for select to authenticated
  using (exists (
    select 1 from public.marketer_users mu
    where mu.marketer_id = marketers.id and mu.user_id = auth.uid()
  ));

drop policy if exists marketer_users_admin_all on public.marketer_users;
create policy marketer_users_admin_all on public.marketer_users
  for all to authenticated
  using (public.is_studio_admin())
  with check (public.is_studio_admin());

drop policy if exists marketer_users_self_read on public.marketer_users;
create policy marketer_users_self_read on public.marketer_users
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists marketer_commissions_admin_all on public.marketer_commissions;
create policy marketer_commissions_admin_all on public.marketer_commissions
  for all to authenticated
  using (public.is_studio_admin())
  with check (public.is_studio_admin());

drop policy if exists marketer_commissions_self_read on public.marketer_commissions;
create policy marketer_commissions_self_read on public.marketer_commissions
  for select to authenticated
  using (exists (
    select 1 from public.marketer_users mu
    where mu.marketer_id = marketer_commissions.marketer_id
      and mu.user_id = auth.uid()
  ));

-- Admin creates the marketer profile first, creates that person's Auth user in Supabase,
-- then calls this function to connect the Auth email to the marketer code.
create or replace function public.admin_link_marketer_user(p_email text, p_code text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare v_user_id uuid; v_marketer_id uuid;
begin
  if not public.is_studio_admin() then raise exception 'Akses admin diperlukan'; end if;
  if p_email is null or length(trim(p_email)) < 5 then raise exception 'E-mel tidak sah'; end if;
  select u.id into v_user_id from auth.users u
    where lower(u.email) = lower(trim(p_email)) limit 1;
  if v_user_id is null then raise exception 'Akaun Auth belum dibuat. Cipta akaun marketer dalam Supabase Authentication dahulu.'; end if;
  select m.id into v_marketer_id from public.marketers m
    where m.code = upper(trim(p_code)) and m.active = true limit 1;
  if v_marketer_id is null then raise exception 'Kod marketer tidak dijumpai atau tidak aktif'; end if;
  insert into public.marketer_users(user_id, marketer_id)
    values(v_user_id, v_marketer_id);
end;
$$;
revoke all on function public.admin_link_marketer_user(text,text) from public, anon;
grant execute on function public.admin_link_marketer_user(text,text) to authenticated;

create or replace function public.admin_marketer_commission_paid(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.is_studio_admin() then raise exception 'Akses admin diperlukan'; end if;
  update public.marketer_commissions
    set status = 'paid', paid_at = now(), paid_by = auth.uid()
    where id = p_id and status = 'unpaid';
  if not found then raise exception 'Komisen tidak ditemui atau sudah dibayar'; end if;
end;
$$;
revoke all on function public.admin_marketer_commission_paid(uuid) from public, anon;
grant execute on function public.admin_marketer_commission_paid(uuid) to authenticated;

-- Commission is earned only when the admin verifies the RM50 deposit.
create or replace function public.capture_marketer_commission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_amount integer;
begin
  if old.deposit_verified_at is null
     and new.deposit_verified_at is not null
     and new.marketer_id is not null then
    select m.commission_amount into v_amount
      from public.marketers m where m.id = new.marketer_id;
    if v_amount is not null then
      insert into public.marketer_commissions
        (booking_id, marketer_id, booking_ref, booking_date, slot_time, concept, commission_amount)
      values
        (new.id, new.marketer_id, new.booking_ref, new.booking_date, new.slot_time, new.concept, v_amount)
      on conflict (booking_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists studio_booking_marketer_commission on public.studio_bookings;
create trigger studio_booking_marketer_commission
  after update of deposit_verified_at on public.studio_bookings
  for each row execute function public.capture_marketer_commission();

-- Replace the old 7-argument RPC so stale clients cannot create untracked marketer bookings.
drop function if exists public.create_studio_booking(text,date,text,text,text,integer,text);

create function public.create_studio_booking(
  p_concept text,
  p_date date,
  p_time text,
  p_name text,
  p_phone text,
  p_guests integer,
  p_payment text,
  p_marketer_code text
)
returns table(id uuid, booking_ref text, total_amount integer, deposit integer, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.studio_settings%rowtype;
  tm time;
  base integer;
  b public.studio_bookings%rowtype;
  v_marketer_id uuid;
  v_marketer_code text;
begin
  select * into s from public.studio_settings where studio_settings.id = 1;
  if not coalesce(s.booking_open,false) or s.booking_start is null or s.booking_end is null then
    raise exception 'Tempahan belum dibuka';
  end if;
  if p_date < s.booking_start or p_date > s.booking_end
     or p_date < (now() at time zone 'Asia/Kuala_Lumpur')::date then
    raise exception 'Tarikh tidak sah';
  end if;
  if p_concept not in ('A','B') or p_time !~ '^([01][0-9]|2[0-3]):(00|30)$' then
    raise exception 'Konsep/masa tidak sah';
  end if;
  tm := p_time::time;
  if tm < '09:00' or tm > '23:30' then raise exception 'Di luar waktu operasi'; end if;
  if tm >= '19:00' and tm < '20:30' then raise exception 'Rehat malam: booking sambung 8:30 malam'; end if;
  if p_guests not between 1 and 15
     or length(trim(p_name)) < 2 or length(trim(p_name)) > 120
     or p_phone !~ '^[+]?[0-9][0-9 -]{7,17}$'
     or p_payment not in ('QR','Bank Transfer') then
    raise exception 'Maklumat tidak sah';
  end if;

  if p_marketer_code is not null and length(trim(p_marketer_code)) between 4 and 32 then
    select m.id, m.code into v_marketer_id, v_marketer_code
      from public.marketers m
      where m.code = upper(trim(p_marketer_code)) and m.active = true
      limit 1;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_concept || p_date::text || tm::text));
  update public.studio_bookings x set status = 'expired'
    where x.concept = p_concept and x.booking_date = p_date and x.slot_time = tm
      and x.status = 'awaiting_payment' and x.expires_at <= now();

  if exists (
    select 1 from public.studio_bookings x
    where x.concept = p_concept and x.booking_date = p_date and x.slot_time = tm
      and x.status in ('awaiting_payment','pending_review','confirmed')
  ) or exists (
    select 1 from public.blocked_slots z
    where z.concept = p_concept and z.booking_date = p_date and z.slot_time = tm
  ) then raise exception 'Slot penuh'; end if;

  base := case when p_date in (s.raya_first,s.raya_second) then 200 else 150 end;
  insert into public.studio_bookings
    (concept, booking_date, slot_time, customer_name, phone, guests,
     total_amount, payment_method, marketer_id, marketer_code)
  values
    (p_concept, p_date, tm, trim(p_name), trim(p_phone), p_guests,
     base + greatest(0,p_guests-6)*10, p_payment, v_marketer_id, v_marketer_code)
  returning * into b;

  return query select b.id, b.booking_ref, b.total_amount, b.deposit, b.expires_at;
end;
$$;
revoke all on function public.create_studio_booking(text,date,text,text,text,integer,text,text) from public;
grant execute on function public.create_studio_booking(text,date,text,text,text,integer,text,text) to anon, authenticated;

commit;
