import { ArrowUpRight, BarChart3, Boxes, ClipboardList, Package, QrCode, RefreshCw, ScanLine, ShoppingCart, Store, Truck, Users, Wallet, Sparkles } from 'lucide-react'

type Permission = { can_view: boolean }
type Props = {
  storeName: string
  role: string
  currency: string
  permissions: Record<string, Permission>
  salesToday: number
  salesMonth: number
  salesCount: number
  productsCount: number
  stockUnits: number
  lowStockCount: number
  onNavigate: (view: string) => void
}

const shortcuts = [
  { key: 'sales', view: 'sales', title: 'Caisse & ventes', desc: 'Encaisser, scanner et imprimer les tickets', icon: ShoppingCart, tone: 'violet' },
  { key: 'catalogue', view: 'catalogue', title: 'Catalogue', desc: 'Articles, tailles, couleurs et prix', icon: Package, tone: 'blue' },
  { key: 'stock', view: 'stock', title: 'Stock', desc: 'Disponibilité, mouvements et inventaire', icon: Boxes, tone: 'green' },
  { key: 'clients', view: 'customers', title: 'Clients', desc: 'Fiches clients et historique', icon: Users, tone: 'amber' },
  { key: 'returns', view: 'returns', title: 'Retours', desc: 'Retours, échanges et remboursements', icon: RefreshCw, tone: 'rose' },
  { key: 'deliveries', view: 'livraisons', title: 'Livraisons', desc: 'Préparer et suivre les commandes', icon: Truck, tone: 'cyan' },
  { key: 'web_orders', view: 'webOrders', title: 'Commandes web', desc: 'Commandes reçues depuis la boutique en ligne', icon: ClipboardList, tone: 'blue' },
  { key: 'purchases', view: 'purchases', title: 'Achats', desc: 'Fournisseurs et réapprovisionnement', icon: Store, tone: 'green' },
  { key: 'expenses', view: 'expenses', title: 'Dépenses', desc: 'Charges et sorties financières', icon: Wallet, tone: 'amber' },
  { key: 'atelier', view: 'atelier', title: 'Atelier & production', desc: 'Suivre les productions et modèles', icon: ClipboardList, tone: 'amber' },
  { key: 'promotions', view: 'promotions', title: 'Promotions', desc: 'Offres et remises commerciales', icon: Sparkles, tone: 'rose' },
  { key: 'labels', view: 'labels', title: 'QR & étiquettes', desc: 'Générer et imprimer les codes', icon: QrCode, tone: 'cyan' },
  { key: 'financial', permissionKey: 'expenses', view: 'financial', title: 'Situation financière', desc: 'Synthèse financière et rapports', icon: BarChart3, tone: 'violet' },
  { key: 'dashboard', view: 'statistics', title: 'Statistiques', desc: 'Performance et rapports de la boutique', icon: BarChart3, tone: 'violet' },
]

const money = (value: number, currency: string) => `${value.toLocaleString('fr-DZ', { maximumFractionDigits: 0 })} ${currency}`

export default function MobileBoutique(props: Props) {
  const visible = shortcuts.filter(item => props.role === 'admin' || props.permissions[item.permissionKey || item.key]?.can_view)
  return <main className="mobile-boutique">
    <section className="mb-hero">
      <div className="mb-hero-glow" />
      <div className="mb-hero-top"><span className="mb-live"><i /> ESPACE OPÉRATIONNEL</span><span className="mb-role">{props.role.replaceAll('_', ' ')}</span></div>
      <div className="mb-hero-copy"><span>STYLEPRO · MOBILE</span><h1>Ma boutique,<br/><em>en un seul espace.</em></h1><p>{props.storeName} — les essentiels de votre activité, réunis dans une interface rapide.</p></div>
      <button className="mb-scan-cta" onClick={() => props.onNavigate('sales')}><ScanLine size={19}/> Scanner & ouvrir la caisse <ArrowUpRight size={17}/></button>
      <div className="mb-hero-foot"><Sparkles size={14}/> Accès rapide selon votre rôle et vos autorisations</div>
    </section>
    <section className="mb-kpis">
      <article><span>Ventes aujourd'hui</span><strong>{money(props.salesToday, props.currency)}</strong><small>{props.salesCount} vente(s) chargée(s)</small></article>
      <article><span>Ventes du mois</span><strong>{money(props.salesMonth, props.currency)}</strong><small>Chiffre d'affaires enregistré</small></article>
      <article><span>Articles au catalogue</span><strong>{props.productsCount.toLocaleString('fr-DZ')}</strong><small>Produits de cette boutique</small></article>
      <article><span>Unités en stock boutique</span><strong>{props.stockUnits.toLocaleString('fr-DZ')}</strong><small>{props.lowStockCount} référence(s) à surveiller</small></article>
    </section>
    <section className="mb-actions-head"><div><span>VOTRE ESPACE DE TRAVAIL</span><h2>Tout piloter, simplement.</h2><p>Les modules auxquels votre compte est autorisé.</p></div><span className="mb-count">{visible.length} accès</span></section>
    <section className="mb-shortcuts">
      {visible.map((item, index) => { const Icon = item.icon; return <button key={item.key} className={`mb-shortcut tone-${item.tone}`} style={{ animationDelay: `${index * 45}ms` }} onClick={() => props.onNavigate(item.view)}><span className="mb-shortcut-icon"><Icon size={20}/></span><span className="mb-shortcut-copy"><strong>{item.title}</strong><small>{item.desc}</small></span><ArrowUpRight className="mb-shortcut-arrow" size={17}/></button> })}
    </section>
    <p className="mb-security-note"><QrCode size={15}/> Le scan utilise le scanner intégré à la caisse. Les opérations restent enregistrées dans les modules d'origine.</p>
  </main>
}
