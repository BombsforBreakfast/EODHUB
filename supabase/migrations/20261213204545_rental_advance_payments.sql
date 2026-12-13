-- The paid snapshot keeps the previous selection live until the existing term ends.
-- Both tables already restrict writes to the rental service role.
alter table public.rental_legacy_bundles
  add column if not exists advance_pending jsonb,
  add column if not exists advance_paid jsonb;
alter table public.rental_properties
  add column if not exists advance_pending jsonb,
  add column if not exists advance_paid jsonb;
notify pgrst, 'reload schema';
