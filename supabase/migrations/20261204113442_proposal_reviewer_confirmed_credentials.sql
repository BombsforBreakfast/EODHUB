-- Let Auth finish confirming a newly created reviewer before locking their
-- shared credentials. Auth may also mirror its built-in verification fields.
create or replace function portal_private.guard_proposal_credentials() returns trigger
language plpgsql set search_path = '' as $$
begin
  if session_user = 'supabase_auth_admin' and old.email_confirmed_at is not null
    and (new.email, new.phone, new.encrypted_password, new.role,
         new.raw_user_meta_data - array['email_verified', 'phone_verified'])
        is distinct from
        (old.email, old.phone, old.encrypted_password, old.role,
         old.raw_user_meta_data - array['email_verified', 'phone_verified']) then
    raise exception 'Proposal credentials are managed by EOD-HUB' using errcode = '42501';
  end if;
  return new;
end;
$$;
