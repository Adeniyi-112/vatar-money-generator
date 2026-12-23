-- VATAR MONEY GENERATOR: run this entire script in Supabase SQL Editor.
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
returns trigger language plpgsql security definer set search_path=public
as $$
declare code text; inviter uuid;
begin
 code := upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
 if new.raw_user_meta_data->>'referral_code' is not null then
  select id into inviter from public.profiles where referral_code=upper(new.raw_user_meta_data->>'referral_code') and id<>new.id;
 end if;
 insert into public.profiles(id,username,referral_code,referred_by)
 values(new.id,coalesce(nullif(new.raw_user_meta_data->>'username',''),split_part(new.email,'@',1)),code,inviter);
 return new;
end; $$;
drop trigger if exists on_auth_user_created_vatar on auth.users;
create trigger on_auth_user_created_vatar after insert on auth.users
for each row execute procedure public.handle_new_vatar_user();

-- Referral counts and rewards are issued only after the invited account verifies its email.
create or replace function public.reward_verified_vatar_referral()
returns trigger language plpgsql security definer set search_path=public
as $$
declare inviter uuid; new_count integer;
begin
 if old.email_confirmed_at is null and new.email_confirmed_at is not null then
  select referred_by into inviter from public.profiles where id=new.id;
  if inviter is not null then
   update public.profiles set referral_count=referral_count+1 where id=inviter returning referral_count into new_count;
   if new_count >= 10 then
    update public.profiles set coin_balance=coin_balance+10000,referral_reward_paid=true
    where id=inviter and referral_reward_paid=false;
    if found then
     insert into public.coin_transactions(user_id,amount,reason) values(inviter,10000,'Referral milestone: 10 verified friends');
    end if;
   end if;
  end if;
 end if;
 return new;
end; $$;
drop trigger if exists on_vatar_email_verified on auth.users;
create trigger on_vatar_email_verified after update of email_confirmed_at on auth.users
for each row execute procedure public.reward_verified_vatar_referral();

create or replace function public.claim_daily_coins()
returns jsonb language plpgsql security definer set search_path=public
as $$
declare balance_now bigint; claimed_date date;
begin
 if auth.uid() is null then raise exception 'You must be logged in.'; end if;
 select coin_balance,last_daily_claim into balance_now,claimed_date
 from public.profiles where id=auth.uid() for update;
 if not found then raise exception 'Profile not found.'; end if;
 if claimed_date=current_date then return jsonb_build_object('claimed',false,'new_balance',balance_now); end if;
 update public.profiles set coin_balance=coin_balance+100,last_daily_claim=current_date
 where id=auth.uid() returning coin_balance into balance_now;
 insert into public.coin_transactions(user_id,amount,reason) values(auth.uid(),100,'Daily login reward');
 return jsonb_build_object('claimed',true,'new_balance',balance_now);
end; $$;
revoke all on function public.claim_daily_coins() from public;
grant execute on function public.claim_daily_coins() to authenticated;
grant select on public.profiles to authenticated;
grant select on public.coin_transactions to authenticated;


-- Withdrawal request history. These records do NOT trigger transfers or deduct wallet coins.
create table if not exists public.withdrawal_requests (
 id bigint generated always as identity primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 lagos_life_username text not null check (lagos_life_username ~ '^[A-Za-z0-9_.-]{3,30}$'),
 package_coins integer not null check (package_coins in (500,1000,2000,5000)),
 proposed_reward text not null check (proposed_reward in ('500 billion','1.5 trillion','20 trillion','100 trillion')),
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 created_at timestamptz not null default now()
);
alter table public.withdrawal_requests enable row level security;
drop policy if exists "Users can view own withdrawal requests" on public.withdrawal_requests;
create policy "Users can view own withdrawal requests" on public.withdrawal_requests
 for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users can create own pending withdrawal requests" on public.withdrawal_requests;
create policy "Users can create own pending withdrawal requests" on public.withdrawal_requests
 for insert to authenticated with check (auth.uid() = user_id and status = 'pending');
grant select, insert on public.withdrawal_requests to authenticated;
