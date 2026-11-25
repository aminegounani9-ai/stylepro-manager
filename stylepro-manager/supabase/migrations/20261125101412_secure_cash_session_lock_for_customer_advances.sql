-- Lock the open cash session without granting direct UPDATE rights on cash sessions.
create or replace function private.lock_open_cash_session_for_user(p_store_id uuid, p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then return false; end if;
  perform 1 from public.cash_register_sessions
  where id = p_session_id and store_id = p_store_id
    and cashier_id = auth.uid() and status = 'open'
  for update;
  return found;
end;
$$;
revoke all on function private.lock_open_cash_session_for_user(uuid,uuid) from public, anon;
grant execute on function private.lock_open_cash_session_for_user(uuid,uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.create_customer_reservation(p_store_id uuid, p_customer_name text, p_customer_phone text, p_item_description text, p_quantity integer, p_unit_price numeric, p_total_amount numeric, p_advance_amount numeric, p_payment_method text, p_variant_id uuid DEFAULT NULL::uuid, p_size text DEFAULT NULL::text, p_color text DEFAULT NULL::text, p_expected_date date DEFAULT NULL::date, p_notes text DEFAULT NULL::text, p_cash_session_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(reservation_id uuid, reservation_number bigint, customer_id uuid, payment_id uuid)
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_customer_id uuid;
  v_reservation_id uuid;
  v_reservation_number bigint;
  v_payment_id uuid;
  v_phone_digits text;
begin
  if auth.uid() is null then raise exception 'Authentification requise.'; end if;
  if not private.has_store_module_permission(p_store_id, 'clients', 'add') then
    raise exception 'Vous n’avez pas l’autorisation de créer un bon d’arrhes.';
  end if;
  if length(btrim(coalesce(p_customer_name,''))) < 2 then raise exception 'Le nom du client est obligatoire.'; end if;
  if length(btrim(coalesce(p_customer_phone,''))) < 5 then raise exception 'Le numéro de téléphone est obligatoire.'; end if;
  if length(btrim(coalesce(p_item_description,''))) < 2 then raise exception 'La désignation de l’article est obligatoire.'; end if;
  if p_quantity is null or p_quantity < 1 then raise exception 'La quantité doit être supérieure à zéro.'; end if;
  if p_unit_price is null or p_unit_price < 0 or p_total_amount is null or p_total_amount <= 0 then
    raise exception 'Le prix et le montant total sont invalides.';
  end if;
  if p_advance_amount is null or p_advance_amount <= 0 or p_advance_amount > p_total_amount then
    raise exception 'L’avance doit être positive et ne peut pas dépasser le montant total.';
  end if;
  if p_payment_method not in ('cash','card','transfer','other') then raise exception 'Mode de paiement invalide.'; end if;
  if p_payment_method = 'cash' and not private.lock_open_cash_session_for_user(p_store_id, p_cash_session_id) then
    raise exception 'Ouvrez votre caisse avant d’enregistrer une avance en espèces.';
  end if;

  v_phone_digits := regexp_replace(coalesce(p_customer_phone,''), '[^0-9]', '', 'g');
  select c.id into v_customer_id
  from public.customers c
  where c.store_id = p_store_id
    and regexp_replace(coalesce(c.phone,''), '[^0-9]', '', 'g') = v_phone_digits
  order by c.created_at asc
  limit 1;

  if v_customer_id is null then
    insert into public.customers(store_id, full_name, phone)
    values (p_store_id, btrim(p_customer_name), btrim(p_customer_phone))
    returning id into v_customer_id;
  end if;

  insert into public.customer_reservations(
    store_id, customer_id, variant_id, item_description, quantity,
    size, color, unit_price, total_amount, expected_date, notes, created_by
  )
  values (
    p_store_id, v_customer_id, p_variant_id, btrim(p_item_description), p_quantity,
    nullif(btrim(coalesce(p_size,'')),''), nullif(btrim(coalesce(p_color,'')),''),
    p_unit_price, p_total_amount, p_expected_date, nullif(btrim(coalesce(p_notes,'')),''), auth.uid()
  )
  returning id, customer_reservations.reservation_number into v_reservation_id, v_reservation_number;

  insert into public.customer_reservation_payments(store_id, reservation_id, amount, method, received_by, cash_session_id)
  values (p_store_id, v_reservation_id, p_advance_amount, p_payment_method, auth.uid(), case when p_payment_method = 'cash' then p_cash_session_id else null end)
  returning id into v_payment_id;

  return query select v_reservation_id, v_reservation_number, v_customer_id, v_payment_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.add_customer_reservation_payment(p_store_id uuid, p_reservation_id uuid, p_amount numeric, p_method text, p_reference text DEFAULT NULL::text, p_cash_session_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_total numeric(12,2);
  v_paid numeric(12,2);
  v_status text;
  v_payment_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentification requise.'; end if;
  if not (
    private.has_store_module_permission(p_store_id, 'clients', 'add')
    or private.has_store_module_permission(p_store_id, 'clients', 'edit')
  ) then
    raise exception 'Vous n’avez pas l’autorisation d’enregistrer un règlement.';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Le montant doit être supérieur à zéro.'; end if;
  if p_method not in ('cash','card','transfer','other') then raise exception 'Mode de paiement invalide.'; end if;
  if p_method = 'cash' and not private.lock_open_cash_session_for_user(p_store_id, p_cash_session_id) then
    raise exception 'Ouvrez votre caisse avant d’enregistrer un règlement en espèces.';
  end if;

  select total_amount, status into v_total, v_status
  from public.customer_reservations
  where store_id = p_store_id and id = p_reservation_id
  for update;
  if not found then raise exception 'Bon d’arrhes introuvable.'; end if;
  if v_status in ('delivered','cancelled') then raise exception 'Ce bon est clôturé et ne peut plus recevoir de règlement.'; end if;

  select coalesce(sum(amount),0) into v_paid
  from public.customer_reservation_payments
  where store_id = p_store_id and reservation_id = p_reservation_id;
  if round((v_paid + p_amount)::numeric,2) > v_total then
    raise exception 'Le règlement dépasse le solde restant.';
  end if;

  insert into public.customer_reservation_payments(
    store_id, reservation_id, amount, method, reference, received_by, cash_session_id
  )
  values (p_store_id, p_reservation_id, p_amount, p_method, nullif(btrim(coalesce(p_reference,'')),''), auth.uid(), case when p_method = 'cash' then p_cash_session_id else null end)
  returning id into v_payment_id;
  return v_payment_id;
end;
$function$;
