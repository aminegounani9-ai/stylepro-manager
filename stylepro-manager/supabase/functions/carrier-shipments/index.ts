// Supabase Edge Function: carrier-shipments
// Deploy with: supabase functions deploy carrier-shipments
// Creates parcels at Yalidine, ZR Express and Noest and reads their status. The carriers' keys are
// only read here, with the service role: they never reach the browser.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CarrierError, createParcel, testKeys, trackParcel } from "./carriers.ts";
import type { Credentials } from "./carriers.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SYNC_LIMIT = 60;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authHeader = req.headers.get("Authorization");
  if (!url || !anonKey || !serviceKey || !authHeader) return json({ error: "Configuration du serveur incomplète." }, 500);

  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  // Everything about deliveries goes through the caller's own rights; only the keys need the service role.
  const caller = createClient(url, anonKey, { ...options, global: { headers: { Authorization: authHeader } } });
  const admin = createClient(url, serviceKey, options);
  const { data: auth, error: authError } = await caller.auth.getUser();
  if (authError || !auth.user) return json({ error: "Reconnectez-vous." }, 401);

  try {
    const body = await req.json();
    const storeId = String(body.store_id ?? "");
    if (!UUID.test(storeId)) return json({ error: "Boutique invalide." }, 400);
    // This function refuses anyone who is not an active member of the store.
    const { error: memberError } = await caller.rpc("list_carrier_accounts", { p_store_id: storeId });
    if (memberError) return json({ error: "Accès refusé à cette boutique." }, 403);
    const account = async (carrier: string) => {
      const { data, error } = await admin.from("store_carrier_accounts").select("credentials,from_wilaya_code").eq("store_id", storeId).eq("carrier", carrier).maybeSingle();
      if (error) throw error;
      if (!data) throw new CarrierError("Ajoutez d'abord les clés de ce transporteur dans Paramètres.");
      return data as { credentials: Credentials; from_wilaya_code: string | null };
    };

    if (body.action === "test") {
      await testKeys(String(body.carrier), (await account(String(body.carrier))).credentials);
      return json({});
    }

    if (body.action === "create") {
      const deliveryId = String(body.delivery_id ?? "");
      const commune = String(body.commune ?? "").trim();
      if (!UUID.test(deliveryId) || !commune) return json({ error: "Indiquez la commune du client." }, 400);
      const [{ data: delivery, error: deliveryError }, { data: items, error: itemsError }, { data: shipment, error: shipmentError }] = await Promise.all([
        caller.from("deliveries").select("id,delivery_number,recipient_name,recipient_phone,delivery_address,notes").eq("store_id", storeId).eq("id", deliveryId).maybeSingle(),
        caller.from("delivery_items").select("quantity,unit_price,variant_id").eq("store_id", storeId).eq("delivery_id", deliveryId),
        caller.from("delivery_shipments").select("carrier,tracking_number,cod_amount").eq("store_id", storeId).eq("delivery_id", deliveryId).maybeSingle(),
      ]);
      if (deliveryError || itemsError || shipmentError) throw deliveryError ?? itemsError ?? shipmentError;
      if (!delivery || !shipment || !items?.length) return json({ error: "Bon de livraison introuvable." }, 404);
      const wilayaCode = /Livraison:\s*(\d{2})\s*-/i.exec(delivery.notes ?? "")?.[1];
      if (!wilayaCode) return json({ error: "La wilaya manque sur ce bon de livraison." }, 400);
      if (!delivery.recipient_name || (delivery.recipient_phone ?? "").replace(/\D/g, "").length < 9) return json({ error: "Le nom ou le téléphone du client manque sur ce bon." }, 400);
      const keys = await account(shipment.carrier);

      const { data: wilayas, error: wilayaError } = await caller.from("store_shipping_rates").select("wilaya_code,wilaya_name").eq("store_id", storeId);
      if (wilayaError) throw wilayaError;
      const wilaya = (code: string | null) => (wilayas ?? []).find((item) => item.wilaya_code === code)?.wilaya_name?.replace(/’/g, "'") ?? "";
      const { data: variants, error: variantsError } = await caller.from("product_variants").select("id,size,color,product_id").in("id", items.map((item) => item.variant_id));
      if (variantsError) throw variantsError;
      const { data: products, error: productsError } = await caller.from("products").select("id,name").in("id", (variants ?? []).map((item) => item.product_id));
      if (productsError) throw productsError;

      // Reserve the creation: two clicks, or two people, must not create two paid parcels.
      const now = new Date();
      const { data: reserved, error: reserveError } = await caller.from("delivery_shipments").update({ last_sync_at: now.toISOString() })
        .eq("store_id", storeId).eq("delivery_id", deliveryId).is("tracking_number", null)
        .or(`last_sync_at.is.null,last_sync_at.lt.${new Date(now.getTime() - 90000).toISOString()}`).select("delivery_id");
      if (reserveError) throw reserveError;
      if (!reserved?.length) return json({ error: "Ce colis est déjà créé ou en cours de création. Actualisez la page." }, 409);

      let created;
      try {
        created = await createParcel(shipment.carrier, keys.credentials, {
          reference: `BL-${delivery.delivery_number}`, name: delivery.recipient_name.trim(), phone: delivery.recipient_phone,
          address: delivery.delivery_address || commune, commune, wilayaCode: Number(wilayaCode), wilayaName: wilaya(wilayaCode), fromWilayaName: wilaya(keys.from_wilaya_code),
          products: items.map((item) => {
            const variant = variants?.find((row) => row.id === item.variant_id);
            const name = products?.find((row) => row.id === variant?.product_id)?.name ?? "Article";
            return { name: [name, variant?.size, variant?.color].filter(Boolean).join(" "), quantity: item.quantity, price: Number(item.unit_price) };
          }),
          amount: Number(shipment.cod_amount),
        });
      } catch (error) {
        await caller.from("delivery_shipments").update({ last_sync_at: null }).eq("store_id", storeId).eq("delivery_id", deliveryId);
        throw error;
      }
      const { error: saveError } = await caller.from("delivery_shipments").update({ tracking_number: created.tracking, label_url: created.label, raw_status: created.raw, status: "preparing", last_sync_at: new Date().toISOString() })
        .eq("store_id", storeId).eq("delivery_id", deliveryId);
      if (saveError) return json({ error: `Le colis ${created.tracking} est créé, mais son numéro n'a pas été enregistré. Notez-le dans le suivi.` }, 500);
      return json({ tracking_number: created.tracking });
    }

    if (body.action === "sync") {
      const { data: shipments, error } = await caller.from("delivery_shipments").select("delivery_id,carrier,tracking_number,status,raw_status").eq("store_id", storeId)
        .in("status", ["preparing", "shipped"]).in("carrier", ["yalidine", "zrexpress", "noest"]).not("tracking_number", "is", null)
        .order("last_sync_at", { ascending: true, nullsFirst: true }).limit(SYNC_LIMIT);
      if (error) throw error;
      const accounts = new Map<string, Credentials>();
      const errors = new Set<string>();
      let updated = 0;
      for (const shipment of shipments ?? []) {
        try {
          if (!accounts.has(shipment.carrier)) accounts.set(shipment.carrier, (await account(shipment.carrier)).credentials);
          const { status, raw } = await trackParcel(shipment.carrier, accounts.get(shipment.carrier)!, shipment.tracking_number);
          // An unknown wording is shown as is, without guessing a status.
          const { error: saveError } = await caller.from("delivery_shipments").update({ last_sync_at: new Date().toISOString(), ...(raw ? { raw_status: raw } : {}), ...(status ? { status } : {}) })
            .eq("store_id", storeId).eq("delivery_id", shipment.delivery_id);
          if (saveError) throw saveError;
          if (raw && raw !== shipment.raw_status) updated++;
        } catch (cause) {
          errors.add(cause instanceof CarrierError ? cause.message : "Un colis n'a pas pu être mis à jour.");
        }
      }
      return json({ updated, errors: [...errors] });
    }
    return json({ error: "Action inconnue." }, 400);
  } catch (error) {
    if (error instanceof CarrierError) return json({ error: error.message }, 400);
    console.error("carrier-shipments", error);
    return json({ error: "Une erreur est survenue. Réessayez." }, 500);
  }
});
