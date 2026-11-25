-- Initial advance can be added by the creator with Clients/Add; later payments require Clients/Edit.
drop policy if exists customer_reservation_payments_insert_clients on public.customer_reservation_payments;
create policy customer_reservation_payments_insert_clients
on public.customer_reservation_payments
for insert to authenticated
with check (
  private.has_store_module_permission(customer_reservation_payments.store_id, 'clients', 'edit')
  or (
    private.has_store_module_permission(customer_reservation_payments.store_id, 'clients', 'add')
    and exists (
      select 1 from public.customer_reservations r
      where r.store_id = customer_reservation_payments.store_id
        and r.id = customer_reservation_payments.reservation_id
        and r.created_by = auth.uid()
    )
    and not exists (
      select 1 from public.customer_reservation_payments existing_payment
      where existing_payment.store_id = customer_reservation_payments.store_id
        and existing_payment.reservation_id = customer_reservation_payments.reservation_id
    )
  )
);
