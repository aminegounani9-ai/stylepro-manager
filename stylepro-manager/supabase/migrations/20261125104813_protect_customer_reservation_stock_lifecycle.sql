create index if not exists stock_movements_store_variant_location_idx
  on public.stock_movements(store_id,variant_id,location_id);

create or replace function public.guard_customer_reservation_update()
returns trigger language plpgsql set search_path to 'public','private'
as $function$
declare v_paid numeric(12,2);
begin
  if old.status in ('cancelled','delivered') and new.status is distinct from old.status then
    raise exception 'Un bon annulé ou remis au client ne peut pas être réactivé.';
  end if;
  if new.variant_id is distinct from old.variant_id or new.quantity is distinct from old.quantity
     or new.quantity_reserve is distinct from old.quantity_reserve or new.quantity_boutique is distinct from old.quantity_boutique then
    raise exception 'L’article et les quantités d’une réservation ne peuvent pas être modifiés après sa création.';
  end if;
  select coalesce(sum(amount),0) into v_paid from public.customer_reservation_payments
  where store_id=new.store_id and reservation_id=new.id;
  if new.total_amount<v_paid then raise exception 'Le montant total ne peut pas être inférieur aux avances déjà encaissées.'; end if;
  if new.status='delivered' and v_paid<new.total_amount then raise exception 'Le bon ne peut pas être remis au client avant le règlement complet.'; end if;
  if new.status='cancelled' and v_paid>0 then raise exception 'Remboursez ou traitez les avances avant d’annuler ce bon.'; end if;
  new.updated_at:=now(); return new;
end;
$function$;
