alter table public.stock_movements drop constraint stock_movements_movement_type_check;
alter table public.stock_movements add constraint stock_movements_movement_type_check
check (movement_type = any (array['opening','purchase','sale','return','adjustment','transfer_in','transfer_out','damage','delivery_out','reservation','reservation_cancel']::text[]));
