-- Resume Tailor production schema. Safe to re-run for an existing installation.
create extension if not exists pgcrypto;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  amount_paise integer not null check (amount_paise = 58882),
  status text not null default 'created' check (status in ('created','paid','failed','refunded')),
  api_budget_paise integer not null default 24950,
  api_spent_paise integer not null default 0,
  api_reserved_paise integer not null default 0,
  resume_generations_used integer not null default 0,
  resume_generations_reserved integer not null default 0,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.payments add column if not exists resume_generations_used integer not null default 0;
alter table public.payments add column if not exists resume_generations_reserved integer not null default 0;
alter table public.payments enable row level security;
drop policy if exists "Users read own payments" on public.payments;
drop policy if exists "Users create own payment orders" on public.payments;
drop policy if exists "Users update own payment orders" on public.payments;
create policy "Users read own payments" on public.payments for select to authenticated using (auth.uid() = user_id);
-- Payment writes are server-only through the service-role client and verified webhook.

create table if not exists public.api_usage (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  operation text not null,
  input_tokens integer not null,
  output_tokens integer not null,
  cost_paise integer not null,
  created_at timestamptz not null default now()
);
alter table public.api_usage enable row level security;
drop policy if exists "Users read own usage" on public.api_usage;
create policy "Users read own usage" on public.api_usage for select to authenticated using (auth.uid() = user_id);

create table if not exists public.tailored_resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null,
  storage_path text not null unique,
  company text,
  role text,
  resume_json jsonb not null,
  approval_id uuid not null,
  created_at timestamptz not null default now()
);
create unique index if not exists tailored_resumes_user_approval_unique on public.tailored_resumes(user_id, approval_id);
-- Preserve prior generated-resume usage when upgrading the earlier MVP.
update public.payments p
set resume_generations_used = least(70, coalesce((
  select count(*) from public.tailored_resumes r
  where r.user_id = p.user_id and (p.paid_at is null or r.created_at >= p.paid_at)
), 0))
where p.status = 'paid' and p.resume_generations_used = 0;
alter table public.tailored_resumes enable row level security;
drop policy if exists "Users read own tailored resumes" on public.tailored_resumes;
drop policy if exists "Users insert own tailored resumes" on public.tailored_resumes;
drop policy if exists "Users delete own tailored resumes" on public.tailored_resumes;
create policy "Users read own tailored resumes" on public.tailored_resumes for select to authenticated using (auth.uid() = user_id);
create policy "Users insert own tailored resumes" on public.tailored_resumes for insert to authenticated with check (auth.uid() = user_id);
create policy "Users delete own tailored resumes" on public.tailored_resumes for delete to authenticated using (auth.uid() = user_id);

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('tailored-resumes', 'tailored-resumes', false, 10485760, array['application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;
drop policy if exists "Users upload own tailored resumes" on storage.objects;
drop policy if exists "Users read own tailored resumes" on storage.objects;
drop policy if exists "Users delete own tailored resumes" on storage.objects;
create policy "Users upload own tailored resumes" on storage.objects for insert to authenticated
with check (bucket_id = 'tailored-resumes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users read own tailored resumes" on storage.objects for select to authenticated
using (bucket_id = 'tailored-resumes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete own tailored resumes" on storage.objects for delete to authenticated
using (bucket_id = 'tailored-resumes' and (storage.foldername(name))[1] = auth.uid()::text);

-- Remove the earlier MVP RPC signatures before creating the server-only versions.
drop function if exists public.reserve_ai_budget(uuid, integer);
drop function if exists public.settle_ai_budget(uuid, integer, integer, text, integer, integer);
drop function if exists public.release_ai_budget(uuid, integer);

-- API spend and generation controls are callable only by the server-side service role.
-- Never grant these functions to authenticated clients: they could otherwise alter counters.
create or replace function public.reserve_ai_budget(p_payment_id uuid, p_user_id uuid, p_reserve_paise integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare changed integer;
begin
  if p_reserve_paise <= 0 then return false; end if;
  update public.payments
  set api_reserved_paise = api_reserved_paise + p_reserve_paise
  where id = p_payment_id and user_id = p_user_id and status = 'paid'
    and api_spent_paise + api_reserved_paise + p_reserve_paise <= api_budget_paise;
  get diagnostics changed = row_count;
  return changed = 1;
end; $$;

create or replace function public.settle_ai_budget(
  p_payment_id uuid, p_user_id uuid, p_reserved_paise integer, p_actual_paise integer,
  p_operation text, p_input_tokens integer, p_output_tokens integer
) returns boolean language plpgsql security definer set search_path = public as $$
declare changed integer;
begin
  update public.payments
  set api_reserved_paise = greatest(0, api_reserved_paise - greatest(0, p_reserved_paise)),
      api_spent_paise = api_spent_paise + greatest(0, p_actual_paise)
  where id = p_payment_id and user_id = p_user_id and status = 'paid';
  get diagnostics changed = row_count;
  if changed <> 1 then return false; end if;
  insert into public.api_usage(payment_id, user_id, operation, input_tokens, output_tokens, cost_paise)
  values (p_payment_id, p_user_id, p_operation, greatest(0, p_input_tokens), greatest(0, p_output_tokens), greatest(0, p_actual_paise));
  return true;
end; $$;

create or replace function public.release_ai_budget(p_payment_id uuid, p_user_id uuid, p_reserved_paise integer)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.payments set api_reserved_paise = greatest(0, api_reserved_paise - greatest(0, p_reserved_paise))
  where id = p_payment_id and user_id = p_user_id;
  return found;
end; $$;

create or replace function public.reserve_resume_generation(p_payment_id uuid, p_user_id uuid, p_generation_limit integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare changed integer;
begin
  update public.payments
  set resume_generations_reserved = resume_generations_reserved + 1
  where id = p_payment_id and user_id = p_user_id and status = 'paid'
    and resume_generations_used + resume_generations_reserved < p_generation_limit;
  get diagnostics changed = row_count;
  return changed = 1;
end; $$;

create or replace function public.commit_resume_generation(p_payment_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare changed integer;
begin
  update public.payments
  set resume_generations_reserved = greatest(0, resume_generations_reserved - 1),
      resume_generations_used = resume_generations_used + 1
  where id = p_payment_id and user_id = p_user_id and status = 'paid' and resume_generations_reserved > 0;
  get diagnostics changed = row_count;
  return changed = 1;
end; $$;

create or replace function public.release_resume_generation(p_payment_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.payments
  set resume_generations_reserved = greatest(0, resume_generations_reserved - 1)
  where id = p_payment_id and user_id = p_user_id and resume_generations_reserved > 0;
  return found;
end; $$;

revoke all on function public.reserve_ai_budget(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.settle_ai_budget(uuid, uuid, integer, integer, text, integer, integer) from public, anon, authenticated;
revoke all on function public.release_ai_budget(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.reserve_resume_generation(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.commit_resume_generation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_resume_generation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_ai_budget(uuid, uuid, integer) to service_role;
grant execute on function public.settle_ai_budget(uuid, uuid, integer, integer, text, integer, integer) to service_role;
grant execute on function public.release_ai_budget(uuid, uuid, integer) to service_role;
grant execute on function public.reserve_resume_generation(uuid, uuid, integer) to service_role;
grant execute on function public.commit_resume_generation(uuid, uuid) to service_role;
grant execute on function public.release_resume_generation(uuid, uuid) to service_role;
