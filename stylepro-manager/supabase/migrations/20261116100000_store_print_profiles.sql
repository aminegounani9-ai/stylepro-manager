-- Per-store business identity used by all printable documents.
-- Additive only: existing business records and store schemas are untouched.

create table if not exists public.store_print_profiles (
  store_id uuid primary key references public.stores(id) on delete cascade,
  logo_path text,
  logo_url text,
  phone text,
  address text,
  whatsapp text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

alter table public.store_print_profiles enable row level security;

drop policy if exists store_print_profiles_member_read on public.store_print_profiles;
create policy store_print_profiles_member_read
  on public.store_print_profiles
  for select to authenticated
  using (private.is_store_member(store_id));

drop policy if exists store_print_profiles_manager_write on public.store_print_profiles;
create policy store_print_profiles_manager_write
  on public.store_print_profiles
  for all to authenticated
  using (private.has_store_role(store_id, array['admin','manager']::text[]))
  with check (private.has_store_role(store_id, array['admin','manager']::text[]));

grant select, insert, update, delete on public.store_print_profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('store-logos', 'store-logos', true, 1048576, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists store_logos_public_read on storage.objects;
create policy store_logos_public_read
  on storage.objects for select to public
  using (bucket_id = 'store-logos');

drop policy if exists store_logos_manager_insert on storage.objects;
create policy store_logos_manager_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'store-logos'
    and private.has_store_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::text[])
  );

drop policy if exists store_logos_manager_update on storage.objects;
create policy store_logos_manager_update
  on storage.objects for update to authenticated
  using (
    bucket_id = 'store-logos'
    and private.has_store_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::text[])
  )
  with check (
    bucket_id = 'store-logos'
    and private.has_store_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::text[])
  );

drop policy if exists store_logos_manager_delete on storage.objects;
create policy store_logos_manager_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'store-logos'
    and private.has_store_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::text[])
  );
