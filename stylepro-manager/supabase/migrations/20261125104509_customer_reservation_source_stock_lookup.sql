create or replace function public.get_customer_reservation_source_stock(p_store_id uuid,p_variant_id uuid)
returns table(quantity_reserve bigint,quantity_boutique bigint)
language plpgsql security definer set search_path to 'public','private'
as $function$
declare v_reserve_location uuid; v_boutique_location uuid;
begin
  if auth.uid() is null then raise exception 'Authentification requise.'; end if;
  if not private.has_store_module_permission(p_store_id,'clients','add') then
    raise exception 'Vous n’avez pas l’autorisation de consulter le stock des réservations.';
  end if;
  if not exists(select 1 from public.product_variants where id=p_variant_id and store_id=p_store_id and active=true) then
    raise exception 'Article introuvable ou inactif.';
  end if;
  select id into v_reserve_location from public.stock_locations where store_id=p_store_id and lower(name)=lower('Réserve') limit 1;
  select id into v_boutique_location from public.stock_locations where store_id=p_store_id and lower(name)=lower('Boutique') limit 1;
  return query select
    case when v_reserve_location is null then 0 else coalesce((select sum(quantity_delta)::bigint from public.stock_movements where store_id=p_store_id and variant_id=p_variant_id and location_id=v_reserve_location),0) end,
    case when v_boutique_location is null then 0 else coalesce((select sum(quantity_delta)::bigint from public.stock_movements where store_id=p_store_id and variant_id=p_variant_id and location_id=v_boutique_location),0) end;
end;
$function$;
revoke all on function public.get_customer_reservation_source_stock(uuid,uuid) from public,anon;
grant execute on function public.get_customer_reservation_source_stock(uuid,uuid) to authenticated;
