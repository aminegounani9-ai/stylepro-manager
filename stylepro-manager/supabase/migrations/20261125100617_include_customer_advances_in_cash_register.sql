-- Keep customer cash advances tied to the cashier session and included in the till balance.
alter table public.cash_register_sessions
  add column if not exists cash_customer_advances numeric(14,2) not null default 0 check (cash_customer_advances >= 0);
alter table public.customer_reservation_payments
  add column if not exists cash_session_id uuid references public.cash_register_sessions(id);
create index if not exists customer_reservation_payments_cash_session_idx
  on public.customer_reservation_payments(cash_session_id, created_at)
  where cash_session_id is not null;

drop function public.create_customer_reservation(uuid,text,text,text,integer,numeric,numeric,numeric,text,uuid,text,text,date,text);
CREATE FUNCTION public.create_customer_reservation(p_store_id uuid, p_customer_name text, p_customer_phone text, p_item_description text, p_quantity integer, p_unit_price numeric, p_total_amount numeric, p_advance_amount numeric, p_payment_method text, p_variant_id uuid DEFAULT NULL::uuid, p_size text DEFAULT NULL::text, p_color text DEFAULT NULL::text, p_expected_date date DEFAULT NULL::date, p_notes text DEFAULT NULL::text, p_cash_session_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(reservation_id uuid, reservation_number bigint, customer_id uuid, payment_id uuid)
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private'
AS $function$
declare
  v_customer_id uuid;
  v_reservation_id uuid;
  v_reservation_number bigint;
  v_payment_id uuid;
  v_phone_digits text;
begin
  if auth.uid() is null then raise exception 'Authentification requise.'; end if;
  if not private.has_store_module_permission(p_store_id, 'clients', 'add') then
    raise exception 'Vous n’avez pas l’autorisation de créer un bon d’arrhes.';
  end if;
  if length(btrim(coalesce(p_customer_name,''))) < 2 then raise exception 'Le nom du client est obligatoire.'; end if;
  if length(btrim(coalesce(p_customer_phone,''))) < 5 then raise exception 'Le numéro de téléphone est obligatoire.'; end if;
  if length(btrim(coalesce(p_item_description,''))) < 2 then raise exception 'La désignation de l’article est obligatoire.'; end if;
  if p_quantity is null or p_quantity < 1 then raise exception 'La quantité doit être supérieure à zéro.'; end if;
  if p_unit_price is null or p_unit_price < 0 or p_total_amount is null or p_total_amount <= 0 then
    raise exception 'Le prix et le montant total sont invalides.';
  end if;
  if p_advance_amount is null or p_advance_amount <= 0 or p_advance_amount > p_total_amount then
    raise exception 'L’avance doit être positive et ne peut pas dépasser le montant total.';
  end if;
  if p_payment_method not in ('cash','card','transfer','other') then raise exception 'Mode de paiement invalide.'; end if;
  if p_payment_method = 'cash' and not exists (
    select 1 from public.cash_register_sessions
    where id = p_cash_session_id and store_id = p_store_id
      and cashier_id = auth.uid() and status = 'open'
  ) then raise exception 'Ouvrez votre caisse avant d’enregistrer une avance en espèces.'; end if;

  v_phone_digits := regexp_replace(coalesce(p_customer_phone,''), '[^0-9]', '', 'g');
  select c.id into v_customer_id
  from public.customers c
  where c.store_id = p_store_id
    and regexp_replace(coalesce(c.phone,''), '[^0-9]', '', 'g') = v_phone_digits
  order by c.created_at asc
  limit 1;

  if v_customer_id is null then
    insert into public.customers(store_id, full_name, phone)
    values (p_store_id, btrim(p_customer_name), btrim(p_customer_phone))
    returning id into v_customer_id;
  end if;

  insert into public.customer_reservations(
    store_id, customer_id, variant_id, item_description, quantity,
    size, color, unit_price, total_amount, expected_date, notes, created_by
  )
  values (
    p_store_id, v_customer_id, p_variant_id, btrim(p_item_description), p_quantity,
    nullif(btrim(coalesce(p_size,'')),''), nullif(btrim(coalesce(p_color,'')),''),
    p_unit_price, p_total_amount, p_expected_date, nullif(btrim(coalesce(p_notes,'')),''), auth.uid()
  )
  returning id, customer_reservations.reservation_number into v_reservation_id, v_reservation_number;

  insert into public.customer_reservation_payments(store_id, reservation_id, amount, method, received_by, cash_session_id)
  values (p_store_id, v_reservation_id, p_advance_amount, p_payment_method, auth.uid(), case when p_payment_method = 'cash' then p_cash_session_id else null end)
  returning id into v_payment_id;

  return query select v_reservation_id, v_reservation_number, v_customer_id, v_payment_id;
end;
$function$;
revoke all on function public.create_customer_reservation(uuid,text,text,text,integer,numeric,numeric,numeric,text,uuid,text,text,date,text,uuid) from public, anon;
grant execute on function public.create_customer_reservation(uuid,text,text,text,integer,numeric,numeric,numeric,text,uuid,text,text,date,text,uuid) to authenticated;

drop function public.add_customer_reservation_payment(uuid,uuid,numeric,text,text);
CREATE FUNCTION public.add_customer_reservation_payment(p_store_id uuid, p_reservation_id uuid, p_amount numeric, p_method text, p_reference text DEFAULT NULL::text, p_cash_session_id uuid DEFAULT NULL::uuid)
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
  if not (
    private.has_store_module_permission(p_store_id, 'clients', 'add')
    or private.has_store_module_permission(p_store_id, 'clients', 'edit')
  ) then
    raise exception 'Vous n’avez pas l’autorisation d’enregistrer un règlement.';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Le montant doit être supérieur à zéro.'; end if;
  if p_method not in ('cash','card','transfer','other') then raise exception 'Mode de paiement invalide.'; end if;
  if p_method = 'cash' and not exists (
    select 1 from public.cash_register_sessions
    where id = p_cash_session_id and store_id = p_store_id
      and cashier_id = auth.uid() and status = 'open'
  ) then raise exception 'Ouvrez votre caisse avant d’enregistrer un règlement en espèces.'; end if;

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
revoke all on function public.add_customer_reservation_payment(uuid,uuid,numeric,text,text,uuid) from public, anon;
grant execute on function public.add_customer_reservation_payment(uuid,uuid,numeric,text,text,uuid) to authenticated;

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
