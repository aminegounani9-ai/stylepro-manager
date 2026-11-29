import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight, Bell, Boxes, ChartNoAxesCombined, CheckCircle2,
  ChevronDown, ChevronRight, CircleDollarSign, Clock3, Eye, Filter,
  Globe2, LayoutDashboard, LogOut, Menu, Package, Search,
  ShoppingBag, ShoppingCart, Sparkles, Store, Truck, Users, X, Shirt, ShieldCheck,
} from 'lucide-react'
import './demo-mode.css'

type DemoLanguage = 'fr' | 'ar'
type DemoView = 'dashboard' | 'catalogue' | 'stock' | 'sales' | 'customers' | 'purchases' | 'livraisons' | 'atelier' | 'statistics' | 'web' | 'promotions' | 'labels' | 'returns' | 'webOrders' | 'expenses' | 'financial' | 'settings' | 'mobileBoutique'

const copy = {
  fr: {
    demo:'MODE DÉMONSTRATION', title:'Votre boutique, pilotée avec précision.', subtitle:'Explorez StylePro Manager comme si vous étiez dans une vraie boutique. Toutes les données affichées sont fictives et les actions restent dans cette démonstration.',
    enter:'DÉMONSTRATION INTERACTIVE', exit:'Quitter la démo', reset:'Réinitialiser la démo', search:'Rechercher un article, une référence…',
    dashboard:'Tableau de bord', products:'Catalogue articles', stock:'Gestion du stock', sales:'Ventes / Caisse', customers:'Clients', purchases:'Gestion des achats', delivery:'Livraisons', atelier:'Atelier / Production', reports:'Statistiques', web:'Boutique en ligne', promotions:'Promotions', labels:'Étiquettes QR / Code-barres', returns:'Retours / Remboursements', webOrders:'Commandes Web', expenses:'Dépenses & caisse', financial:'Situation financière', settings:'Paramètres', mobileBoutique:'Mobile Boutique',
    today:'Aujourd’hui', thisMonth:'Ce mois', revenue:'Chiffre d’affaires', orders:'Ventes réalisées', productsCount:'Articles actifs', lowStock:'Alertes stock', vs:'vs période précédente',
    salesTrend:'Évolution des ventes', bestSellers:'Meilleures ventes', recentSales:'Dernières ventes', activity:'Activité récente', quickActions:'Accès rapide',
    product:'Article', reference:'Référence', category:'Catégorie', size:'Tailles', price:'Prix de vente', available:'Disponible', status:'Statut', actions:'Actions',
    all:'Tous', women:'Femme', men:'Homme', children:'Enfant', availableStock:'En stock', low:'Stock faible', out:'Rupture',
    simulate:'Simuler une vente', saleDone:'Vente de démonstration enregistrée localement !', demoOnly:'Démo uniquement · aucune donnée réelle n’est modifiée',
    customer:'Client', amount:'Montant', payment:'Paiement', date:'Date', paid:'Payée', pending:'En attente', cash:'Espèces', card:'Carte',
    stockOverview:'État du stock', location:'Emplacement', quantity:'Quantité', threshold:'Seuil minimum', boutique:'Boutique', reserve:'Réserve',
    name:'Nom', phone:'Téléphone', visits:'Visites', totalSpent:'Total achats', newPurchase:'Nouvel achat (simulation)',
    supplier:'Fournisseur', deliveryStatus:'État livraison', delivered:'Livrée', preparing:'En préparation', shipped:'Expédiée',
    production:'Suivi de production', batch:'N° production', model:'Modèle', produced:'Quantité produite', fabric:'Tissu', seeAll:'Voir tout',
    reportTitle:'Performance commerciale', monthly:'Ce mois', weekly:'Cette semaine', conversion:'Taux de conversion', average:'Panier moyen',
    onlineTitle:'Votre vitrine digitale', onlineSubtitle:'Une boutique en ligne synchronisée avec votre catalogue.', viewShop:'Aperçu boutique',
    welcome:'Bonjour, Amine 👋', store:'Maison Élégance', admin:'Administrateur démo', active:'En ligne', demoBadge:'ENVIRONNEMENT FICTIF',
    safe:'Aucune connexion à votre base de données', noSave:'Les opérations sont simulées et ne sont jamais enregistrées dans votre compte.',
    backLogin:'Retour à la connexion', language:'العربية', notification:'Notifications', open:'Ouvrir', details:'Détails',
  },
  ar: {
    demo:'وضع العرض التجريبي', title:'متجرك، تحت السيطرة بدقة.', subtitle:'اكتشف StylePro Manager كما لو كنت تدير متجراً حقيقياً. جميع البيانات المعروضة تجريبية والعمليات تبقى داخل هذا العرض فقط.',
    enter:'عرض تفاعلي', exit:'الخروج من العرض', reset:'إعادة ضبط العرض', search:'ابحث عن منتج أو مرجع…',
    dashboard:'لوحة التحكم', products:'كتالوج المنتجات', stock:'تسيير المخزون', sales:'المبيعات / الصندوق', customers:'الزبائن', purchases:'تسيير المشتريات', delivery:'التوصيلات', atelier:'الورشة / الإنتاج', reports:'الإحصائيات', web:'المتجر الإلكتروني', promotions:'العروض الترويجية', labels:'ملصقات QR والباركود', returns:'الإرجاع / استرداد الأموال', webOrders:'طلبات الموقع', expenses:'المصاريف والصندوق', financial:'الوضعية المالية', settings:'الإعدادات', mobileBoutique:'المتجر عبر الهاتف',
    today:'اليوم', thisMonth:'هذا الشهر', revenue:'رقم الأعمال', orders:'المبيعات المنجزة', productsCount:'المنتجات النشطة', lowStock:'تنبيهات المخزون', vs:'مقارنة بالفترة السابقة',
    salesTrend:'تطور المبيعات', bestSellers:'الأكثر مبيعاً', recentSales:'آخر المبيعات', activity:'النشاط الأخير', quickActions:'وصول سريع',
    product:'المنتج', reference:'المرجع', category:'الفئة', size:'المقاسات', price:'سعر البيع', available:'المتوفر', status:'الحالة', actions:'العمليات',
    all:'الكل', women:'نساء', men:'رجال', children:'أطفال', availableStock:'متوفر', low:'مخزون منخفض', out:'نفد المخزون',
    simulate:'محاكاة عملية بيع', saleDone:'تم تسجيل عملية بيع تجريبية محلياً!', demoOnly:'عرض تجريبي فقط · لن يتم تعديل أي بيانات حقيقية',
    customer:'الزبون', amount:'المبلغ', payment:'الدفع', date:'التاريخ', paid:'مدفوعة', pending:'قيد الانتظار', cash:'نقداً', card:'بطاقة',
    stockOverview:'حالة المخزون', location:'الموقع', quantity:'الكمية', threshold:'الحد الأدنى', boutique:'المتجر', reserve:'المخزن',
    name:'الاسم', phone:'الهاتف', visits:'الزيارات', totalSpent:'إجمالي المشتريات', newPurchase:'محاكاة شراء جديد',
    supplier:'المورد', deliveryStatus:'حالة التوصيل', delivered:'تم التوصيل', preparing:'قيد التحضير', shipped:'تم الشحن',
    production:'متابعة الإنتاج', batch:'رقم الإنتاج', model:'الموديل', produced:'الكمية المنتجة', fabric:'القماش', seeAll:'عرض الكل',
    reportTitle:'الأداء التجاري', monthly:'هذا الشهر', weekly:'هذا الأسبوع', conversion:'معدل التحويل', average:'متوسط السلة',
    onlineTitle:'واجهتك الرقمية', onlineSubtitle:'متجر إلكتروني متزامن مع كتالوج منتجاتك.', viewShop:'معاينة المتجر',
    welcome:'مرحباً بك 👋', store:'Maison Élégance', admin:'مدير تجريبي', active:'متصل', demoBadge:'بيئة تجريبية',
    safe:'لا يوجد اتصال بقاعدة بياناتك', noSave:'كل العمليات تجريبية ولا يتم حفظها في حسابك.',
    backLogin:'العودة إلى تسجيل الدخول', language:'Français', notification:'الإشعارات', open:'فتح', details:'التفاصيل',
  },
} as const

type DemoCopy = (typeof copy)[DemoLanguage]

const initialProducts = [
  {id:1,name:'Robe Élégance satin',ref:'ROB-024',category:'women',size:'S · M · L · XL',price:8900,stock:18,place:'Boutique'},
  {id:2,name:'Ensemble Casual Premium',ref:'ENS-108',category:'men',size:'M · L · XL · XXL',price:12500,stock:7,place:'Boutique'},
  {id:3,name:'Veste Urban Classic',ref:'VES-052',category:'men',size:'S · M · L · XL',price:9800,stock:3,place:'Réserve'},
  {id:4,name:'Ensemble enfant Soft',ref:'ENF-031',category:'children',size:'8 · 10 · 12 · 14 · 16',price:5400,stock:24,place:'Boutique'},
  {id:5,name:'Sac Minimal Chic',ref:'ACC-016',category:'women',size:'Standard',price:6200,stock:0,place:'Boutique'},
  {id:6,name:'Chemise Oxford',ref:'CHE-077',category:'men',size:'M · L · XL',price:6900,stock:12,place:'Réserve'},
]
const initialSales = [
  {id:'#V-1084',customer:'Sarah Benali',amount:17800,payment:'cash',time:'10:42',status:'paid'},
  {id:'#V-1083',customer:'Yacine Merabet',amount:12500,payment:'card',time:'10:16',status:'paid'},
  {id:'#V-1082',customer:'Lina Boudiaf',amount:8900,payment:'cash',time:'09:51',status:'paid'},
  {id:'#V-1081',customer:'Nour Haddad',amount:5400,payment:'card',time:'09:20',status:'paid'},
]
const customers = [
  {name:'Sarah Benali',phone:'0550 •• •• 21',visits:8,total:68500},
  {name:'Yacine Merabet',phone:'0661 •• •• 43',visits:5,total:47200},
  {name:'Lina Boudiaf',phone:'0770 •• •• 18',visits:12,total:92400},
  {name:'Nour Haddad',phone:'0555 •• •• 67',visits:3,total:16200},
]
const money = (n:number) => n.toLocaleString('fr-DZ') + ' DA'

export default function DemoMode() {
  const [lang,setLang] = useState<DemoLanguage>('fr')
  const [view,setView] = useState<DemoView>('dashboard')
  const [products] = useState(initialProducts)
  const [sales] = useState(initialSales)
  const [query,setQuery] = useState('')
  const [category,setCategory] = useState('all')
  const [toast,setToast] = useState('')
  const [mobileOpen,setMobileOpen] = useState(false)
  useEffect(() => {
    const nodes = [document.documentElement, document.body, document.getElementById('root')].filter(Boolean) as HTMLElement[]
    const previous = nodes.map(node => ({ node, overflow: node.style.getPropertyValue('overflow'), overflowPriority: node.style.getPropertyPriority('overflow'), overflowY: node.style.getPropertyValue('overflow-y'), overflowYPriority: node.style.getPropertyPriority('overflow-y'), height: node.style.getPropertyValue('height'), heightPriority: node.style.getPropertyPriority('height'), position: node.style.getPropertyValue('position'), positionPriority: node.style.getPropertyPriority('position') }))
    nodes.forEach(node => { node.style.setProperty('overflow','visible','important'); node.style.setProperty('overflow-y','auto','important'); node.style.setProperty('height','auto','important'); node.style.setProperty('position','static','important') })
    return () => previous.forEach(item => { const restore = (name:string,value:string,priority:string) => value ? item.node.style.setProperty(name,value,priority) : item.node.style.removeProperty(name); restore('overflow',item.overflow,item.overflowPriority); restore('overflow-y',item.overflowY,item.overflowYPriority); restore('height',item.height,item.heightPriority); restore('position',item.position,item.positionPriority) })
  }, [])
  const t = copy[lang]
  const rtl = lang === 'ar'
  const filtered = useMemo(()=>products.filter(p=>(category==='all'||p.category===category)&&(`${p.name} ${p.ref}`.toLowerCase().includes(query.toLowerCase()))),[products,category,query])
  const total = sales.reduce((sum,s)=>sum+s.amount,0)
  const showToast = (message:string) => { setToast(message); window.setTimeout(()=>setToast(''),2600) }
  const nav: {id:DemoView;icon:typeof LayoutDashboard;label:string}[] = [
    {id:'dashboard',icon:LayoutDashboard,label:t.dashboard},
    {id:'mobileBoutique',icon:Store,label:t.mobileBoutique},
    {id:'catalogue',icon:Shirt,label:t.products},
    {id:'atelier',icon:Sparkles,label:t.atelier},
    {id:'promotions',icon:CircleDollarSign,label:t.promotions},
    {id:'labels',icon:Eye,label:t.labels},
    {id:'purchases',icon:Package,label:t.purchases},
    {id:'livraisons',icon:Truck,label:t.delivery},
    {id:'stock',icon:Boxes,label:t.stock},
    {id:'sales',icon:ShoppingCart,label:t.sales},
    {id:'webOrders',icon:Globe2,label:t.webOrders},
    {id:'returns',icon:ChevronDown,label:t.returns},
    {id:'customers',icon:Users,label:t.customers},
    {id:'expenses',icon:CircleDollarSign,label:t.expenses},
    {id:'financial',icon:ChartNoAxesCombined,label:t.financial},
    {id:'statistics',icon:ChartNoAxesCombined,label:rtl?'الإحصائيات':'Statistiques'},
    {id:'settings',icon:ShieldCheck,label:t.settings},
    {id:'web',icon:Globe2,label:t.web},
  ]
  const heading = nav.find(n=>n.id===view)?.label ?? t.dashboard
  return <div className="sp-demo" dir={rtl?'rtl':'ltr'}>
    <div className="demo-topline"><span><Sparkles size={14}/>{t.demo}</span><span>{t.safe}</span></div>
    <header className="demo-header">
      <button className="demo-mobile-menu" onClick={()=>setMobileOpen(!mobileOpen)} aria-label="Menu">{mobileOpen?<X/>:<Menu/>}</button>
      <a className="demo-logo" href="/"><span><Shirt size={23}/></span><b>StylePro <em>Manager</em></b></a>
      <div className="demo-header-right">
        <span className="demo-live"><i/>{t.active}</span>
        <button className="demo-lang" onClick={()=>setLang(rtl?'fr':'ar')}>{t.language}</button>
        <a className="demo-exit" href="/">{t.backLogin}<LogOut size={16}/></a>
      </div>
    </header>
    <div className="demo-shell">
      <aside className={mobileOpen?'demo-sidebar open':'demo-sidebar'}>
        <div className="demo-store"><span className="demo-store-icon"><Store size={19}/></span><span><b>{t.store}</b><small>{t.admin}</small></span><ChevronDown size={15}/></div>
        <div className="demo-nav-label">{rtl?'القائمة الرئيسية':'MENU PRINCIPAL'}</div>
        {nav.map(n=><button key={n.id} className={view===n.id?'demo-nav active':'demo-nav'} onClick={()=>{setView(n.id);setMobileOpen(false)}}><n.icon size={18}/><span>{n.label}</span>{view===n.id&&<ChevronRight size={15}/>}</button>)}
        <div className="demo-sidebar-bottom"><div className="demo-safe-icon"><ShieldCheckIcon/><span><b>{t.demoBadge}</b><small>{t.noSave}</small></span></div><a href="/">{t.backLogin}</a></div>
      </aside>
      {mobileOpen&&<button className="demo-mobile-backdrop" onClick={()=>setMobileOpen(false)} aria-label="Fermer le menu"/>}
      <main className="demo-main">
        <div className="demo-page-head"><div><div className="demo-breadcrumb">STYLEPRO / {heading.toUpperCase()}</div><h1>{view==='dashboard'?t.welcome:heading}</h1><p>{view==='dashboard'?t.subtitle:t.demoOnly}</p></div><div className="demo-head-actions"><span className="demo-date"><Clock3 size={15}/>{t.today} · 28 nov. 2026</span><button className="demo-notification" onClick={()=>showToast(t.demoOnly)}><Bell size={18}/><i/></button></div></div>
        <div className="demo-disclaimer"><ShieldCheck size={17}/><span><b>{t.demoBadge}</b> — {t.noSave}</span><span className="demo-readonly-pill">{rtl?'للمشاهدة فقط':'CONSULTATION SEULE'}</span></div>
        {view==='dashboard'&&<><section className="demo-kpis">
          <Kpi icon={CircleDollarSign} label={t.revenue} value={money(total+248500)} trend="+12,8%" positive/><Kpi icon={ShoppingBag} label={t.orders} value={String(sales.length+34)} trend="+8,2%" positive/><Kpi icon={Package} label={t.productsCount} value="128" trend="6 catégories" /><Kpi icon={Boxes} label={t.lowStock} value={String(products.filter(p=>p.stock>0&&p.stock<=5).length+4)} trend="À surveiller" warning/>
        </section>
        <section className="demo-dashboard-grid"><article className="demo-panel demo-chart-panel"><PanelTitle title={t.salesTrend} subtitle={t.monthly}/><div className="demo-chart-total">{money(total+248500)} <span><ArrowUpRight size={15}/> 12,8%</span></div><div className="demo-bars">{[38,55,44,72,61,84,66,92,73,100,82,94].map((v,i)=><div key={i}><i style={{height:v+'%'}}/><small>{['J','F','M','A','M','J','J','A','S','O','N','D'][i]}</small></div>)}</div></article>
          <article className="demo-panel"><PanelTitle title={t.bestSellers} subtitle={t.thisMonth}/>{[['Robe Élégance satin','42 ventes'],['Ensemble Casual Premium','36 ventes'],['Veste Urban Classic','28 ventes'],['Chemise Oxford','21 ventes']].map((x,i)=><div className="demo-best" key={x[0]}><b>{String(i+1).padStart(2,'0')}</b><span>{x[0]}<small>{x[1]}</small></span><strong>{[32,27,21,16][i]}%</strong></div>)}</article>
        </section>
        <section className="demo-panel demo-table-panel"><PanelTitle title={t.recentSales} action={t.seeAll} onAction={()=>setView('sales')}/><SalesTable sales={sales.slice(0,4)} t={t}/></section>
        <section className="demo-quick-grid">{nav.slice(1,7).map(n=><button key={n.id} onClick={()=>setView(n.id)}><n.icon size={19}/><span>{n.label}</span><ChevronRight size={15}/></button>)}</section></>}
        {view==='catalogue'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.products} subtitle={filtered.length+' '+t.productsCount}/><div className="demo-toolbar"><label className="demo-search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.search}/></label><div className="demo-filters"><Filter size={16}/>{['all','women','men','children'].map(c=><button className={category===c?'selected':''} onClick={()=>setCategory(c)} key={c}>{t[c as keyof typeof t]}</button>)}</div></div><ProductTable products={filtered} t={t}/></section>}
        {view==='stock'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.stockOverview} subtitle="128 articles · 2 emplacements"/><div className="demo-stock-cards"><div><span>{t.boutique}</span><b>486</b><small>Unités disponibles</small></div><div><span>{t.reserve}</span><b>1 248</b><small>Unités disponibles</small></div><div className="alert-stock"><span>{t.lowStock}</span><b>{products.filter(p=>p.stock<=5).length+4}</b><small>Articles à réapprovisionner</small></div></div><ProductTable products={products} t={t}/></section>}
        {view==='sales'&&<><section className="demo-stock-cards"><div><span>Session de caisse</span><b>Ouverte</b><small>Ouverture · 09:00</small></div><div><span>Fond de caisse</span><b>20 000 DA</b><small>Espèces au départ</small></div><div><span>Total encaissé</span><b>50 600 DA</b><small>34 ventes aujourd'hui</small></div></section><section className="demo-panel demo-table-panel"><div className="demo-panel-actions"><PanelTitle title={t.sales+' · Caisse & clôture'} subtitle="Aperçu du point de vente · session fictive"/><button className="demo-primary" disabled title={rtl?'العرض للقراءة فقط':'Mode consultation uniquement'}><Eye size={16}/>{rtl?'معاينة فقط':'Consultation seule'}</button></div><div className="demo-stock-cards"><div><span>Espèces</span><b>32 600 DA</b><small>Encaissements</small></div><div><span>Carte</span><b>18 000 DA</b><small>Encaissements</small></div><div><span>Écart de caisse</span><b>0 DA</b><small>Clôture équilibrée</small></div></div><SalesTable sales={sales} t={t}/><p className="demo-note"><CheckCircle2 size={15}/>{t.demoOnly}</p></section></>}
        {view==='customers'&&<><section className="demo-panel demo-table-panel"><PanelTitle title={t.customers} subtitle="248 clients enregistrés"/><div className="demo-data-table"><table><thead><tr>{[t.name,t.phone,t.visits,t.totalSpent].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{customers.map(c=><tr key={c.name}><td><b className="demo-customer-avatar">{c.name.split(' ').map(x=>x[0]).join('')}</b>{c.name}</td><td>{c.phone}</td><td>{c.visits}</td><td><strong>{money(c.total)}</strong></td></tr>)}</tbody></table></div></section><section className="demo-panel demo-table-panel"><PanelTitle title="Acomptes clients" subtitle="Suivi des avances, soldes et règlements"/><div className="demo-stock-cards"><div><span>Acomptes encaissés</span><b>42 000 DA</b><small>Ce mois</small></div><div><span>Soldes à percevoir</span><b>18 500 DA</b><small>4 clients</small></div><div><span>Dossiers soldés</span><b>16</b><small>Ce mois</small></div></div><SimpleRows rows={[[ 'AC-0028','Sarah Benali','8 000 DA / 12 000 DA','Solde restant'],['AC-0027','Yacine Merabet','5 000 DA / 5 000 DA','Soldé'],['AC-0026','Lina Boudiaf','3 500 DA / 9 000 DA','Solde restant']]}/></section></>}
        {view==='purchases'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.purchases} subtitle="Suivi des approvisionnements"/><div className="demo-stock-cards"><div><span>{t.pending}</span><b>3</b><small>Bons de commande</small></div><div><span>{t.paid}</span><b>18</b><small>Ce mois</small></div><div><span>{t.supplier}</span><b>12</b><small>Fournisseurs actifs</small></div></div><SimpleRows rows={[[ 'BC-2026-042','Textile DZ','145 000 DA','En attente'],['BC-2026-041','Mode Distribution','82 500 DA','Réceptionné'],['BC-2026-040','Tissus El Bahia','63 000 DA','Réceptionné']]} /></section>}
        {view==='livraisons'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.delivery} subtitle="Suivi des commandes clients"/><SimpleRows rows={[[ 'LIV-1084','Sarah Benali','Oran · Centre',t.delivered],['LIV-1083','Yacine Merabet','Bir El Djir',t.shipped],['LIV-1082','Lina Boudiaf','Es Sénia',t.preparing],['LIV-1081','Nour Haddad','Akid Lotfi',t.delivered]]}/></section>}
        {view==='atelier'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.production} subtitle="Gestion de la fabrication"/><SimpleRows rows={[[ 'PRD-0261','Ensemble Lina','80 pièces','Terminé'],['PRD-0260','Robe Amira','45 pièces','En cours'],['PRD-0259','Veste Urban','120 pièces','Terminé']]}/><div className="demo-production-progress"><span>{t.produced} · Ensemble Lina</span><b>80 / 80</b><i><em style={{width:'100%'}}/></i></div><div className="demo-production-progress"><span>{t.produced} · Robe Amira</span><b>32 / 45</b><i><em style={{width:'71%'}}/></i></div></section>}
        {view==='statistics'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.reportTitle} subtitle={t.monthly}/><div className="demo-stock-cards"><div><span>{t.revenue}</span><b>1 248 500 DA</b><small><ArrowUpRight size={14}/> +12,8%</small></div><div><span>{t.average}</span><b>8 450 DA</b><small>+4,3%</small></div><div><span>{t.conversion}</span><b>68,4%</b><small>+6,1%</small></div></div><div className="demo-bars demo-report-bars">{[44,58,52,70,63,85,74,92,78,100,86,95].map((v,i)=><div key={i}><i style={{height:v+'%'}}/><small>{i+1}</small></div>)}</div></section>}
        {view==='web'&&<section className="demo-web-card"><div className="demo-web-copy"><span className="demo-eyebrow">{t.web}</span><h2>{t.onlineTitle}</h2><p>{t.onlineSubtitle}</p><div className="demo-web-stats"><span><b>86</b> Visites aujourd’hui</span><span><b>12</b> Commandes web</span></div><button className="demo-primary" onClick={()=>showToast(t.demoOnly)}><Eye size={16}/>{t.viewShop}</button></div><div className="demo-web-preview"><div className="demo-preview-top">MAISON ÉLÉGANCE <ShoppingBag size={16}/></div><div className="demo-preview-hero"><small>COLLECTION 2026</small><b>Le style<br/>à votre image.</b><span>Découvrir la collection →</span></div><div className="demo-preview-products"><i/><i/><i/></div></div></section>}
        {view==='promotions'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.promotions} subtitle={rtl?'عروض تجريبية للمعاينة':'Aperçu des offres promotionnelles'}/><div className="demo-stock-cards"><div><span>{rtl?'العروض النشطة':'Offres actives'}</span><b>4</b><small>{rtl?'على المنتجات':'Sur les articles'}</small></div><div><span>{rtl?'المنتجات المعنية':'Articles concernés'}</span><b>18</b><small>{rtl?'في الكتالوج':'Dans le catalogue'}</small></div><div><span>{rtl?'متوسط التخفيض':'Remise moyenne'}</span><b>15%</b><small>{rtl?'هذا الشهر':'Ce mois'}</small></div></div><SimpleRows rows={[[ 'PROMO-026','Collection hiver','-20%','Active'],['PROMO-025','Ensemble Casual','-15%','Active'],['PROMO-024','Accessoires','-10%','Terminée']]}/></section>}
        {view==='labels'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.labels} subtitle={rtl?'معاينة الملصقات دون طباعة':'Aperçu des références et codes-barres'}/><ProductTable products={products.slice(0,4)} t={t}/><p className="demo-note"><Eye size={15}/>{rtl?'معاينة فقط، الطباعة معطلة في العرض التجريبي':'Aperçu uniquement · impression désactivée en démonstration'}</p></section>}
        {view==='returns'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.returns} subtitle={rtl?'سجل الإرجاعات التجريبي':'Historique des retours et remboursements'}/><SimpleRows rows={[[ 'RET-0028','Sarah Benali','1 article · 8 900 DA','Remboursé'],['RET-0027','Yacine Merabet','1 article · 12 500 DA','En cours'],['RET-0026','Lina Boudiaf','1 article · 5 400 DA','Remboursé']]}/></section>}
        {view==='webOrders'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.webOrders} subtitle={rtl?'متابعة طلبات المتجر الإلكتروني':'Suivi des commandes reçues depuis la boutique en ligne'}/><div className="demo-stock-cards"><div><span>{rtl?'طلبات اليوم':'Commandes du jour'}</span><b>12</b><small>+3</small></div><div><span>{rtl?'قيد المعالجة':'À traiter'}</span><b>4</b><small>{rtl?'تحتاج المتابعة':'À suivre'}</small></div><div><span>{rtl?'إجمالي الطلبات':'Total commandes'}</span><b>186</b><small>Ce mois</small></div></div><SimpleRows rows={[[ 'WEB-1084','Sarah Benali','17 800 DA','À confirmer'],['WEB-1083','Yacine Merabet','12 500 DA','Confirmée'],['WEB-1082','Lina Boudiaf','8 900 DA','En préparation']]}/></section>}
        {view==='expenses'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.expenses} subtitle={rtl?'حركات الصندوق والمصاريف':'Consultation des dépenses et mouvements de caisse'}/><div className="demo-stock-cards"><div><span>{rtl?'مصاريف الشهر':'Dépenses du mois'}</span><b>86 500 DA</b><small>12 opérations</small></div><div><span>{rtl?'مداخيل الصندوق':'Entrées caisse'}</span><b>1 248 500 DA</b><small>Ce mois</small></div><div><span>{rtl?'الرصيد':'Solde estimé'}</span><b>1 162 000 DA</b><small>{rtl?'تجريبي':'Données fictives'}</small></div></div><SimpleRows rows={[[ 'DEP-041','Achat emballages','12 500 DA','Validée'],['DEP-040','Transport','8 000 DA','Validée'],['DEP-039','Électricité','15 200 DA','Validée']]}/></section>}
        {view==='financial'&&<section className="demo-panel demo-table-panel"><PanelTitle title={t.financial} subtitle={rtl?'ملخص مالي تجريبي':'Synthèse financière de la boutique'}/><div className="demo-stock-cards"><div><span>{t.revenue}</span><b>1 248 500 DA</b><small>+12,8%</small></div><div><span>{rtl?'المشتريات':'Achats'}</span><b>425 000 DA</b><small>Ce mois</small></div><div><span>{rtl?'الربح التقديري':'Résultat estimé'}</span><b>737 000 DA</b><small>+8,4%</small></div></div></section>}
        {view==='settings'&&<><section className="demo-panel demo-table-panel"><PanelTitle title={t.settings} subtitle={rtl?'إعدادات المتجر للمعاينة فقط':'Paramètres généraux, identité, apparence et configuration'}/><div className="demo-stock-cards"><div><span>Informations boutique</span><b>Maison Élégance</b><small>Nom · téléphone · adresse</small></div><div><span>Apparence</span><b>Clair / Sombre</b><small>Couleurs · langue · affichage</small></div><div><span>Équipe & accès</span><b>5 utilisateurs</b><small>Administrateur · Manager · Caissier</small></div></div><SimpleRows rows={[[ 'GÉNÉRAL','Profil boutique','Nom et coordonnées','Lecture seule'],['APPARENCE','Thème','Couleurs et affichage','Lecture seule'],['ÉQUIPE','Utilisateurs','Rôles et accès','Lecture seule'],['SÉCURITÉ','Permissions','Accès par module','Lecture seule'],['DOCUMENTS','Impression','Factures et étiquettes','Lecture seule']]}/></section><section className="demo-panel demo-table-panel"><PanelTitle title="Gestion des utilisateurs" subtitle="Aperçu des rôles et autorisations"/><SimpleRows rows={[[ 'USR-001','Administrateur','Tous les modules','Actif'],['USR-002','Manager','Gestion commerciale','Actif'],['USR-003','Caissier','Ventes / Caisse','Actif'],['USR-004','Gestionnaire stock','Stock · Catalogue','Actif']]}/></section></>}
        {view==='mobileBoutique'&&<section className="demo-web-card"><div className="demo-web-copy"><span className="demo-eyebrow">{t.mobileBoutique}</span><h2>{rtl?'واجهة المتجر على الهاتف':'Votre boutique sur mobile'}</h2><p>{rtl?'معاينة واجهة الهاتف وربطها بالمتجر.':'Aperçu de l’expérience mobile et des outils de connexion.'}</p><div className="demo-web-stats"><span><b>QR</b> Scanner</span><span><b>100%</b> Responsive</span></div><button className="demo-primary" disabled><Eye size={16}/>{rtl?'معاينة فقط':'Consultation seule'}</button></div><div className="demo-web-preview"><div className="demo-preview-top">MAISON ÉLÉGANCE <ShoppingBag size={16}/></div><div className="demo-preview-hero"><small>MOBILE BOUTIQUE</small><b>Le style<br/>à votre image.</b><span>Catalogue · Stock · QR</span></div><div className="demo-preview-products"><i/><i/><i/></div></div></section>}
        <footer className="demo-footer"><span>STYLEPRO MANAGER · {t.demoBadge}</span><span>{t.noSave}</span></footer>
      </main>
    </div>
    {toast&&<div className="demo-toast"><CheckCircle2 size={17}/>{toast}</div>}
  </div>
}

function Kpi({icon:Icon,label,value,trend,positive,warning}:{icon:typeof Package;label:string;value:string;trend:string;positive?:boolean;warning?:boolean}) {
 return <article className="demo-kpi"><div className={warning?'demo-kpi-icon warning':'demo-kpi-icon'}><Icon size={20}/></div><span>{label}</span><b>{value}</b><small className={positive?'positive':warning?'warning':''}>{positive&&<ArrowUpRight size={13}/>} {trend}</small></article>
}
function PanelTitle({title,subtitle,action,onAction}:{title:string;subtitle?:string;action?:string;onAction?:()=>void}) {
 return <div className="demo-panel-title"><div><h2>{title}</h2>{subtitle&&<small>{subtitle}</small>}</div>{action&&<button onClick={onAction}>{action}<ChevronRight size={15}/></button>}</div>
}
function SalesTable({sales,t}:{sales:Array<{id:string;customer:string;amount:number;payment:string;time:string;status:string}>;t:DemoCopy}) {
 return <div className="demo-data-table"><table><thead><tr>{['N°',t.customer,t.date,t.payment,t.amount,t.status].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{sales.map(s=><tr key={s.id}><td><b>{s.id}</b></td><td>{s.customer}</td><td>{s.time}</td><td>{s.payment==='cash'?t.cash:t.card}</td><td><strong>{money(s.amount)}</strong></td><td><span className="demo-status success">{t.paid}</span></td></tr>)}</tbody></table></div>
}
function ProductTable({products,t}:{products:typeof initialProducts; t:DemoCopy}) {
 return <div className="demo-data-table"><table><thead><tr>{[t.product,t.reference,t.category,t.size,t.price,t.available,t.status].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{products.map(p=><tr key={p.id}><td><b className="demo-product-thumb"><Shirt size={16}/></b>{p.name}</td><td>{p.ref}</td><td>{t[p.category as keyof typeof t]}</td><td>{p.size}</td><td><strong>{money(p.price)}</strong></td><td>{p.stock}</td><td><span className={p.stock===0?'demo-status danger':p.stock<=5?'demo-status warning':'demo-status success'}>{p.stock===0?t.out:p.stock<=5?t.low:t.availableStock}</span></td></tr>)}</tbody></table></div>
}
function SimpleRows({rows}:{rows:string[][]}) {
 return <div className="demo-data-table"><table><thead><tr>{['Référence','Désignation / Client','Détail','État'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{j===0?<b>{v}</b>:j===3?<span className="demo-status success">{v}</span>:v}</td>)}</tr>)}</tbody></table></div>
}
function ShieldCheckIcon(){return <CheckCircle2 size={18}/>}
