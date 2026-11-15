# StylePro Manager — Gestion des achats (phase 1)

## Objectif
Deliver a production-ready purchasing workflow for each store, integrated with the existing catalogue, suppliers, stock locations, expenses/payments, audit log, printing and role permissions.

## Non-negotiable preservation rules
- Do not drop, rename, truncate, recreate, or bulk-update existing tables or records.
- Do not replace the current schema with a new schema.
- Reuse the existing `suppliers`, `purchase_orders`, `products`, `product_variants`, `stock_locations`, `stock_movements`, `expenses`, `payments`, `profiles`, and `audit_logs` objects where their live definitions support the workflow.
- Any missing capability must be added only through additive, backwards-compatible migrations after the live schema and RLS policies have been inspected.
- Every business record must be scoped by `store_id`; never trust a client-supplied store ID without server-side membership validation.
- Do not increase stock when a purchase order is merely drafted or approved. Increase stock only when a receipt is confirmed, and only for the quantities actually received.
- Use a transaction/RPC for receipt confirmation so receipt, stock movement, purchase status and audit trail cannot partially succeed.
- Keep current sales, inventory, Atelier, delivery, cash register, expenses, web orders, printing, offline sync and mobile flows unchanged.

## Phase 1 — Functional scope

### 1. Supplier directory
- Reuse the existing supplier records.
- Search/filter by name, phone, category and active status.
- Supplier profile: contact details, purchase history, outstanding balance and payment history, only where supported by current columns.
- Prevent duplicate suppliers within the same store using normalized name/phone checks in the UI; do not silently merge records.

### 2. Purchase order creation
- Generate a human-readable order number per store.
- Select supplier, order date, expected delivery date, currency and destination stock location.
- Add multiple product variants with SKU/barcode, size, color, ordered quantity, purchase unit cost, discount and tax only if the existing business model supports them.
- Calculate subtotal, discounts, taxes, shipping/extra costs and grand total with explicit rounding.
- Save as draft; allow edit/cancel subject to permissions and state.
- Print/preview a professional A4 purchase order with boutique identity, supplier details, order number, item lines, totals, notes and signature areas.

### 3. Approval and status lifecycle
- Draft → Submitted → Approved → Partially received → Received.
- Cancelled orders remain in history and must never affect stock.
- Restrict approval and cancellation by server-enforced role permissions.
- Record actor and timestamp for each state transition.

### 4. Goods receipt
- Receive all or part of an order.
- Validate received quantities against outstanding quantities; require an explicit reason for over-receipt or damaged/rejected goods if that exception is supported.
- Select Boutique or Réserve as the destination.
- Confirm receipt atomically: create stock movement records, update received quantities/status and write audit log.
- Retry safely with an idempotency key to avoid duplicate stock on network retries.
- Provide a printable A4/thermal goods-received note.

### 5. Supplier invoices and payments
- Record supplier invoice number/date and due date if the existing schema supports it.
- Support partial payments and payment methods only through existing payment/accounting structures.
- Show ordered, received, invoiced and paid totals separately.
- Do not create a fake cash-register expense for inventory purchases; preserve accounting classification and avoid double-counting in cash summaries.

### 6. Reporting
- Purchases by period, supplier, product and status.
- Outstanding supplier balances and due invoices.
- Ordered vs received quantities.
- Purchase cost history by SKU/variant.
- Export CSV and professional A4 PDF/print preview with store identity and selected filters.

### 7. Permissions
- Add a dedicated `purchases` module key to the existing module-permission system only after inspecting its enum/constraints/default grants and user-management UI.
- Respect can_view/can_add/can_edit/can_delete at the UI and server/RPC layer.
- Do not grant all users access by default without an explicit policy decision.

## Phase 2 — Integration
- Catalogue: product/variant picker and purchase-cost update policy.
- Stock: receipt destination and movement history.
- Suppliers: shared supplier directory, not a duplicate table.
- Expenses/cash: supplier payment tracking without duplicate expense entries.
- Printing: A4 purchase order, A4/thermal receipt note, CSV exports.
- Offline: queue only safe draft operations; never optimistically finalize a receipt without server confirmation. Reuse the existing idempotency/sync conventions.
- Mobile: supplier/order lookup and barcode scanning as a later increment.

## Implementation gates (must pass before coding against the database)
1. Read live table columns, types, constraints, indexes, foreign keys and RLS policies for all tables above.
2. Compare live schema against checked-in migrations and identify schema drift.
3. Read current `APP_MODULE_FOR_VIEW`, sidebar, module-permission seed/defaults and `manage-users` authorization logic.
4. Confirm the actual supplier and purchase-order column names and whether receipt/payment tables or RPCs already exist.
5. Prepare an additive migration only for verified gaps; no migration is run until reviewed.
6. Implement and test purchase order, partial receipt, idempotent receipt, RLS isolation across two stores, role restrictions, printing and build.
7. Verify web, Windows desktop and Android/mobile builds after integration.

## Current inspection status
- Repository code and checked-in migration filenames were inspected.
- The frontend currently has no dedicated purchases view in its `currentView` union/sidebar mapping.
- The app already uses a store-scoped module-permission service and server RPCs for critical stock operations; the purchasing workflow should follow those conventions.
- The existing repository includes supplier and purchase-order concepts in the product data model, but the checked-in migrations do not provide the complete base schema for those tables.
- Live Supabase schema/RLS inspection was attempted but the connected Supabase tool returned a permission error. Therefore no database migration or purchase workflow code has been committed yet. Live schema access is required before safely binding the UI to exact columns or changing permissions.
