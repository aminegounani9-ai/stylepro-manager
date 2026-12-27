// Direct calls to the carriers' own APIs. Field names were checked against the published
// MIT clients relaidz 0.1.0 and @terminaldz/zrexpress-sdk 0.1.1 (npm), not against live accounts.

export type Credentials = Record<string, string>;
export type Parcel = {
  reference: string; name: string; phone: string; address: string; commune: string;
  wilayaCode: number; wilayaName: string; fromWilayaName: string;
  products: { name: string; quantity: number; price: number }[]; amount: number;
};
export type ShipmentStatus = "preparing" | "shipped" | "delivered" | "returned" | "cancelled";
export type Tracking = { status: ShipmentStatus | null; raw: string };
type Fetch = typeof fetch;
type Json = Record<string, unknown>;

export class CarrierError extends Error {}

const text = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
const record = (value: unknown): Json => value && typeof value === "object" ? value as Json : {};
const first = (value: unknown): Json => record(Array.isArray(value) ? value[0] : undefined);
const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const localPhone = (phone: string) => "0" + phone.replace(/\D/g, "").slice(-9);
const productList = (parcel: Parcel) => parcel.products.map((item) => `${item.quantity}x ${item.name}`).join(", ").slice(0, 250);

async function request(fetcher: Fetch, carrier: string, url: string, headers: Record<string, string>, method = "GET", body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url, {
      method, headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new CarrierError(`${carrier} ne répond pas. Réessayez dans quelques minutes.`);
  }
  const answer = await response.json().catch(() => null);
  if (response.ok) return answer;
  if (response.status === 401 || response.status === 403) throw new CarrierError(`${carrier} refuse vos clés. Vérifiez-les dans Paramètres.`);
  if (response.status === 429) throw new CarrierError(`${carrier} limite le nombre de demandes. Réessayez dans une minute.`);
  const detail = record(answer);
  throw new CarrierError(`${carrier} : ${text(detail.message) || text(detail.detail) || text(record(detail.error).message) || text(detail.title) || `erreur ${response.status}`}`);
}

/** The first rule whose words appear wins, so returns are listed before deliveries ("échec livraison"). */
function readStatus(raw: string, rules: [ShipmentStatus, RegExp][]): ShipmentStatus | null {
  const value = plain(raw).replace(/[_-]/g, " ");
  return rules.find(([, pattern]) => pattern.test(value))?.[0] ?? null;
}

const RULES: [ShipmentStatus, RegExp][] = [
  ["cancelled", /annul|cancel/],
  ["preparing", /pas encore|pret a/],
  // A return on its way back, or a failed attempt, is not finished: the parcel is still travelling.
  ["shipped", /tentative|echec liv|failed ?delivery|delivery failed|retour vers|retour en cours|en retour|in ?return|returning|refus|en attente|waiting/],
  ["returned", /^retourne|^echec livraison$|retour confirme|return ?confirmed|^returned|reinjecte|retour (recu|receptionne)/],
  ["shipped", /en livraison|sorti|out ?for ?delivery|in ?delivery/],
  ["delivered", /^livre(d)?$|^delivered|encaisse|collected|recouvert/],
  ["shipped", /expedie|transit|centre|wilaya|hub|ramasse|picked|dispatch|transfert|bureau|pickup/],
  ["preparing", /preparation|recue|received|traitement|processing|confirm|validation|upload|pret|ready|created/],
];
/** Yalidine writes "Echèc livraison" for a parcel definitively going back to the seller. */
export const parseStatus = (carrier: string, raw: string): ShipmentStatus | null =>
  carrier === "yalidine" && /^echec livraison$/.test(plain(raw)) ? "returned" : readStatus(raw, RULES);

const YALIDINE = "https://api.yalidine.app/v1";
const NOEST = "https://app.noest-dz.com/api/public";
const ZR = "https://api.zrexpress.app/api/v1";
const yalidineHeaders = (keys: Credentials) => ({ "X-API-ID": keys.apiId ?? "", "X-API-TOKEN": keys.apiToken ?? "" });
const zrHeaders = (keys: Credentials) => ({ "X-Api-Key": keys.apiKey ?? "", "X-Tenant": keys.tenant ?? "" });

async function zrTerritory(fetcher: Fetch, keys: Credentials, name: string, level: "wilaya" | "commune", parentId?: string) {
  const filters: Json[] = [{ field: "level", operator: "eq", value: level }, { field: "name", operator: "eq", value: name }];
  if (parentId) filters.push({ field: "parentId", operator: "eq", value: parentId });
  const answer = record(await request(fetcher, "ZR Express", `${ZR}/territories/search`, zrHeaders(keys), "POST",
    { advancedFilter: { logic: "and", filters }, pageNumber: 1, pageSize: 1 }));
  const id = text(first(answer.items).id);
  if (!id) throw new CarrierError(`ZR Express ne connaît pas ${level === "wilaya" ? "la wilaya" : "la commune"} « ${name} ». Vérifiez l'orthographe.`);
  return id;
}

export async function createParcel(carrier: string, keys: Credentials, parcel: Parcel, fetcher: Fetch = fetch): Promise<{ tracking: string; label: string | null; raw: string }> {
  if (carrier === "yalidine") {
    const [firstname, ...rest] = parcel.name.split(/\s+/);
    const answer = record(await request(fetcher, "Yalidine", `${YALIDINE}/parcels/`, yalidineHeaders(keys), "POST", [{
      order_id: parcel.reference, from_wilaya_name: parcel.fromWilayaName, firstname, familyname: rest.join(" ") || firstname,
      contact_phone: localPhone(parcel.phone), address: parcel.address, to_commune_name: parcel.commune, to_wilaya_name: parcel.wilayaName,
      product_list: productList(parcel), price: Math.round(parcel.amount), do_insurance: false, declared_value: Math.round(parcel.amount),
      length: 0, width: 0, height: 0, weight: 1, freeshipping: true, is_stopdesk: false, has_exchange: false,
    }]));
    const created = record(answer[parcel.reference] ?? Object.values(answer)[0]);
    const tracking = text(created.tracking);
    if (created.success === false || !tracking) throw new CarrierError(`Yalidine : ${text(created.message) || "colis refusé"}`);
    return { tracking, label: text(created.label) || null, raw: "En préparation" };
  }
  if (carrier === "noest") {
    const auth = { api_token: keys.apiToken, user_guid: keys.userGuid };
    const headers = { Authorization: `Bearer ${keys.apiToken}` };
    const answer = record(await request(fetcher, "Noest", `${NOEST}/create/order`, headers, "POST", {
      ...auth, reference: parcel.reference, client: parcel.name, phone: localPhone(parcel.phone), phone_2: "", adresse: parcel.address,
      wilaya_id: parcel.wilayaCode, commune: parcel.commune, montant: Math.round(parcel.amount), remarque: "", produit: productList(parcel),
      type_id: 1, poids: 1, stop_desk: 0, station_code: "",
    }));
    const tracking = text(answer.tracking);
    if (answer.success === false || !tracking) throw new CarrierError(`Noest : ${text(answer.message) || "colis refusé"}`);
    // Noest keeps a new parcel as a draft until it is validated. A failure here must not lose the tracking number.
    const validated = await request(fetcher, "Noest", `${NOEST}/valid/order`, headers, "POST", { ...auth, tracking }).then(() => true, () => false);
    return { tracking, label: null, raw: validated ? "validation" : "Brouillon : à valider dans votre espace Noest" };
  }
  if (carrier === "zrexpress") {
    const city = await zrTerritory(fetcher, keys, parcel.wilayaName, "wilaya");
    const district = await zrTerritory(fetcher, keys, parcel.commune, "commune", city);
    const created = record(await request(fetcher, "ZR Express", `${ZR}/parcels`, zrHeaders(keys), "POST", {
      customer: { customerId: crypto.randomUUID(), name: parcel.name, phone: { number1: localPhone(parcel.phone), number2: null } },
      deliveryAddress: { cityTerritoryId: city, districtTerritoryId: district, street: parcel.address },
      orderedProducts: parcel.products.map((item) => ({ productName: item.name, unitPrice: item.price, quantity: item.quantity, stockType: "none" })),
      deliveryType: "home", description: productList(parcel), amount: parcel.amount, externalId: parcel.reference,
    }));
    const id = text(created.id);
    if (!id && !text(created.trackingNumber)) throw new CarrierError("ZR Express n'a pas renvoyé de numéro de colis.");
    const details = id ? record(await request(fetcher, "ZR Express", `${ZR}/parcels/${encodeURIComponent(id)}`, zrHeaders(keys)).catch(() => null)) : {};
    return { tracking: text(details.trackingNumber) || text(created.trackingNumber) || id, label: null, raw: text(record(details.state).name) };
  }
  throw new CarrierError("Transporteur inconnu.");
}

export async function trackParcel(carrier: string, keys: Credentials, tracking: string, fetcher: Fetch = fetch): Promise<Tracking> {
  let raw = "";
  if (carrier === "yalidine") {
    const answer = record(await request(fetcher, "Yalidine", `${YALIDINE}/histories/${encodeURIComponent(tracking)}`, yalidineHeaders(keys)));
    const events = (Array.isArray(answer.data) ? answer.data : []).map(record);
    raw = text(events.reduce<Json>((latest, event) => text(event.date_status) > text(latest.date_status) ? event : latest, {}).status);
  } else if (carrier === "noest") {
    const answer = record(await request(fetcher, "Noest", `${NOEST}/get/trackings/info`, { Authorization: `Bearer ${keys.apiToken}` }, "POST",
      { api_token: keys.apiToken, user_guid: keys.userGuid, trackings: [tracking] }));
    const entry = record(answer[tracking]);
    const activity = Array.isArray(entry.activity) ? entry.activity : [];
    raw = text(record(entry.OrderInfo).status) || text(record(activity.at(-1)).event_key) || text(record(activity.at(-1)).event);
  } else if (carrier === "zrexpress") {
    const answer = record(await request(fetcher, "ZR Express", `${ZR}/parcels/${encodeURIComponent(tracking)}`, zrHeaders(keys)));
    raw = text(record(answer.state).name);
  }
  return { raw, status: raw ? parseStatus(carrier, raw) : null };
}

export async function testKeys(carrier: string, keys: Credentials, fetcher: Fetch = fetch): Promise<void> {
  if (carrier === "yalidine") await request(fetcher, "Yalidine", `${YALIDINE}/wilayas/?page_size=1`, yalidineHeaders(keys));
  else if (carrier === "noest") await request(fetcher, "Noest", `${NOEST}/get/wilayas`, { Authorization: `Bearer ${keys.apiToken}` });
  else if (carrier === "zrexpress") await zrTerritory(fetcher, keys, "Alger", "wilaya");
  else throw new CarrierError("Transporteur inconnu.");
}
