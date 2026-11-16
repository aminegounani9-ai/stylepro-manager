-- Per-store delivery tariffs for all 58 Algerian wilayas.
-- Prices start at 0 (not configured); each boutique manager enters the real carrier prices.
create table if not exists public.store_shipping_rates (
  store_id uuid not null references public.stores(id) on delete cascade,
  wilaya_code text not null check (wilaya_code ~ '^[0-9]{2}$'),
  wilaya_name text not null,
  delivery_price numeric(12,2) not null default 0 check (delivery_price >= 0),
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid null references auth.users(id) on delete set null,
  primary key (store_id, wilaya_code)
);

alter table public.store_shipping_rates enable row level security;

drop policy if exists "Public can read active store shipping rates" on public.store_shipping_rates;
create policy "Public can read active store shipping rates"
on public.store_shipping_rates for select to anon, authenticated
using (is_active);

drop policy if exists "Store members can read shipping rates" on public.store_shipping_rates;
create policy "Store members can read shipping rates"
on public.store_shipping_rates for select to authenticated
using (private.is_store_member(store_id));

drop policy if exists "Managers can manage shipping rates" on public.store_shipping_rates;
create policy "Managers can manage shipping rates"
on public.store_shipping_rates for all to authenticated
using (private.has_store_role(store_id, array['admin','manager']::text[]))
with check (private.has_store_role(store_id, array['admin','manager']::text[]));

grant select on public.store_shipping_rates to anon, authenticated;
grant insert, update, delete on public.store_shipping_rates to authenticated;

create or replace function private.seed_store_shipping_rates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.store_shipping_rates (store_id, wilaya_code, wilaya_name)
  values
    (new.id,'01','Adrar'),(new.id,'02','Chlef'),(new.id,'03','Laghouat'),(new.id,'04','Oum El Bouaghi'),
    (new.id,'05','Batna'),(new.id,'06','Béjaïa'),(new.id,'07','Biskra'),(new.id,'08','Béchar'),
    (new.id,'09','Blida'),(new.id,'10','Bouira'),(new.id,'11','Tamanrasset'),(new.id,'12','Tébessa'),
    (new.id,'13','Tlemcen'),(new.id,'14','Tiaret'),(new.id,'15','Tizi Ouzou'),(new.id,'16','Alger'),
    (new.id,'17','Djelfa'),(new.id,'18','Jijel'),(new.id,'19','Sétif'),(new.id,'20','Saïda'),
    (new.id,'21','Skikda'),(new.id,'22','Sidi Bel Abbès'),(new.id,'23','Annaba'),(new.id,'24','Guelma'),
    (new.id,'25','Constantine'),(new.id,'26','Médéa'),(new.id,'27','Mostaganem'),(new.id,'28','M’Sila'),
    (new.id,'29','Mascara'),(new.id,'30','Ouargla'),(new.id,'31','Oran'),(new.id,'32','El Bayadh'),
    (new.id,'33','Illizi'),(new.id,'34','Bordj Bou Arréridj'),(new.id,'35','Boumerdès'),(new.id,'36','El Tarf'),
    (new.id,'37','Tindouf'),(new.id,'38','Tissemsilt'),(new.id,'39','El Oued'),(new.id,'40','Khenchela'),
    (new.id,'41','Souk Ahras'),(new.id,'42','Tipaza'),(new.id,'43','Mila'),(new.id,'44','Aïn Defla'),
    (new.id,'45','Naâma'),(new.id,'46','Aïn Témouchent'),(new.id,'47','Ghardaïa'),(new.id,'48','Relizane'),
    (new.id,'49','Timimoun'),(new.id,'50','Bordj Badji Mokhtar'),(new.id,'51','Ouled Djellal'),(new.id,'52','Béni Abbès'),
    (new.id,'53','In Salah'),(new.id,'54','In Guezzam'),(new.id,'55','Touggourt'),(new.id,'56','Djanet'),
    (new.id,'57','El M’Ghair'),(new.id,'58','El Meniaa')
  on conflict (store_id, wilaya_code) do nothing;
  return new;
end;
$$;

revoke all on function private.seed_store_shipping_rates() from public, anon, authenticated;

drop trigger if exists seed_store_shipping_rates_after_store_insert on public.stores;
create trigger seed_store_shipping_rates_after_store_insert
after insert on public.stores
for each row execute function private.seed_store_shipping_rates();

-- Backfill all existing boutiques without changing any existing tariff.
insert into public.store_shipping_rates (store_id, wilaya_code, wilaya_name)
select s.id, w.wilaya_code, w.wilaya_name
from public.stores s
cross join (values
  ('01','Adrar'),('02','Chlef'),('03','Laghouat'),('04','Oum El Bouaghi'),('05','Batna'),('06','Béjaïa'),
  ('07','Biskra'),('08','Béchar'),('09','Blida'),('10','Bouira'),('11','Tamanrasset'),('12','Tébessa'),
  ('13','Tlemcen'),('14','Tiaret'),('15','Tizi Ouzou'),('16','Alger'),('17','Djelfa'),('18','Jijel'),
  ('19','Sétif'),('20','Saïda'),('21','Skikda'),('22','Sidi Bel Abbès'),('23','Annaba'),('24','Guelma'),
  ('25','Constantine'),('26','Médéa'),('27','Mostaganem'),('28','M’Sila'),('29','Mascara'),('30','Ouargla'),
  ('31','Oran'),('32','El Bayadh'),('33','Illizi'),('34','Bordj Bou Arréridj'),('35','Boumerdès'),('36','El Tarf'),
  ('37','Tindouf'),('38','Tissemsilt'),('39','El Oued'),('40','Khenchela'),('41','Souk Ahras'),('42','Tipaza'),
  ('43','Mila'),('44','Aïn Defla'),('45','Naâma'),('46','Aïn Témouchent'),('47','Ghardaïa'),('48','Relizane'),
  ('49','Timimoun'),('50','Bordj Badji Mokhtar'),('51','Ouled Djellal'),('52','Béni Abbès'),('53','In Salah'),
  ('54','In Guezzam'),('55','Touggourt'),('56','Djanet'),('57','El M’Ghair'),('58','El Meniaa')
) as w(wilaya_code,wilaya_name)
on conflict (store_id, wilaya_code) do nothing;
