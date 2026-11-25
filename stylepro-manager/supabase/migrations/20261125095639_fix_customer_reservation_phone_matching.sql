-- Ensure phone matching ignores spaces and punctuation in international/local formats.
create or replace function public.create_customer_reservation(
  p_store_id uuid, p_customer_name text, p_customer_phone text, p_item_description text,
  p_quantity integer, p_unit_price numeric, p_total_amount numeric, p_advance_amount numeric,
  p_payment_method text, p_variant_id uuid default null, p_size text default null,
  p_color text default null, p_expected_date date default null, p_notes text default null
)
returns table(reservation_id uuid, reservation_number bigint, customer_id uuid, payment_id uuid)
language plpgsql security invoker set search_path = public, private
as $$
declare
  v_customer_id uuid; v_reservation_id uuid; v_reservation_number bigint; v_payment_id uuid; v_phone_digits text;
begin
  if auth.uid() is null then raise exception 'Authentification requise.'; end if;
  if not private.has_store_module_permission(p_store_id, 'clients', 'add') then raise exception 'Vous n’avez pas l’autorisation de créer un bon d’arrhes.'; end if;
  if length(btrim(coalesce(p_customer_name,''))) < 2 then raise exception 'Le nom du client est obligatoire.'; end if;
  if length(btrim(coalesce(p_customer_phone,''))) < 5 then raise exception 'Le numéro de téléphone est obligatoire.'; end if;
  if length(btrim(coalesce(p_item_description,''))) < 2 then raise exception 'La désignation de l’article est obligatoire.'; end if;
  if p_quantity is null or p_quantity < 1 then raise exception 'La quantité doit être supérieure à zéro.'; end if;
  if p_unit_price is null or p_unit_price < 0 or p_total_amount is null or p_total_amount <= 0 then raise exception 'Le prix et le montant total sont invalides.'; end if;
  if p_advance_amount is null or p_advance_amount <= 0 or p_advance_amount > p_total_amount then raise exception 'L’avance doit être positive et ne peut pas dépasser le montant total.'; end if;
  if p_payment_method not in ('cash','card','transfer','other') then raise exception 'Mode de paiement invalide.'; end if;
  v_phone_digits := regexp_replace(coalesce(p_customer_phone,''), '[^0-9]', '', 'g');
  select c.id into v_customer_id from public.customers c
  where c.store_id = p_store_id and regexp_replace(coalesce(c.phone,''), '[^0-9]', '', 'g') = v_phone_digits
  order by c.created_at asc limit 1;
  if v_customer_id is null then
    insert into public.customers(store_id, full_name, phone) values (p_store_id, btrim(p_customer_name), btrim(p_customer_phone)) returning id into v_customer_id;
  end if;
  insert into public.customer_reservations(store_id, customer_id, variant_id, item_description, quantity, size, color, unit_price, total_amount, expected_date, notes, created_by)
  values (p_store_id, v_customer_id, p_variant_id, btrim(p_item_description), p_quantity, nullif(btrim(coalesce(p_size,'')),''), nullif(btrim(coalesce(p_color,'')),''), p_unit_price, p_total_amount, p_expected_date, nullif(btrim(coalesce(p_notes,'')),''), auth.uid())
  returning id, customer_reservations.reservation_number into v_reservation_id, v_reservation_number;
  insert into public.customer_reservation_payments(store_id, reservation_id, amount, method, received_by)
  values (p_store_id, v_reservation_id, p_advance_amount, p_payment_method, auth.uid()) returning id into v_payment_id;
  return query select v_reservation_id, v_reservation_number, v_customer_id, v_payment_id;
end;
$$;
revoke all on function public.create_customer_reservation(uuid,text,text,text,integer,numeric,numeric,numeric,text,uuid,text,text,date,text) from public, anon;
grant execute on function public.create_customer_reservation(uuid,text,text,text,integer,numeric,numeric,numeric,text,uuid,text,text,date,text) to authenticated;
