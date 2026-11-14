CREATE OR REPLACE FUNCTION public.confirm_delivery_with_sources_idempotent(
  p_delivery_id uuid,
  p_idempotency_key uuid,
  p_sources jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_store uuid;
  v_status text;
  v_hash text;
  v_saved_hash text;
  v_response jsonb;
  v_result uuid;
  v_source jsonb;
  v_location_name text;
  v_item_count integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'Clé idempotence obligatoire'; END IF;
  IF p_sources IS NULL OR jsonb_typeof(p_sources) <> 'array' OR jsonb_array_length(p_sources) = 0 THEN
    RAISE EXCEPTION 'Sélection des emplacements de sortie invalide';
  END IF;

  SELECT d.store_id, d.status INTO v_store, v_status
  FROM public.deliveries d
  WHERE d.id = p_delivery_id
  FOR UPDATE;
  IF v_store IS NULL THEN RAISE EXCEPTION 'Livraison introuvable'; END IF;
  IF v_status <> 'draft' THEN RAISE EXCEPTION 'Seule une livraison en brouillon peut être confirmée'; END IF;
  IF NOT private.has_store_role(v_store, ARRAY['admin','manager','stock_manager']::text[]) THEN
    RAISE EXCEPTION 'Permission refusée';
  END IF;
  IF NOT private.has_store_module_permission(v_store, 'deliveries', 'edit') THEN
    RAISE EXCEPTION 'Permission du module deliveries insuffisante';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_sources) x
    WHERE COALESCE(x->>'delivery_item_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR COALESCE(x->>'location_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) THEN RAISE EXCEPTION 'Article ou emplacement invalide'; END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_sources) x
    GROUP BY (x->>'delivery_item_id')::uuid HAVING count(*) > 1
  ) THEN RAISE EXCEPTION 'Chaque article doit avoir une seule source de sortie'; END IF;

  SELECT count(*) INTO v_item_count
  FROM public.delivery_items di
  WHERE di.store_id = v_store AND di.delivery_id = p_delivery_id;
  IF v_item_count = 0 OR v_item_count <> jsonb_array_length(p_sources) THEN
    RAISE EXCEPTION 'La sélection des sources ne correspond pas aux articles du bon';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.delivery_items di
    WHERE di.store_id = v_store AND di.delivery_id = p_delivery_id
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_sources) x
        WHERE (x->>'delivery_item_id')::uuid = di.id
      )
  ) THEN RAISE EXCEPTION 'Source manquante pour un article'; END IF;

  FOR v_source IN SELECT value FROM jsonb_array_elements(p_sources)
  LOOP
    SELECT lower(trim(sl.name)) INTO v_location_name
    FROM public.stock_locations sl
    WHERE sl.id = (v_source->>'location_id')::uuid AND sl.store_id = v_store
    FOR SHARE;
    IF NOT FOUND OR v_location_name NOT IN ('boutique','réserve','reserve') THEN
      RAISE EXCEPTION 'Emplacement de sortie introuvable ou non autorisé';
    END IF;
  END LOOP;

  v_hash := md5(jsonb_build_object('delivery_id',p_delivery_id,'sources',p_sources)::text);
  INSERT INTO private.idempotency_requests(store_id,actor_id,operation,idempotency_key,request_hash)
  VALUES(v_store,v_actor,'confirm_delivery_sources',p_idempotency_key,v_hash)
  ON CONFLICT DO NOTHING;

  SELECT request_hash,response INTO v_saved_hash,v_response
  FROM private.idempotency_requests
  WHERE store_id=v_store AND actor_id=v_actor
    AND operation='confirm_delivery_sources' AND idempotency_key=p_idempotency_key
  FOR UPDATE;
  IF v_saved_hash IS DISTINCT FROM v_hash THEN
    RAISE EXCEPTION 'Cette clé idempotence est déjà utilisée avec une autre sélection de sortie.';
  END IF;
  IF v_response IS NOT NULL THEN RETURN (v_response->>'delivery_id')::uuid; END IF;

  UPDATE public.delivery_item_allocations a
  SET location_id = (x->>'location_id')::uuid,
      storage_position_id = NULL
  FROM jsonb_array_elements(p_sources) x
  WHERE a.store_id = v_store
    AND a.delivery_id = p_delivery_id
    AND a.delivery_item_id = (x->>'delivery_item_id')::uuid;

  v_result := public.confirm_delivery(p_delivery_id);
  v_response := jsonb_build_object('delivery_id',v_result);
  UPDATE private.idempotency_requests
  SET response=v_response, completed_at=now()
  WHERE store_id=v_store AND actor_id=v_actor
    AND operation='confirm_delivery_sources' AND idempotency_key=p_idempotency_key;
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.confirm_delivery_with_sources_idempotent(uuid,uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.confirm_delivery_with_sources_idempotent(uuid,uuid,jsonb) TO authenticated;
