-- Fonctions de décembre 2026 : vente à crédit, échange, fidélité, dettes fournisseurs,
-- suivi des colis, transporteurs, promotions en ligne et codes promo, pixels publicitaires.
-- À exécuter en une fois dans l'éditeur SQL de Supabase. Le script est relançable et ne supprime
-- aucune donnée : en cas d'erreur, rien n'est appliqué.
begin;

-- ---------------------------------------------------------------- Vente à crédit
create table if not exists public.customer_credits (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  sale_id uuid not null unique references public.sales(id) on delete cascade,
  customer_id uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  due_date date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (store_id, customer_id) references public.customers(store_id, id)
);
create index if not exists customer_credits_store_idx on public.customer_credits(store_id, created_at desc);

-- Un montant négatif rend au client ce qu'il avait déjà payé (retour supérieur à la dette).
create table if not exists public.customer_credit_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  credit_id uuid not null references public.customer_credits(id) on delete cascade,
  amount numeric(12,2) not null check (amount <> 0),
  method text not null check (method in ('cash','card','transfer','other','return')),
  reference text,
  cash_session_id uuid references public.cash_register_sessions(id),
  return_id uuid references public.returns(id) on delete cascade,
  idempotency_key uuid unique,
  received_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists customer_credit_payments_credit_idx on public.customer_credit_payments(credit_id);
create index if not exists customer_credit_payments_session_idx on public.customer_credit_payments(cash_session_id) where cash_session_id is not null;

-- ---------------------------------------------------------------- Fidélité
create table if not exists public.loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid not null,
  sale_id uuid not null unique references public.sales(id) on delete cascade,
  points integer not null check (points > 0),
  value numeric(12,2) not null check (value > 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (store_id, customer_id) references public.customers(store_id, id)
);
create index if not exists loyalty_redemptions_customer_idx on public.loyalty_redemptions(store_id, customer_id);

-- ---------------------------------------------------------------- Dettes fournisseurs
create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  method text not null check (method in ('cash','cashbox','transfer','check','other')),
  reference text,
  cash_session_id uuid references public.cash_register_sessions(id),
  idempotency_key uuid unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists supplier_payments_order_idx on public.supplier_payments(store_id, purchase_order_id);
create index if not exists supplier_payments_session_idx on public.supplier_payments(cash_session_id) where cash_session_id is not null;

-- ---------------------------------------------------------------- Colis et transporteurs
create table if not exists public.delivery_shipments (
  delivery_id uuid primary key references public.deliveries(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  carrier text not null default 'own' check (carrier in ('own','yalidine','zrexpress','noest','other')),
  tracking_number text,
  status text not null default 'preparing' check (status in ('preparing','shipped','delivered','returned','cancelled')),
  raw_status text,
  cod_amount numeric(12,2) not null default 0 check (cod_amount >= 0),
  carrier_fee numeric(12,2) not null default 0 check (carrier_fee >= 0),
  return_fee numeric(12,2) not null default 0 check (return_fee >= 0),
  collected_amount numeric(12,2) check (collected_amount >= 0),
  collected_at timestamptz,
  label_url text,
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists delivery_shipments_store_idx on public.delivery_shipments(store_id, status);

-- Clés des transporteurs : jamais lisibles depuis l'application, seulement par la fonction serveur.
create table if not exists public.store_carrier_accounts (
  store_id uuid not null references public.stores(id) on delete cascade,
  carrier text not null check (carrier in ('yalidine','zrexpress','noest')),
  credentials jsonb not null,
  from_wilaya_code text,
  updated_at timestamptz not null default now(),
  primary key (store_id, carrier)
);
alter table public.store_carrier_accounts enable row level security;
revoke all on public.store_carrier_accounts from public, anon, authenticated;
grant select on public.store_carrier_accounts to service_role;

-- ---------------------------------------------------------------- Codes promo et prix des commandes web
create table if not exists public.store_promo_codes (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  code text not null check (code = upper(btrim(code)) and length(code) between 3 and 30),
  discount_type text not null check (discount_type in ('percent','amount')),
  discount_value numeric(12,2) not null check (discount_value > 0),
  min_total numeric(12,2) not null default 0 check (min_total >= 0),
  expires_at timestamptz,
  max_uses integer check (max_uses > 0),
  used_count integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (store_id, code),
  check (discount_type <> 'percent' or discount_value <= 100)
);

create table if not exists public.web_order_adjustments (
  order_id uuid primary key references public.web_orders(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  lines jsonb not null,
  promo_code text,
  original_subtotal numeric(12,2) not null,
  final_subtotal numeric(12,2) not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- Droits d'accès
-- L'argent n'est modifiable que par les fonctions ci-dessous : ces tables sont en lecture seule.
do $$
declare t record;
begin
  for t in select * from (values
    ('customer_credits', 'clients', 'sales'),
    ('customer_credit_payments', 'clients', 'sales'),
    ('loyalty_redemptions', 'clients', 'sales'),
    ('supplier_payments', 'stock', 'purchases'),
    ('web_order_adjustments', 'web_orders', 'deliveries')
  ) as v(name, module_a, module_b) loop
    execute format('alter table public.%I enable row level security', t.name);
    execute format('revoke all on public.%I from public, anon, authenticated', t.name);
    execute format('grant select on public.%I to authenticated', t.name);
    execute format('drop policy if exists %I on public.%I', t.name || '_read', t.name);
    execute format('create policy %I on public.%I for select to authenticated using (private.has_store_module_permission(store_id, %L, ''view'') or private.has_store_module_permission(store_id, %L, ''view''))',
      t.name || '_read', t.name, t.module_a, t.module_b);
  end loop;

  for t in select * from (values ('delivery_shipments', 'deliveries', ''), ('store_promo_codes', 'promotions', '')) as v(name, module_a, module_b) loop
    execute format('alter table public.%I enable row level security', t.name);
    execute format('revoke all on public.%I from public, anon, authenticated', t.name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t.name);
    execute format('drop policy if exists %I on public.%I', t.name || '_read', t.name);
    execute format('drop policy if exists %I on public.%I', t.name || '_add', t.name);
    execute format('drop policy if exists %I on public.%I', t.name || '_edit', t.name);
    execute format('drop policy if exists %I on public.%I', t.name || '_delete', t.name);
    execute format('create policy %I on public.%I for select to authenticated using (private.has_store_module_permission(store_id, %L, ''view''))', t.name || '_read', t.name, t.module_a);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.has_store_module_permission(store_id, %L, ''add''))', t.name || '_add', t.name, t.module_a);
    execute format('create policy %I on public.%I for update to authenticated using (private.has_store_module_permission(store_id, %L, ''edit'')) with check (private.has_store_module_permission(store_id, %L, ''edit''))', t.name || '_edit', t.name, t.module_a, t.module_a);
    execute format('create policy %I on public.%I for delete to authenticated using (private.has_store_module_permission(store_id, %L, ''delete''))', t.name || '_delete', t.name, t.module_a);
  end loop;
end $$;

-- Un colis ne peut être rattaché qu'à un bon de livraison de la même boutique.
create or replace function private.check_shipment_store() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.deliveries d where d.id = new.delivery_id and d.store_id = new.store_id) then
    raise exception 'Bon de livraison introuvable dans cette boutique.';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.check_shipment_store() from public, anon, authenticated;
drop trigger if exists delivery_shipments_check on public.delivery_shipments;
create trigger delivery_shipments_check before insert or update on public.delivery_shipments
for each row execute function private.check_shipment_store();

-- ---------------------------------------------------------------- Fonctions : crédit et fidélité
create or replace function private.credit_remaining(p_credit_id uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select c.amount - coalesce((select sum(p.amount) from public.customer_credit_payments p where p.credit_id = c.id), 0)
  from public.customer_credits c where c.id = p_credit_id;
$$;
revoke all on function private.credit_remaining(uuid) from public, anon, authenticated;

-- Points = achats nets réellement payés depuis le début du programme, moins les points utilisés.
create or replace function private.loyalty_points(p_store_id uuid, p_customer_id uuid default null)
returns table(customer_id uuid, earned bigint, used bigint)
language sql stable security definer set search_path = '' as $$
  with rules as (
    select nullif(ss.settings->'loyalty'->>'dzd_per_point', '')::numeric as step,
           coalesce(nullif(ss.settings->'loyalty'->>'start_date', '')::date, date '2000-01-01') as since
    from public.store_settings ss
    where ss.store_id = p_store_id and ss.settings->'loyalty'->>'enabled' = 'true'
  ), spent as (
    select s.customer_id, sum(s.total
      - coalesce((select sum(r.total) from public.returns r where r.sale_id = s.id and r.store_id = s.store_id), 0)
      - coalesce((select greatest(0, private.credit_remaining(c.id)) from public.customer_credits c where c.sale_id = s.id), 0)) as net
    from public.sales s, rules
    where s.store_id = p_store_id and s.customer_id is not null and s.status in ('completed','refunded')
      and s.created_at >= rules.since and (p_customer_id is null or s.customer_id = p_customer_id)
    group by s.customer_id
  )
  select spent.customer_id, floor(greatest(0, spent.net) / rules.step)::bigint,
    coalesce((select sum(l.points) from public.loyalty_redemptions l where l.store_id = p_store_id and l.customer_id = spent.customer_id), 0)::bigint
  from spent, rules where rules.step > 0;
$$;
revoke all on function private.loyalty_points(uuid, uuid) from public, anon, authenticated;

create or replace function public.get_loyalty_balances(p_store_id uuid)
returns table(customer_id uuid, earned bigint, used bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.has_store_module_permission(p_store_id, 'clients', 'view') or private.has_store_module_permission(p_store_id, 'sales', 'view')) then
    raise exception 'Permission refusée';
  end if;
  return query select b.customer_id, b.earned, b.used from private.loyalty_points(p_store_id) b;
end $$;

-- Vente avec crédit et/ou points. Le stock et le numéro de facture restent gérés par les fonctions existantes.
create or replace function public.create_pos_sale_extended(
  p_store_id uuid, p_items jsonb, p_customer_id uuid, p_idempotency_key uuid, p_cash_session_id uuid,
  p_payment_method text, p_cash_amount numeric default 0, p_card_amount numeric default 0,
  p_due_date date default null, p_loyalty_points integer default 0
) returns table(sale_id uuid, sale_number bigint, total numeric, item_count integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sale record; v_cash numeric(14,2) := round(coalesce(p_cash_amount, 0), 2); v_card numeric(14,2) := round(coalesce(p_card_amount, 0), 2);
  v_rate numeric; v_value numeric(12,2); v_balance bigint; v_discount numeric;
begin
  if auth.uid() is null then raise exception 'Authentification requise'; end if;
  if (p_payment_method = 'credit' or p_loyalty_points > 0) and not exists (
    select 1 from public.customers c where c.id = p_customer_id and c.store_id = p_store_id
  ) then raise exception 'Choisissez un client enregistré.'; end if;
  if p_loyalty_points < 0 then raise exception 'Nombre de points invalide'; end if;

  if p_loyalty_points > 0 then
    -- Le verrou empêche deux caisses d'utiliser les mêmes points. Le solde est lu avant la vente :
    -- les points qu'elle rapporte ne servent qu'à la suivante.
    perform 1 from public.customers c where c.id = p_customer_id and c.store_id = p_store_id for update;
    select nullif(ss.settings->'loyalty'->>'point_value', '')::numeric into v_rate from public.store_settings ss
    where ss.store_id = p_store_id and ss.settings->'loyalty'->>'enabled' = 'true';
    if v_rate is null or v_rate <= 0 then raise exception 'Le programme de fidélité n''est pas activé.'; end if;
    v_value := round(p_loyalty_points * v_rate, 2);
    select b.earned - b.used into v_balance from private.loyalty_points(p_store_id, p_customer_id) b;
  end if;

  if p_payment_method = 'credit' then
    if not private.lock_open_cash_session_for_user(p_store_id, p_cash_session_id) then
      raise exception 'Ouvrez votre caisse avant de valider une vente.';
    end if;
    select * into v_sale from public.create_pos_sale_cart_idempotent(p_store_id, p_items, p_customer_id, p_idempotency_key);
    if v_cash < 0 or v_card < 0 or v_cash + v_card >= v_sale.total then
      raise exception 'Pour une vente à crédit, l''acompte doit être inférieur au total.';
    end if;
    if not exists (select 1 from public.customer_credits c where c.sale_id = v_sale.sale_id) then
      if v_cash > 0 then insert into public.payments(store_id, sale_id, amount, method, status) values (p_store_id, v_sale.sale_id, v_cash, 'cash', 'received'); end if;
      if v_card > 0 then insert into public.payments(store_id, sale_id, amount, method, status) values (p_store_id, v_sale.sale_id, v_card, 'card', 'received'); end if;
      insert into public.customer_credits(store_id, sale_id, customer_id, amount, due_date, created_by)
      values (p_store_id, v_sale.sale_id, p_customer_id, v_sale.total - v_cash - v_card, p_due_date, auth.uid());
    end if;
  else
    select * into v_sale from public.create_pos_sale_paid_idempotent(
      p_store_id, p_items, p_customer_id, p_idempotency_key, p_cash_session_id, p_payment_method, p_cash_amount, p_card_amount);
  end if;

  if p_loyalty_points > 0 and not exists (select 1 from public.loyalty_redemptions l where l.sale_id = v_sale.sale_id) then
    if p_loyalty_points > coalesce(v_balance, 0) then raise exception 'Ce client n''a pas assez de points.'; end if;
    select coalesce(sum((i->>'discount')::numeric), 0) into v_discount from jsonb_array_elements(p_items) i;
    if v_discount + 0.01 < v_value then raise exception 'La remise ne correspond pas aux points utilisés.'; end if;
    insert into public.loyalty_redemptions(store_id, customer_id, sale_id, points, value, created_by)
    values (p_store_id, p_customer_id, v_sale.sale_id, p_loyalty_points, v_value, auth.uid());
  end if;
  return query select v_sale.sale_id, v_sale.sale_number, v_sale.total, v_sale.item_count;
end $$;

create or replace function public.add_customer_credit_payment(
  p_store_id uuid, p_credit_id uuid, p_amount numeric, p_method text, p_idempotency_key uuid,
  p_cash_session_id uuid default null, p_reference text default null
) returns numeric
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_store_module_permission(p_store_id, 'clients', 'edit') then raise exception 'Vous devez disposer du droit de modification Clients pour enregistrer un règlement.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Le montant doit être supérieur à zéro.'; end if;
  if p_method is null or p_method not in ('cash','card','transfer','other') then raise exception 'Mode de paiement invalide.'; end if;
  perform 1 from public.customer_credits c where c.id = p_credit_id and c.store_id = p_store_id for update;
  if not found then raise exception 'Crédit introuvable.'; end if;
  if exists (select 1 from public.customer_credit_payments p where p.idempotency_key = p_idempotency_key and p.credit_id = p_credit_id) then
    return private.credit_remaining(p_credit_id);
  end if;
  if round(p_amount, 2) > private.credit_remaining(p_credit_id) then raise exception 'Le règlement dépasse le solde restant.'; end if;
  if p_method = 'cash' and not private.lock_open_cash_session_for_user(p_store_id, p_cash_session_id) then
    raise exception 'Ouvrez votre caisse avant d''enregistrer un règlement en espèces.';
  end if;
  insert into public.customer_credit_payments(store_id, credit_id, amount, method, reference, cash_session_id, idempotency_key, received_by)
  values (p_store_id, p_credit_id, round(p_amount, 2), p_method, nullif(btrim(coalesce(p_reference, '')), ''),
    case when p_method = 'cash' then p_cash_session_id end, p_idempotency_key, auth.uid());
  return private.credit_remaining(p_credit_id);
end $$;

-- Retour d'un article vendu à crédit : la dette baisse d'abord, seul l'excédent est rendu en espèces.
create or replace function public.create_pos_return_on_credit(
  p_store_id uuid, p_sale_id uuid, p_items jsonb, p_reason text, p_idempotency_key uuid, p_cash_session_id uuid default null
) returns table(return_id uuid, refund_total numeric, cash_back numeric)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_credit uuid; v_return record; v_left numeric; v_back numeric;
begin
  select c.id into v_credit from public.customer_credits c where c.sale_id = p_sale_id and c.store_id = p_store_id for update;
  if v_credit is null then raise exception 'Cette facture n''est pas à crédit.'; end if;
  v_left := private.credit_remaining(v_credit);
  select * into v_return from public.create_pos_return_paid_idempotent(p_store_id, p_sale_id, p_items, p_reason, p_idempotency_key, 'other');
  if exists (select 1 from public.customer_credit_payments p where p.return_id = v_return.return_id) then
    select coalesce(-sum(p.amount), 0) into v_back from public.customer_credit_payments p where p.return_id = v_return.return_id and p.amount < 0;
    return query select v_return.return_id, v_return.refund_total, v_back; return;
  end if;
  if v_return.refund_total <= 0 then return query select v_return.return_id, v_return.refund_total, 0::numeric; return; end if;
  v_back := greatest(0, v_return.refund_total - v_left);
  insert into public.customer_credit_payments(store_id, credit_id, amount, method, return_id, received_by)
  values (p_store_id, v_credit, v_return.refund_total, 'return', v_return.return_id, auth.uid());
  if v_back > 0 then
    if not private.lock_open_cash_session_for_user(p_store_id, p_cash_session_id) then
      raise exception 'Ouvrez votre caisse : une partie du retour doit être rendue en espèces.';
    end if;
    insert into public.customer_credit_payments(store_id, credit_id, amount, method, return_id, cash_session_id, received_by)
    values (p_store_id, v_credit, -v_back, 'cash', v_return.return_id, p_cash_session_id, auth.uid());
  end if;
  return query select v_return.return_id, v_return.refund_total, v_back;
end $$;

-- ---------------------------------------------------------------- Échange en une seule opération
-- Retour et vente réussissent ensemble ou pas du tout.
create or replace function public.create_pos_exchange_idempotent(
  p_store_id uuid, p_sale_id uuid, p_return_items jsonb, p_reason text, p_new_items jsonb,
  p_idempotency_key uuid, p_cash_session_id uuid, p_method text
) returns table(return_id uuid, refund_total numeric, sale_id uuid, sale_number bigint, sale_total numeric)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_customer uuid; v_return record; v_sale record;
begin
  if p_method is null or p_method not in ('cash','card') then raise exception 'Mode de paiement invalide'; end if;
  select s.customer_id into v_customer from public.sales s where s.id = p_sale_id and s.store_id = p_store_id;
  if not found then raise exception 'Facture introuvable dans cette boutique.'; end if;
  if exists (select 1 from public.customer_credits c where c.sale_id = p_sale_id and private.credit_remaining(c.id) > 0) then
    raise exception 'Cette facture n''est pas entièrement payée : enregistrez un retour simple, puis une nouvelle vente.';
  end if;
  if not private.lock_open_cash_session_for_user(p_store_id, p_cash_session_id) then
    raise exception 'Ouvrez votre caisse avant d''enregistrer un échange.';
  end if;
  select * into v_return from public.create_pos_return_paid_idempotent(p_store_id, p_sale_id, p_return_items, p_reason, p_idempotency_key, p_method);
  select * into v_sale from public.create_pos_sale_paid_idempotent(p_store_id, p_new_items, v_customer, p_idempotency_key, p_cash_session_id, p_method, 0, 0);
  return query select v_return.return_id, v_return.refund_total, v_sale.sale_id, v_sale.sale_number, v_sale.total;
end $$;

-- Heure du serveur : l'inventaire compare les comptages aux ventes, même si l'horloge de l'appareil est fausse.
create or replace function public.get_server_time() returns timestamptz
language sql stable set search_path = '' as $$ select now(); $$;

-- ---------------------------------------------------------------- Règlements fournisseurs
create or replace function public.add_supplier_payment(
  p_store_id uuid, p_purchase_order_id uuid, p_amount numeric, p_method text, p_idempotency_key uuid,
  p_cash_session_id uuid default null, p_reference text default null
) returns numeric
language plpgsql security definer set search_path = '' as $$
declare v_total numeric; v_status text; v_paid numeric;
begin
  if not (private.has_store_module_permission(p_store_id, 'stock', 'edit') or private.has_store_module_permission(p_store_id, 'purchases', 'edit')) then raise exception 'Permission refusée'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Le montant doit être supérieur à zéro.'; end if;
  if p_method is null or p_method not in ('cash','cashbox','transfer','check','other') then raise exception 'Mode de paiement invalide.'; end if;
  select o.total, o.status into v_total, v_status from public.purchase_orders o where o.id = p_purchase_order_id and o.store_id = p_store_id for update;
  if not found then raise exception 'Bon d''achat introuvable.'; end if;
  if v_status in ('draft','cancelled') then raise exception 'Confirmez la commande avant d''enregistrer un paiement.'; end if;
  select coalesce(sum(p.amount), 0) into v_paid from public.supplier_payments p where p.purchase_order_id = p_purchase_order_id;
  if exists (select 1 from public.supplier_payments p where p.idempotency_key = p_idempotency_key) then return v_total - v_paid; end if;
  if v_paid + round(p_amount, 2) > v_total then raise exception 'Le paiement dépasse le reste dû.'; end if;
  if p_method = 'cashbox' and not private.lock_open_cash_session_for_user(p_store_id, p_cash_session_id) then
    raise exception 'Ouvrez votre caisse avant de payer un fournisseur avec l''argent du tiroir.';
  end if;
  insert into public.supplier_payments(store_id, purchase_order_id, amount, method, reference, cash_session_id, idempotency_key, created_by)
  values (p_store_id, p_purchase_order_id, round(p_amount, 2), p_method, nullif(btrim(coalesce(p_reference, '')), ''),
    case when p_method = 'cashbox' then p_cash_session_id end, p_idempotency_key, auth.uid());
  return v_total - v_paid - round(p_amount, 2);
end $$;

-- Corriger une erreur de saisie, tant que la caisse concernée n'est pas clôturée.
create or replace function public.cancel_payment_entry(p_store_id uuid, p_kind text, p_payment_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_session uuid; v_method text;
begin
  if not private.has_store_role(p_store_id, array['admin','manager']::text[]) then raise exception 'Seul un responsable peut annuler un paiement.'; end if;
  if p_kind = 'credit' then
    select p.cash_session_id, p.method into v_session, v_method from public.customer_credit_payments p where p.id = p_payment_id and p.store_id = p_store_id and p.return_id is null;
  elsif p_kind = 'supplier' then
    select p.cash_session_id, p.method into v_session, v_method from public.supplier_payments p where p.id = p_payment_id and p.store_id = p_store_id;
  end if;
  if v_method is null then raise exception 'Paiement introuvable.'; end if;
  if v_session is not null then
    perform 1 from public.cash_register_sessions s where s.id = v_session and s.status = 'open' for update;
    if not found then raise exception 'La caisse de ce paiement est déjà clôturée.'; end if;
  end if;
  if p_kind = 'credit' then delete from public.customer_credit_payments where id = p_payment_id;
  else delete from public.supplier_payments where id = p_payment_id; end if;
end $$;

-- ---------------------------------------------------------------- Clés des transporteurs
create or replace function public.save_carrier_account(p_store_id uuid, p_carrier text, p_credentials jsonb, p_from_wilaya_code text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_store_role(p_store_id, array['admin','manager']::text[]) then raise exception 'Seul un responsable peut modifier les transporteurs.'; end if;
  if p_credentials is null then
    delete from public.store_carrier_accounts where store_id = p_store_id and carrier = p_carrier; return;
  end if;
  insert into public.store_carrier_accounts(store_id, carrier, credentials, from_wilaya_code) values (p_store_id, p_carrier, p_credentials, p_from_wilaya_code)
  on conflict (store_id, carrier) do update set credentials = excluded.credentials, from_wilaya_code = excluded.from_wilaya_code, updated_at = now();
end $$;

create or replace function public.list_carrier_accounts(p_store_id uuid) returns table(carrier text, from_wilaya_code text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_store_member(p_store_id) then raise exception 'Permission refusée'; end if;
  return query select a.carrier, a.from_wilaya_code, a.updated_at from public.store_carrier_accounts a where a.store_id = p_store_id;
end $$;

-- ---------------------------------------------------------------- Promotions en ligne
create or replace function public.get_public_promotions(p_store_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'discount_type', p.discount_type, 'discount_value', p.discount_value, 'end_at', p.end_at,
    'product_ids', (select coalesce(jsonb_agg(pp.product_id), '[]'::jsonb) from public.promotion_products pp where pp.promotion_id = p.id and pp.store_id = p.store_id))), '[]'::jsonb)
  from public.promotions p where p.store_id = p_store_id and p.is_active and p.start_at <= now() and p.end_at >= now();
$$;

-- Prix d'un panier web : la même règle que la caisse (meilleure promotion par article), puis le code promo.
create or replace function private.price_web_order(p_store_id uuid, p_items jsonb, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_lines jsonb; v_original numeric; v_promo numeric; v_code record; v_ratio numeric := 1; v_final numeric; v_error text;
begin
  select jsonb_agg(jsonb_build_object('variant_id', x.id, 'quantity', x.quantity, 'original_price', x.sale_price, 'price', x.sale_price - x.discount)),
    coalesce(sum(x.sale_price * x.quantity), 0), coalesce(sum((x.sale_price - x.discount) * x.quantity), 0)
  into v_lines, v_original, v_promo
  from (
    select v.id, i.quantity, v.sale_price::numeric as sale_price, coalesce((
      select max(case when p.discount_type = 'percent' then round(v.sale_price * least(100, greatest(0, p.discount_value)) / 100, 2) else least(v.sale_price, greatest(0, p.discount_value)) end)
      from public.promotions p join public.promotion_products pp on pp.promotion_id = p.id and pp.store_id = p.store_id
      where p.store_id = p_store_id and pp.product_id = v.product_id and p.is_active and p.start_at <= now() and p.end_at >= now()), 0)::numeric as discount
    from (select (e->>'variant_id')::uuid as variant_id, sum((e->>'quantity')::integer) as quantity from jsonb_array_elements(p_items) e group by 1) i
    join public.product_variants v on v.id = i.variant_id and v.store_id = p_store_id
  ) x;
  v_final := v_promo;
  if nullif(btrim(coalesce(p_code, '')), '') is not null then
    select * into v_code from public.store_promo_codes c where c.store_id = p_store_id and c.code = upper(btrim(p_code)) and c.is_active
      and (c.expires_at is null or c.expires_at >= now()) and (c.max_uses is null or c.used_count < c.max_uses);
    if not found then v_error := 'Ce code promo n''est pas valable.';
    elsif v_promo < v_code.min_total then v_error := 'Le panier est trop petit pour ce code promo.';
    elsif v_promo > 0 then
      v_ratio := case when v_code.discount_type = 'percent' then 1 - v_code.discount_value / 100 else greatest(0, v_promo - v_code.discount_value) / v_promo end;
      select jsonb_agg(l || jsonb_build_object('price', round((l->>'price')::numeric * v_ratio, 2))),
        sum(round((l->>'price')::numeric * v_ratio, 2) * (l->>'quantity')::integer) into v_lines, v_final from jsonb_array_elements(v_lines) l;
    end if;
  end if;
  return jsonb_build_object('lines', coalesce(v_lines, '[]'::jsonb), 'original_subtotal', v_original, 'promotion_subtotal', v_promo, 'final_subtotal', v_final,
    'code', case when v_error is null and nullif(btrim(coalesce(p_code, '')), '') is not null then upper(btrim(p_code)) end, 'code_error', v_error);
end $$;
revoke all on function private.price_web_order(uuid, jsonb, text) from public, anon, authenticated;

create or replace function public.quote_web_order(p_store_id uuid, p_items jsonb, p_promo_code text default null) returns jsonb
language sql stable security definer set search_path = '' as $$ select private.price_web_order(p_store_id, p_items, p_promo_code); $$;

create or replace function public.submit_web_order_with_promotions(
  p_store_id uuid, p_customer_name text, p_customer_phone text, p_customer_note text, p_delivery_address text, p_items jsonb, p_promo_code text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_price jsonb; v_order jsonb; v_id uuid;
begin
  v_price := private.price_web_order(p_store_id, p_items, p_promo_code);
  if v_price->>'code_error' is not null then raise exception '%', v_price->>'code_error'; end if;
  if v_price->>'code' is not null then
    update public.store_promo_codes c set used_count = c.used_count + 1
    where c.store_id = p_store_id and c.code = v_price->>'code' and (c.max_uses is null or c.used_count < c.max_uses);
    if not found then raise exception 'Ce code promo n''est pas valable.'; end if;
  end if;
  select to_jsonb(r) into v_order from public.submit_web_order(p_store_id => p_store_id, p_customer_name => p_customer_name, p_customer_phone => p_customer_phone,
    p_customer_note => p_customer_note, p_delivery_address => p_delivery_address, p_items => p_items) r;
  if (v_price->>'final_subtotal')::numeric < (v_price->>'original_subtotal')::numeric then
    select o.id into v_id from public.web_orders o where o.store_id = p_store_id and o.order_number::text = v_order->>'order_number' order by o.created_at desc limit 1;
    if v_id is null then raise exception 'La réduction n''a pas pu être appliquée. Réessayez.'; end if;
    insert into public.web_order_adjustments(order_id, store_id, lines, promo_code, original_subtotal, final_subtotal)
    values (v_id, p_store_id, v_price->'lines', v_price->>'code', (v_price->>'original_subtotal')::numeric, (v_price->>'final_subtotal')::numeric);
  end if;
  return v_order || jsonb_build_object('final_subtotal', v_price->'final_subtotal');
end $$;

-- Reporte les prix réduits sur le bon de livraison créé depuis la commande.
create or replace function public.apply_web_order_prices(p_order_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_store uuid; v_delivery uuid;
begin
  select o.store_id, o.delivery_id into v_store, v_delivery from public.web_orders o where o.id = p_order_id;
  if v_store is null or not (private.has_store_module_permission(v_store, 'web_orders', 'edit') or private.has_store_module_permission(v_store, 'deliveries', 'edit')) then
    raise exception 'Permission refusée';
  end if;
  update public.delivery_items di set unit_price = (l->>'price')::numeric
  from public.web_order_adjustments a cross join lateral jsonb_array_elements(a.lines) l
  where a.order_id = p_order_id and di.delivery_id = v_delivery and di.store_id = v_store and di.variant_id = (l->>'variant_id')::uuid
    and exists (select 1 from public.deliveries d where d.id = v_delivery and d.status = 'draft');
end $$;

-- ---------------------------------------------------------------- Page publique : thème et pixels publicitaires
create or replace function public.get_public_store_identity(p_store_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('logo_url', profile.logo_url, 'phone', profile.phone, 'address', profile.address, 'whatsapp', profile.whatsapp,
    'landing_theme', settings.settings->>'landing_theme', 'meta_pixel_id', settings.settings->>'meta_pixel_id', 'tiktok_pixel_id', settings.settings->>'tiktok_pixel_id')
  from public.stores as store
  left join public.store_print_profiles as profile on profile.store_id = store.id
  left join public.store_settings as settings on settings.store_id = store.id
  where store.id = p_store_id;
$$;

-- ---------------------------------------------------------------- Clôture de caisse
CREATE OR REPLACE FUNCTION public.close_cash_register(p_session_id uuid, p_counted_cash numeric, p_note text DEFAULT NULL::text)
 RETURNS TABLE(session_id uuid, opening_float numeric, cash_sales numeric, cash_expenses numeric, cash_refunds numeric, expected_cash numeric, counted_cash numeric, cash_difference numeric, closed_at timestamp with time zone, total_sales numeric, sales_returns numeric, cost_of_goods_sold numeric, gross_profit numeric, total_expenses numeric, net_profit numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_session public.cash_register_sessions;
 v_cash_sales numeric(14,2); v_cash_customer_advances numeric(14,2); v_cash_expenses numeric(14,2); v_cash_refunds numeric(14,2); v_expected numeric(14,2);
 v_total_sales numeric(14,2); v_returns numeric(14,2); v_cogs numeric(14,2); v_restock_cost numeric(14,2);
 v_total_expenses numeric(14,2); v_gross_profit numeric(14,2); v_net_profit numeric(14,2);
 v_now timestamptz:=now();
begin
 if auth.uid() is null then raise exception 'Authentification requise'; end if;
 if p_counted_cash is null or p_counted_cash < 0 then raise exception 'Comptage de caisse invalide'; end if;
 select * into v_session from public.cash_register_sessions where id=p_session_id for update;
 if not found then raise exception 'Session de caisse introuvable'; end if;
 if v_session.status <> 'open' then raise exception 'Cette session est déjà clôturée'; end if;
 if v_session.cashier_id <> auth.uid() and not private.has_store_role(v_session.store_id,array['admin','manager']::text[]) then raise exception 'Seul le caissier ou un responsable peut clôturer cette caisse'; end if;

 select coalesce(sum(pay.amount),0)::numeric(14,2) into v_cash_sales
 from public.payments pay join public.sales s on s.id=pay.sale_id and s.store_id=pay.store_id
 where pay.store_id=v_session.store_id and s.cashier_id=v_session.cashier_id
 and pay.method='cash' and pay.status='received' and pay.created_at>=v_session.opened_at and pay.created_at<=v_now
 and s.status in ('completed','refunded');

 select coalesce(sum(p.amount),0)::numeric(14,2) into v_cash_customer_advances
 from public.customer_reservation_payments p
 where p.store_id=v_session.store_id and p.received_by=v_session.cashier_id
 and p.method='cash' and p.cash_session_id=v_session.id
 and p.created_at>=v_session.opened_at and p.created_at<=v_now;

 select coalesce(sum(e.amount),0)::numeric(14,2) into v_cash_expenses
 from public.expenses e where e.store_id=v_session.store_id and e.created_by=v_session.cashier_id
 and e.payment_source='cashbox' and e.created_at>=v_session.opened_at and e.created_at<=v_now;

 select coalesce(sum(r.total),0)::numeric(14,2) into v_cash_refunds
 from public.returns r where r.store_id=v_session.store_id and r.processed_by=v_session.cashier_id
 and r.refund_method='cash' and r.created_at>=v_session.opened_at and r.created_at<=v_now;

 -- Versements des clients à crédit, et sommes rendues quand un retour dépasse la dette.
 select v_cash_customer_advances+coalesce(sum(p.amount) filter (where p.amount>0),0),
        v_cash_refunds-coalesce(sum(p.amount) filter (where p.amount<0),0)
 into v_cash_customer_advances,v_cash_refunds
 from public.customer_credit_payments p where p.cash_session_id=v_session.id and p.method='cash';
 -- Fournisseurs payés avec l'argent du tiroir : une sortie d'espèces, mais pas une charge de plus
 -- (le coût des articles est déjà compté dans la marge).
 select v_cash_expenses+coalesce(sum(p.amount),0) into v_cash_expenses
 from public.supplier_payments p where p.cash_session_id=v_session.id;

 select coalesce(sum(s.total),0)::numeric(14,2) into v_total_sales
 from public.sales s where s.store_id=v_session.store_id and s.cashier_id=v_session.cashier_id
 and s.status in ('completed','refunded') and coalesce(s.completed_at,s.created_at)>=v_session.opened_at
 and coalesce(s.completed_at,s.created_at)<=v_now;

 select coalesce(sum(r.total),0)::numeric(14,2) into v_returns
 from public.returns r where r.store_id=v_session.store_id and r.processed_by=v_session.cashier_id
 and r.created_at>=v_session.opened_at and r.created_at<=v_now;

 select coalesce(sum(si.unit_cost*si.quantity),0)::numeric(14,2) into v_cogs
 from public.sale_items si join public.sales s on s.id=si.sale_id and s.store_id=si.store_id
 where s.store_id=v_session.store_id and s.cashier_id=v_session.cashier_id
 and s.status in ('completed','refunded') and coalesce(s.completed_at,s.created_at)>=v_session.opened_at
 and coalesce(s.completed_at,s.created_at)<=v_now;

 select coalesce(sum(ri.quantity*si.unit_cost),0)::numeric(14,2) into v_restock_cost
 from public.return_items ri join public.returns r on r.id=ri.return_id and r.store_id=ri.store_id
 join public.sale_items si on si.id=ri.sale_item_id and si.store_id=ri.store_id
 join public.sales s on s.id=si.sale_id and s.store_id=si.store_id
 where r.store_id=v_session.store_id and r.processed_by=v_session.cashier_id
 and r.created_at>=v_session.opened_at and r.created_at<=v_now and ri.restock=true
 and s.cashier_id=v_session.cashier_id and coalesce(s.completed_at,s.created_at)>=v_session.opened_at
 and coalesce(s.completed_at,s.created_at)<=v_now;

 select coalesce(sum(e.amount),0)::numeric(14,2) into v_total_expenses
 from public.expenses e where e.store_id=v_session.store_id and e.created_by=v_session.cashier_id
 and e.created_at>=v_session.opened_at and e.created_at<=v_now;

 v_cogs:=greatest(0,v_cogs-v_restock_cost);
 v_gross_profit:=v_total_sales-v_returns-v_cogs;
 v_net_profit:=v_gross_profit-v_total_expenses;
 v_expected:=v_session.opening_float+v_cash_sales+v_cash_customer_advances-v_cash_expenses-v_cash_refunds;

 update public.cash_register_sessions set status='closed',closed_at=v_now,closing_cash_count=p_counted_cash,
 cash_sales=v_cash_sales,cash_customer_advances=v_cash_customer_advances,cash_expenses=v_cash_expenses,cash_refunds=v_cash_refunds,expected_cash=v_expected,
 cash_difference=p_counted_cash-v_expected,total_sales=v_total_sales,sales_returns=v_returns,
 cost_of_goods_sold=v_cogs,gross_profit=v_gross_profit,total_expenses=v_total_expenses,net_profit=v_net_profit,
 closed_by=auth.uid(),closing_note=nullif(trim(p_note),'')
 where id=p_session_id;

 return query select p_session_id,v_session.opening_float,v_cash_sales,v_cash_expenses,v_cash_refunds,v_expected,
 p_counted_cash,p_counted_cash-v_expected,v_now,v_total_sales,v_returns,v_cogs,v_gross_profit,v_total_expenses,v_net_profit;
end $function$;

-- ---------------------------------------------------------------- Qui peut appeler quoi
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as signature, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('get_loyalty_balances','create_pos_sale_extended','add_customer_credit_payment','create_pos_return_on_credit',
      'create_pos_exchange_idempotent','add_supplier_payment','cancel_payment_entry','save_carrier_account','list_carrier_accounts','apply_web_order_prices','close_cash_register',
      'get_public_promotions','quote_web_order','submit_web_order_with_promotions','get_public_store_identity') loop
    execute format('revoke all on function %s from public, anon', f.signature);
    execute format('grant execute on function %s to authenticated', f.signature);
    if f.proname in ('get_public_promotions','quote_web_order','submit_web_order_with_promotions','get_public_store_identity') then
      execute format('grant execute on function %s to anon', f.signature);
    end if;
  end loop;
end $$;

commit;

-- Rend les nouvelles fonctions visibles tout de suite pour l'application.
notify pgrst, 'reload schema';
