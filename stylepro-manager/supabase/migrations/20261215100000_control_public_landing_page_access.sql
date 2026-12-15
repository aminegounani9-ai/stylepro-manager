-- Keep the existing public storefront payload unchanged, but let store admins
-- disable public access through store_settings.settings.landing_enabled.
-- Missing setting defaults to enabled to preserve all existing storefronts.
create or replace function public.get_public_storefront(p_store_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
select jsonb_build_object(
 'store',jsonb_build_object('id',s.id,'name',s.name,'currency',s.currency),
 'products',coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',p.id,'name',p.name,'description',p.description,'target_audience',p.target_audience,
   'image_url',p.image_url,'category',c.name,'brand',b.name,
   'variants',coalesce((
    select jsonb_agg(jsonb_build_object(
     'id',v.id,'sku',v.sku,'size',v.size,'color',v.color,'sale_price',v.sale_price,
     'available',greatest(
      coalesce((select sum(sm.quantity_delta) from public.stock_movements sm where sm.store_id=v.store_id and sm.variant_id=v.id),0)
      -coalesce((select sum(i.quantity) from public.web_order_items i join public.web_orders o on o.id=i.order_id
       where i.store_id=v.store_id and i.variant_id=v.id and o.status<>'cancelled'
       and (o.delivery_id is null or exists(select 1 from public.deliveries d where d.id=o.delivery_id and d.store_id=o.store_id and d.status='draft'))),0),0)
    ) order by v.size nulls first,v.color nulls first)
    from public.product_variants v where v.store_id=p.store_id and v.product_id=p.id and v.active
     and coalesce((select sum(sm.quantity_delta) from public.stock_movements sm where sm.store_id=v.store_id and sm.variant_id=v.id),0)
      -coalesce((select sum(i.quantity) from public.web_order_items i join public.web_orders o on o.id=i.order_id
       where i.store_id=v.store_id and i.variant_id=v.id and o.status<>'cancelled'
       and (o.delivery_id is null or exists(select 1 from public.deliveries d where d.id=o.delivery_id and d.store_id=o.store_id and d.status='draft'))),0)>0
   ),'[]'::jsonb)
  ) order by p.created_at desc)
  from public.products p
  left join public.categories c on c.id=p.category_id and c.store_id=p.store_id
  left join public.brands b on b.id=p.brand_id and b.store_id=p.store_id
  where p.store_id=s.id and p.active and p.online_visible
   and exists(select 1 from public.product_variants v where v.store_id=p.store_id and v.product_id=p.id and v.active
    and coalesce((select sum(sm.quantity_delta) from public.stock_movements sm where sm.store_id=v.store_id and sm.variant_id=v.id),0)
     -coalesce((select sum(i.quantity) from public.web_order_items i join public.web_orders o on o.id=i.order_id
      where i.store_id=v.store_id and i.variant_id=v.id and o.status<>'cancelled'
      and (o.delivery_id is null or exists(select 1 from public.deliveries d where d.id=o.delivery_id and d.store_id=o.store_id and d.status='draft'))),0)>0)
 ),'[]'::jsonb)
) from public.stores s
where s.id=p_store_id
  and coalesce((select ss.settings->>'landing_enabled'
                from public.store_settings ss
                where ss.store_id=s.id), 'true') <> 'false';
$function$;
