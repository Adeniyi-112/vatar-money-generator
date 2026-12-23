-- VATAR MONEY GENERATOR database setup
-- Paste this entire file into Supabase Dashboard > SQL Editor > New query, then Run.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  referral_code text not null unique,
  referred_by uuid references public.profiles(id),
  referral_count integer not null default 0 check (referral_count >= 0),
  referral_reward_paid boolean not null default false,
  coin_balance bigint not null default 0 check (coin_balance >= 0),
  last_daily_claim date,
  created_at timestamptz not null default now()
);

create table if not exists public.coin_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null,
  reason text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.coin_transactions enable row level security;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "Users can read own coin transactions" on public.coin_transactions;
create policy "Users can read own coin transactions" on public.coin_transactions for select to authenticated using (auth.uid() = user_id);

create or replace function public.handle_new_vatar_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  new_code text;
  inviter_id uuid;
  updated_count integer;
begin
  new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  if new.raw_user_meta_data->>'referral_code' is not null then
    select id into inviter_id from public.profiles
    where referral_code = upper(new.raw_user_meta_data->>'referral_code') and id <> new.id;
  end if;

  insert into public.profiles(id, username, referral_code, referred_by)
  values (new.id,
    coalesce(nullif(new.raw_user_meta_data->>'username',''), split_part(new.email,'@',1)),
    new_code, inviter_id);

  if inviter_id is not null then
    update public.profiles set referral_count = referral_count + 1
    where id = inviter_id returning referral_count into updated_count;

    if updated_count = 10 then
      update public.profiles set coin_balance = coin_balance + 10000, referral_reward_paid = true
      where id = inviter_id and referral_reward_paid = false;
      if found then
        insert into public.coin_transactions(user_id, amount, reason)
        values (inviter_id, 10000, 'Referral milestone: 10 friends');
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_vatar on auth.users;
create trigger on_auth_user_created_vatar
after insert on auth.users
for each row execute procedure public.handle_new_vatar_user();

create or replace function public.claim_daily_coins()
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  current_balance bigint;
  last_claim date;
begin
  if auth.uid() is null then raise exception 'You must be logged in.'; end if;
  select coin_balance, last_daily_claim into current_balance, last_claim
  from public.profiles where id = auth.uid() for update;
  if not found then raise exception 'Profile not found.'; end if;
  if last_claim = current_date then
    return jsonb_build_object('claimed', false, 'new_balance', current_balance);
  end if;
  update public.profiles
  set coin_balance = coin_balance + 100, last_daily_claim = current_date
  where id = auth.uid() returning coin_balance into current_balance;
  insert into public.coin_transactions(user_id, amount, reason)
  values (auth.uid(), 100, 'Daily login reward');
  return jsonb_build_object('claimed', true, 'new_balance', current_balance);
end;
$$;

revoke all on function public.claim_daily_coins() from public;
grant execute on function public.claim_daily_coins() to authenticated;
grant select on public.profiles to authenticated;
grant select on public.coin_transactions to authenticated;
