-- Require edit rights for subsequent payments and lock the cash session in the payment guard.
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
  if not private.has_store_module_permission(p_store_id, 'clients', 'edit') then
    raise exception 'Vous devez disposer du droit de modification Clients pour enregistrer un règlement.';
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
CREATE OR REPLACE FUNCTION public.guard_customer_reservation_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_total numeric(12,2);
  v_status text;
  v_paid numeric(12,2);
begin
  if auth.uid() is null or new.received_by is distinct from auth.uid() then
    raise exception 'Le règlement doit être enregistré par l’utilisateur connecté.';
  end if;
  select total_amount, status into v_total, v_status
  from public.customer_reservations
  where store_id = new.store_id and id = new.reservation_id;
  if not found then raise exception 'Bon d’arrhes introuvable.'; end if;
  if v_status in ('delivered','cancelled') then raise exception 'Ce bon est clôturé et ne peut plus recevoir de règlement.'; end if;
  select coalesce(sum(amount),0) into v_paid
  from public.customer_reservation_payments
  where store_id = new.store_id and reservation_id = new.reservation_id;
  if round((v_paid + new.amount)::numeric,2) > v_total then
    raise exception 'Le règlement dépasse le solde restant.';
  end if;
  if new.method = 'cash' then
    if not private.lock_open_cash_session_for_user(new.store_id, new.cash_session_id) then
      raise exception 'Une session de caisse ouverte du caissier connecté est obligatoire pour un règlement en espèces.';
    end if;
  elsif new.cash_session_id is not null then
    raise exception 'Une session de caisse ne doit être associée qu’aux règlements en espèces.';
  end if;
  return new;
end;
$function$;
