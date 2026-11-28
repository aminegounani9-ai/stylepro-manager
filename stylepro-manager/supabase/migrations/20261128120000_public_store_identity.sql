-- Expose only the contact/brand fields intended for the public boutique page.
-- The underlying store_print_profiles table remains private to authenticated members.
create or replace function public.get_public_store_identity(p_store_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'logo_url', profile.logo_url,
    'phone', profile.phone,
    'address', profile.address,
    'whatsapp', profile.whatsapp
  )
  from public.stores as store
  left join public.store_print_profiles as profile
    on profile.store_id = store.id
  where store.id = p_store_id;
$$;

revoke all on function public.get_public_store_identity(uuid) from public;
grant execute on function public.get_public_store_identity(uuid) to anon, authenticated;
