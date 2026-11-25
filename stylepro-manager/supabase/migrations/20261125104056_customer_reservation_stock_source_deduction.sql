alter table public.customer_reservations
  add column if not exists quantity_reserve integer not null default 0,
  add column if not exists quantity_boutique integer not null default 0;

alter table public.customer_reservations
  drop constraint if exists customer_reservations_source_quantities_check;
alter table public.customer_reservations
  add constraint customer_reservations_source_quantities_check
  check (quantity_reserve >= 0 and quantity_boutique >= 0
    and ((quantity_reserve = 0 and quantity_boutique = 0) or quantity = quantity_reserve + quantity_boutique));

create or replace function public.create_customer_reservation_from_stock(
  p_store_id uuid,p_customer_name text,p_customer_phone text,p_item_description text,
  p_quantity integer,p_quantity_reserve integer,p_quantity_boutique integer,
  p_unit_price numeric,p_total_amount numeric,p_advance_amount numeric,p_payment_method text,
  p_variant_id uuid default null,p_size text default null,p_color text default null,
  p_expected_date date default null,p_notes text default null,p_cash_session_id uuid default null
)
returns table(reservation_id uuid,reservation_number bigint,customer_id uuid,payment_id uuid)
language plpgsql security definer set search_path to 'public','private'
as $function$
declare
  v_actor uuid := auth.uid(); v_customer_id uuid; v_reservation_id uuid;
  v_reservation_number bigint; v_payment_id uuid; v_phone_digits text;
  v_reserve_location uuid; v_boutique_location uuid; v_reserve_stock bigint;
  v_boutique_stock bigint; v_cost numeric(12,2);
begin
  if v_actor is null then raise exception 'Authentification requise.'; end if;
  if not private.has_store_module_permission(p_store_id,'clients','add') then raise exception 'Vous n’avez pas l’autorisation de créer un bon d’arrhes.'; end if;
  if length(btrim(coalesce(p_customer_name,''))) < 2 then raise exception 'Le nom du client est obligatoire.'; end if;
  if length(btrim(coalesce(p_customer_phone,''))) < 5 then raise exception 'Le numéro de téléphone est obligatoire.'; end if;
  if length(btrim(coalesce(p_item_description,''))) < 2 then raise exception 'La désignation de l’article est obligatoire.'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity_reserve is null or p_quantity_reserve < 0
     or p_quantity_boutique is null or p_quantity_boutique < 0 or p_quantity <> p_quantity_reserve + p_quantity_boutique then
    raise exception 'La quantité totale doit être égale à Réserve + Boutique.';
  end if;
  if p_variant_id is null then raise exception 'Sélectionnez un article du catalogue pour retirer le stock de Réserve ou Boutique.'; end if;
  if p_unit_price is null or p_unit_price < 0 or p_total_amount is null or p_total_amount <= 0 then raise exception 'Le prix et le montant total sont invalides.'; end if;
  if round((p_unit_price * p_quantity)::numeric,2) <> round(p_total_amount,2) then raise exception 'Le montant total ne correspond pas à la quantité et au prix unitaire.'; end if;
  if p_advance_amount is null or p_advance_amount <= 0 or p_advance_amount > p_total_amount then raise exception 'L’avance doit être positive et ne peut pas dépasser le montant total.'; end if;
  if p_payment_method not in ('cash','card','transfer','other') then raise exception 'Mode de paiement invalide.'; end if;
  if p_payment_method = 'cash' and not private.lock_open_cash_session_for_user(p_store_id,p_cash_session_id) then raise exception 'Ouvrez votre caisse avant d’enregistrer une avance en espèces.'; end if;

  select pv.purchase_cost into v_cost from public.product_variants pv
  join public.products p on p.id=pv.product_id and p.store_id=pv.store_id
  where pv.id=p_variant_id and pv.store_id=p_store_id and pv.active=true and p.active=true for update of pv;
  if not found then raise exception 'Article introuvable ou inactif dans cette boutique.'; end if;

  select id into v_reserve_location from public.stock_locations where store_id=p_store_id and lower(name)=lower('Réserve') limit 1;
  select id into v_boutique_location from public.stock_locations where store_id=p_store_id and lower(name)=lower('Boutique') limit 1;
  if (p_quantity_reserve>0 and v_reserve_location is null) or (p_quantity_boutique>0 and v_boutique_location is null) then
    raise exception 'Les emplacements Réserve et Boutique doivent exister dans cette boutique.';
  end if;
  if p_quantity_reserve>0 then
    select coalesce(sum(quantity_delta),0) into v_reserve_stock from public.stock_movements
    where store_id=p_store_id and variant_id=p_variant_id and location_id=v_reserve_location;
    if v_reserve_stock<p_quantity_reserve then raise exception 'Stock Réserve insuffisant. Disponible : %, demandé : %',v_reserve_stock,p_quantity_reserve; end if;
  end if;
  if p_quantity_boutique>0 then
    select coalesce(sum(quantity_delta),0) into v_boutique_stock from public.stock_movements
    where store_id=p_store_id and variant_id=p_variant_id and location_id=v_boutique_location;
    if v_boutique_stock<p_quantity_boutique then raise exception 'Stock Boutique insuffisant. Disponible : %, demandé : %',v_boutique_stock,p_quantity_boutique; end if;
  end if;

  v_phone_digits:=regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g');
  select c.id into v_customer_id from public.customers c where c.store_id=p_store_id
    and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')=v_phone_digits order by c.created_at asc limit 1;
  if v_customer_id is null then
    insert into public.customers(store_id,full_name,phone) values(p_store_id,btrim(p_customer_name),btrim(p_customer_phone)) returning id into v_customer_id;
  end if;

  insert into public.customer_reservations(
    store_id,customer_id,variant_id,item_description,quantity,quantity_reserve,quantity_boutique,
    size,color,unit_price,total_amount,expected_date,notes,created_by
  ) values (
    p_store_id,v_customer_id,p_variant_id,btrim(p_item_description),p_quantity,p_quantity_reserve,p_quantity_boutique,
    nullif(btrim(coalesce(p_size,'')),''),nullif(btrim(coalesce(p_color,'')),''),p_unit_price,p_total_amount,
    p_expected_date,nullif(btrim(coalesce(p_notes,'')),''),v_actor
  ) returning id,customer_reservations.reservation_number into v_reservation_id,v_reservation_number;

  if p_quantity_reserve>0 then
    insert into public.stock_movements(store_id,variant_id,location_id,movement_type,quantity_delta,unit_cost,reference_type,reference_id,reason,created_by)
    values(p_store_id,p_variant_id,v_reserve_location,'reservation',-p_quantity_reserve,v_cost,'customer_reservation',v_reservation_id,'Réservation client #'||v_reservation_number||' · Réserve',v_actor);
  end if;
  if p_quantity_boutique>0 then
    insert into public.stock_movements(store_id,variant_id,location_id,movement_type,quantity_delta,unit_cost,reference_type,reference_id,reason,created_by)
    values(p_store_id,p_variant_id,v_boutique_location,'reservation',-p_quantity_boutique,v_cost,'customer_reservation',v_reservation_id,'Réservation client #'||v_reservation_number||' · Boutique',v_actor);
  end if;
  insert into public.customer_reservation_payments(store_id,reservation_id,amount,method,received_by,cash_session_id)
  values(p_store_id,v_reservation_id,p_advance_amount,p_payment_method,v_actor,case when p_payment_method='cash' then p_cash_session_id else null end)
  returning id into v_payment_id;
  return query select v_reservation_id,v_reservation_number,v_customer_id,v_payment_id;
end;
$function$;
revoke all on function public.create_customer_reservation_from_stock(uuid,text,text,text,integer,integer,integer,numeric,numeric,numeric,text,uuid,text,text,date,text,uuid) from public,anon;
grant execute on function public.create_customer_reservation_from_stock(uuid,text,text,text,integer,integer,integer,numeric,numeric,numeric,text,uuid,text,text,date,text,uuid) to authenticated;

create or replace function public.restore_customer_reservation_stock()
returns trigger language plpgsql security definer set search_path to 'public','private'
as $function$
declare v_reserve_location uuid; v_boutique_location uuid;
begin
  if old.status is distinct from 'cancelled' and new.status='cancelled' then
    select id into v_reserve_location from public.stock_locations where store_id=new.store_id and lower(name)=lower('Réserve') limit 1;
    select id into v_boutique_location from public.stock_locations where store_id=new.store_id and lower(name)=lower('Boutique') limit 1;
    if new.variant_id is not null and new.quantity_reserve>0 and v_reserve_location is not null then
      insert into public.stock_movements(store_id,variant_id,location_id,movement_type,quantity_delta,reference_type,reference_id,reason,created_by)
      values(new.store_id,new.variant_id,v_reserve_location,'reservation_cancel',new.quantity_reserve,'customer_reservation_cancel',new.id,'Annulation du bon d’arrhes #'||new.reservation_number||' · Réserve',coalesce(auth.uid(),new.created_by));
    end if;
    if new.variant_id is not null and new.quantity_boutique>0 and v_boutique_location is not null then
      insert into public.stock_movements(store_id,variant_id,location_id,movement_type,quantity_delta,reference_type,reference_id,reason,created_by)
      values(new.store_id,new.variant_id,v_boutique_location,'reservation_cancel',new.quantity_boutique,'customer_reservation_cancel',new.id,'Annulation du bon d’arrhes #'||new.reservation_number||' · Boutique',coalesce(auth.uid(),new.created_by));
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public.restore_customer_reservation_stock() from public,anon,authenticated;
drop trigger if exists customer_reservation_stock_restore on public.customer_reservations;
create trigger customer_reservation_stock_restore after update of status on public.customer_reservations
for each row execute function public.restore_customer_reservation_stock();

create or replace function public.guard_customer_reservation_update()
returns trigger language plpgsql set search_path to 'public','private'
as $function$
declare v_paid numeric(12,2);
begin
  if new.variant_id is distinct from old.variant_id or new.quantity is distinct from old.quantity
     or new.quantity_reserve is distinct from old.quantity_reserve or new.quantity_boutique is distinct from old.quantity_boutique then
    raise exception 'L’article et les quantités d’une réservation ne peuvent pas être modifiés après sa création.';
  end if;
  select coalesce(sum(amount),0) into v_paid from public.customer_reservation_payments
  where store_id=new.store_id and reservation_id=new.id;
  if new.total_amount<v_paid then raise exception 'Le montant total ne peut pas être inférieur aux avances déjà encaissées.'; end if;
  if new.status='delivered' and v_paid<new.total_amount then raise exception 'Le bon ne peut être remis au client avant le règlement complet.'; end if;
  if new.status='cancelled' and v_paid>0 then raise exception 'Remboursez ou traitez les avances avant d’annuler ce bon.'; end if;
  new.updated_at:=now(); return new;
end;
$function$;
revoke all on function public.create_customer_reservation(uuid,text,text,text,integer,numeric,numeric,numeric,text,uuid,text,text,date,text,uuid) from public,anon,authenticated;
