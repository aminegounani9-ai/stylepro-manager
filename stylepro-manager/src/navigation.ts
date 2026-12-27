import type { LucideIcon } from 'lucide-react'
import {
  BadgePercent, Boxes, ChartNoAxesCombined, ContactRound, Factory, Gauge, Globe2, House, Landmark, LayoutGrid, QrCode,
  Scissors, ShoppingBag, ShoppingBasket, SlidersHorizontal, Smartphone, Truck, Undo2, Wallet, Warehouse,
} from 'lucide-react'

export type ViewKey =
  | 'dashboard' | 'mobileBoutique' | 'catalogue' | 'atelier' | 'livraisons' | 'stock' | 'sales' | 'webOrders' | 'returns'
  | 'customers' | 'statistics' | 'labels' | 'promotions' | 'expenses' | 'financial' | 'purchases' | 'settings'

export type NavModule = { view: ViewKey; label: string; icon: LucideIcon }
export type NavSpace = { key: string; label: string; icon: LucideIcon; modules: NavModule[] }

/** The workspace is organised as six spaces; the modules of a space are its tabs. */
export const NAV_SPACES: NavSpace[] = [
  { key: 'home', label: 'Accueil', icon: House, modules: [
    { view: 'dashboard', label: 'Tableau de bord', icon: Gauge },
    { view: 'mobileBoutique', label: 'Accès rapides', icon: Smartphone },
  ] },
  { key: 'sell', label: 'Ventes', icon: ShoppingBasket, modules: [
    { view: 'sales', label: 'Caisse', icon: ShoppingBasket },
    { view: 'webOrders', label: 'Commandes web', icon: Globe2 },
    { view: 'livraisons', label: 'Livraisons', icon: Truck },
    { view: 'returns', label: 'Retours', icon: Undo2 },
    { view: 'customers', label: 'Clients', icon: ContactRound },
  ] },
  { key: 'products', label: 'Produits', icon: Boxes, modules: [
    { view: 'catalogue', label: 'Catalogue', icon: LayoutGrid },
    { view: 'stock', label: 'Stock', icon: Warehouse },
    { view: 'labels', label: 'Étiquettes', icon: QrCode },
    { view: 'promotions', label: 'Promotions', icon: BadgePercent },
  ] },
  { key: 'supply', label: 'Achats', icon: Factory, modules: [
    { view: 'purchases', label: 'Fournisseurs', icon: ShoppingBag },
    { view: 'atelier', label: 'Atelier', icon: Scissors },
  ] },
  { key: 'finance', label: 'Finances', icon: Landmark, modules: [
    { view: 'expenses', label: 'Dépenses', icon: Wallet },
    { view: 'financial', label: 'Situation financière', icon: Landmark },
    { view: 'statistics', label: 'Statistiques', icon: ChartNoAxesCombined },
  ] },
  { key: 'settings', label: 'Paramètres', icon: SlidersHorizontal, modules: [
    { view: 'settings', label: 'Paramètres', icon: SlidersHorizontal },
  ] },
]

/** Keeps only what the signed-in role may open; a space without any module disappears. */
export function visibleSpaces(canView: (view: ViewKey) => boolean): NavSpace[] {
  return NAV_SPACES
    .map(space => ({ ...space, modules: space.modules.filter(module => canView(module.view)) }))
    .filter(space => space.modules.length > 0)
}

export const spaceOf = (spaces: NavSpace[], view: ViewKey) => spaces.find(space => space.modules.some(module => module.view === view))

export const NAV_AR_TRANSLATIONS: Record<string, string> = {
  'Accueil': 'الرئيسية', 'Ventes': 'المبيعات', 'Produits': 'المنتجات', 'Achats': 'المشتريات', 'Finances': 'المالية', 'Paramètres': 'الإعدادات',
  'Accès rapides': 'وصول سريع', 'Caisse': 'الصندوق', 'Commandes web': 'طلبات الويب', 'Catalogue': 'الكتالوج', 'Étiquettes': 'الملصقات',
  'Fournisseurs': 'الموردون', 'Atelier': 'الورشة', 'Dépenses': 'المصاريف', 'Situation financière': 'الوضع المالي',
  'Espaces de travail': 'مساحات العمل', 'Voir la boutique en ligne': 'عرض المتجر الإلكتروني', 'Mon compte': 'حسابي',
  'Ouvrir le menu du compte': 'فتح قائمة الحساب', 'Format d’impression': 'تنسيق الطباعة', 'Langue': 'اللغة',
}
