-- Enforce payment totals, open cash session ownership, and reservation status integrity.
create or replace function public.guard_customer_reservation_payment()
returns trigger
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_total numeric(12,2);
  v_status text;
  v_paid numeric(12,2);
  v_session_status text;
  v_session_cashier uuid;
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
    select status, cashier_id into v_session_status, v_session_cashier
    from public.cash_register_sessions
    where id = new.cash_session_id and store_id = new.store_id;
    if not found or v_session_status <> 'open' or v_session_cashier <> auth.uid() then
      raise exception 'Une session de caisse ouverte du caissier connecté est obligatoire pour un règlement en espèces.';
    end if;
  elsif new.cash_session_id is not null then
    raise exception 'Une session de caisse ne doit être associée qu’aux règlements en espèces.';
  end if;
  return new;
end;
$$;

create or replace function public.guard_customer_reservation_update()
returns trigger
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_paid numeric(12,2);
begin
  select coalesce(sum(amount),0) into v_paid
  from public.customer_reservation_payments
  where store_id = new.store_id and reservation_id = new.id;
  if new.total_amount < v_paid then
    raise exception 'Le montant total ne peut pas être inférieur aux avances déjà encaissées.';
  end if;
  if new.status = 'delivered' and v_paid < new.total_amount then
    raise exception 'Le bon ne peut être remis au client avant le règlement complet.';
  end if;
  if new.status = 'cancelled' and v_paid > 0 then
    raise exception 'Remboursez ou traitez les avances avant d’annuler ce bon.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists customer_reservation_payment_guard on public.customer_reservation_payments;
create trigger customer_reservation_payment_guard
before insert on public.customer_reservation_payments
for each row execute function public.guard_customer_reservation_payment();

drop trigger if exists customer_reservation_update_guard on public.customer_reservations;
create trigger customer_reservation_update_guard
before update on public.customer_reservations
for each row execute function public.guard_customer_reservation_update();

revoke all on function public.guard_customer_reservation_payment() from public, anon;
revoke all on function public.guard_customer_reservation_update() from public, anon;
