-- Supabase Auth assigns the reviewer flag through admin-only app metadata.
-- Preserve the existing shared-portal defaults for ordinary signups.
create or replace function portal_private.prepare_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.raw_app_meta_data -> 'eod_proposal_reviewer' = 'true'::jsonb then
    new.role := 'authenticated';
  elsif coalesce(nullif(new.role, ''), 'authenticated') = 'authenticated'
    and new.raw_app_meta_data ->> 'account_kind' is distinct from 'business_organization_page'
    and exists (select 1 from public.portal_auth_settings where id and enabled) then
    new.role := 'eod_portal';
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}') || '{"account_type":"shared_account"}'::jsonb;
  end if;
  return new;
end;
$$;

-- Run after the standard signup/profile mirror triggers. The reviewer gets
-- ordinary member reads, a private profile, and no administrator privileges.
create function portal_private.prepare_proposal_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
  set display_name = 'Proposal Reviewer',
      email_verified = true,
      admin_verified = true,
      verification_status = 'verified',
      is_approved = true,
      must_complete_onboarding = false,
      nav_helper_seen = true,
      privacy_show_online = false,
      privacy_discoverable = false,
      privacy_who_can_request = 'nobody',
      privacy_wall_posts = 'private',
      privacy_wall_photos = 'private'
  where user_id = new.id;

  if not found then
    raise exception 'Proposal reviewer profile was not created';
  end if;

  return new;
end;
$$;

create trigger zz_prepare_proposal_profile
after insert on auth.users
for each row when (new.raw_app_meta_data -> 'eod_proposal_reviewer' = 'true'::jsonb)
execute function portal_private.prepare_proposal_profile();

-- Keep the shared credentials under admin control even if the reviewer goes
-- directly to the Auth API. Auth bookkeeping and administrative bans can proceed.
create function portal_private.guard_proposal_credentials() returns trigger
language plpgsql set search_path = '' as $$
begin
  if session_user = 'supabase_auth_admin'
    and (new.email, new.phone, new.encrypted_password, new.raw_user_meta_data, new.role)
        is distinct from
        (old.email, old.phone, old.encrypted_password, old.raw_user_meta_data, old.role) then
    raise exception 'Proposal credentials are managed by EOD-HUB' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger guard_proposal_credentials
before update on auth.users
for each row when (old.raw_app_meta_data -> 'eod_proposal_reviewer' = 'true'::jsonb)
execute function portal_private.guard_proposal_credentials();

revoke all on function portal_private.prepare_proposal_profile(), portal_private.guard_proposal_credentials() from public;

-- Preserve the installed portal hook, including its stale-token and ban check.
-- PostgREST starts reads (including stable read RPCs) in read-only transactions.
create or replace function public.portal_check_data_request() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.jwt() ->> 'role' = 'authenticated' and not public.portal_current_hub_identity() then
    raise exception 'Hub access is not active. Refresh your sign-in.' using errcode = '42501';
  end if;
  if auth.jwt() -> 'app_metadata' -> 'eod_proposal_reviewer' = 'true'::jsonb
    and current_setting('transaction_read_only', true) is distinct from 'on' then
    raise exception 'Proposal access is read-only.' using errcode = '42501';
  end if;
end;
$$;

-- Storage uses RLS directly and does not pass through the PostgREST hook.
create policy proposal_reviewer_no_storage_insert on storage.objects
as restrictive for insert to authenticated
with check ((select auth.jwt() -> 'app_metadata' -> 'eod_proposal_reviewer') is distinct from 'true'::jsonb);

create policy proposal_reviewer_no_storage_update on storage.objects
as restrictive for update to authenticated
using ((select auth.jwt() -> 'app_metadata' -> 'eod_proposal_reviewer') is distinct from 'true'::jsonb)
with check ((select auth.jwt() -> 'app_metadata' -> 'eod_proposal_reviewer') is distinct from 'true'::jsonb);

create policy proposal_reviewer_no_storage_delete on storage.objects
as restrictive for delete to authenticated
using ((select auth.jwt() -> 'app_metadata' -> 'eod_proposal_reviewer') is distinct from 'true'::jsonb);
