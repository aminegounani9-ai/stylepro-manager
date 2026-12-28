export const MOVEMENT_LABELS: Record<string, string> = {
  in: 'Entrée', out: 'Sortie', adjustment: 'Correction inventaire', opening: 'Stock initial', purchase: 'Entrée de stock',
  sale: 'Vente', return: 'Retour client', transfer_in: 'Transfert entrant', transfer_out: 'Transfert sortant',
  damage: 'Sortie de stock', delivery_out: 'Sortie livraison', reservation: 'Réservation', reservation_cancel: 'Réservation annulée',
}

export const STOCK_LOCATIONS = {
  boutique: '5f2ccda1-58c1-4282-997b-309698834ad7',
  reserve: 'd67f391c-a873-4b56-a8db-0e709117eae6',
} as const
export type StockPlace = keyof typeof STOCK_LOCATIONS
export const PLACE_LABELS: Record<StockPlace, string> = { boutique: 'Boutique', reserve: 'Réserve' }

export type StockVariant = {
  id: string; product_id: string; sku: string; barcode: string | null; qr_token: string | null
  size: string | null; color: string | null; purchase_cost: number; sale_price: number; min_stock: number
}
export type StockLevels = Record<string, { boutique: number; reserve: number }>
