import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Printer, RefreshCw, ShoppingCart, TrendingUp, PackageX } from 'lucide-react'
import { supabase } from './lib/supabase'
import { fetchAll } from './lib/paging'
import { printTable } from './lib/printPreview'
import './stock-insights.css'

type Variant = { id:string; product_id:string; sku:string; barcode:string|null; size:string|null; color:string|null; min_stock:number; purchase_cost:number; active:boolean; created_at:string }
type Product = { id:string; name:string }
type Movement = { variant_id:string; location_id:string; quantity_delta:number; created_at:string }
type Sale = { id:string; created_at:string; status:string }
type SaleItem = { sale_id:string; variant_id:string; quantity:number }

export default function StockInsightsModule({ storeId, storeName, currency='DZD' }: { storeId:string; storeName:string; currency?:string }) {
  const [variants,setVariants] = useState<Variant[]>([])
  const [products,setProducts] = useState<Product[]>([])
  const [movements,setMovements] = useState<Movement[]>([])
  const [sales,setSales] = useState<Sale[]>([])
  const [saleItems,setSaleItems] = useState<SaleItem[]>([])
  const [loading,setLoading] = useState(true)
  const [analysisNow,setAnalysisNow] = useState(0)
  const [error,setError] = useState('')

  const reload = useCallback(async () => {
    if (!storeId) return
    setLoading(true); setError('')
    try {
      const since=new Date(Date.now()-90*86400000).toISOString()
      const [v,p,m,s] = await Promise.all([
        fetchAll<Variant>((from,to)=>supabase.from('product_variants').select('id,product_id,sku,barcode,size,color,min_stock,purchase_cost,active,created_at').eq('store_id',storeId).eq('active',true).order('id').range(from,to)),
        fetchAll<Product>((from,to)=>supabase.from('products').select('id,name').eq('store_id',storeId).order('id').range(from,to)),
        fetchAll<Movement>((from,to)=>supabase.from('stock_movements').select('id,variant_id,location_id,quantity_delta,created_at').eq('store_id',storeId).order('id').range(from,to)),
        fetchAll<Sale>((from,to)=>supabase.from('sales').select('id,created_at,status').eq('store_id',storeId).gte('created_at',since).order('id').range(from,to)),
      ])
      const items: SaleItem[]=[]
      // Small batches: the ids travel in the address of the request, which has a maximum length.
      for(let offset=0;offset<s.length;offset+=150){
        const batch=s.slice(offset,offset+150).map(sale=>sale.id)
        items.push(...await fetchAll<SaleItem>((from,to)=>supabase.from('sale_items').select('id,sale_id,variant_id,quantity').eq('store_id',storeId).in('sale_id',batch).order('id').range(from,to)))
      }
      setAnalysisNow(Date.now())
      setVariants(v); setProducts(p)
      setMovements(m)
      setSales(s); setSaleItems(items)
    } catch(e) { setError(e instanceof Error?e.message:'Impossible de charger les analyses du stock.') }
    finally { setLoading(false) }
  },[storeId])

  useEffect(()=>{ const timer=window.setTimeout(()=>{ void reload() },0); return ()=>window.clearTimeout(timer) },[reload])

  const productName=(id:string)=>products.find(p=>p.id===id)?.name ?? 'Article sans nom'
  const stockByVariant=useMemo(()=>{
    const map:Record<string,Record<string,number>>={}
    for(const m of movements){ map[m.variant_id]??={}; map[m.variant_id][m.location_id]=(map[m.variant_id][m.location_id]??0)+Number(m.quantity_delta) }
    return map
  },[movements])
  const salesByVariant=useMemo(()=>{
    const map:Record<string,{qty:number;last:string|null}>={}
    const validSales=new Map(sales.filter(s=>!['cancelled','void','draft'].includes((s.status||'').toLowerCase())).map(s=>[s.id,s]))
    for(const item of saleItems){ const sale=validSales.get(item.sale_id); if(!sale) continue; const row=map[item.variant_id]??{qty:0,last:null}; row.qty+=Number(item.quantity)||0; if(!row.last||sale.created_at>row.last) row.last=sale.created_at; map[item.variant_id]=row }
    return map
  },[sales,saleItems])
  const totalStock=(v:Variant)=>Object.values(stockByVariant[v.id]??{}).reduce((a,b)=>a+b,0)
  const lowStock=variants.filter(v=>totalStock(v)<=Number(v.min_stock||0))
  const ranked=variants.map(v=>({...v,sold:salesByVariant[v.id]?.qty??0,lastSale:salesByVariant[v.id]?.last??null,stock:totalStock(v)}))
  const bestSellers=[...ranked].filter(v=>v.sold>0).sort((a,b)=>b.sold-a.sold).slice(0,6)
  const stagnant=ranked.filter(v=>v.stock>0 && analysisNow>0 && analysisNow-new Date(v.created_at).getTime()>60*86400000 && (!v.lastSale || analysisNow-new Date(v.lastSale).getTime()>60*86400000)).sort((a,b)=>b.stock-a.stock).slice(0,8)
  const reorder=ranked.filter(v=>v.stock<=Number(v.min_stock||0) || v.stock<Math.ceil((v.sold/90)*14)).map(v=>({...v,daily:v.sold/90,suggested:Math.max(0,Math.ceil((v.sold/90)*14+Number(v.min_stock||0)-v.stock))})).filter(v=>v.suggested>0).sort((a,b)=>b.suggested-a.suggested)

  const printReorder=()=>{
    const cost=(v:typeof reorder[number])=>v.suggested*Number(v.purchase_cost||0)
    const amount=(value:number)=>value.toLocaleString('fr-DZ',{maximumFractionDigits:2})
    if(!printTable({
      title:'Liste à commander',storeName,format:'a4',subtitle:'Ventes des 90 derniers jours, pour 14 jours de stock',
      summary:[['Références',reorder.length],['Pièces à commander',reorder.reduce((sum,v)=>sum+v.suggested,0)],['Coût estimé',`${amount(reorder.reduce((sum,v)=>sum+cost(v),0))} ${currency}`]],
      columns:['Article','SKU','Variante','Stock','Minimum','Vendu en 90 jours','À commander',`Coût estimé (${currency})`],
      rows:reorder.map(v=>[productName(v.product_id),v.sku,[v.size,v.color].filter(Boolean).join(' / '),v.stock,Number(v.min_stock||0),v.sold,v.suggested,amount(cost(v))]),
    })) setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du rapport.')
  }
  const format=(n:number)=>new Intl.NumberFormat('fr-DZ',{maximumFractionDigits:0}).format(n)
  return <section className="stock-insights-module">
    <header className="stock-insights-head">
      <div><h2>Analyse du stock</h2><p>Alertes, réapprovisionnement et rotation des articles.</p></div>
      <button type="button" className="secondary-button" onClick={printReorder} disabled={!reorder.length}><Printer size={16}/> Imprimer la liste à commander</button>
      <button type="button" className="secondary-button" onClick={()=>void reload()} disabled={loading}><RefreshCw size={16}/> Actualiser</button>
    </header>
    {error&&<div className="stock-insights-error"><AlertTriangle size={16}/>{error}</div>}
    <div className="stock-insights-kpis">
      <article><span>Références sous seuil</span><strong>{lowStock.length}</strong><small>Ruptures et stocks faibles</small></article>
      <article><span>À réapprovisionner</span><strong>{reorder.length}</strong><small>Basé sur 14 jours de couverture</small></article>
      <article><span>Unités dormantes</span><strong>{stagnant.reduce((n,v)=>n+v.stock,0)}</strong><small>Sans vente depuis 60 jours</small></article>
      <article><span>Meilleures ventes</span><strong>{bestSellers.length}</strong><small>Références vendues sur 90 jours</small></article>
    </div>
    <div className="stock-insights-grid">
      <article className="stock-insights-card">
        <div className="stock-card-title"><div><AlertTriangle size={18}/><h3>Alertes de stock minimum</h3></div><b>{lowStock.length}</b></div>
        {lowStock.length===0?<p className="stock-empty">Aucune alerte : les niveaux sont suffisants.</p>:<div className="stock-insights-list">{lowStock.slice(0,8).map(v=><div className="stock-insights-row" key={v.id}><div><strong>{productName(v.product_id)}</strong><small>{v.sku} · {v.size||'Taille —'} · {v.color||'Couleur —'}</small></div><span className={totalStock(v)<=0?'stock-danger':'stock-warning'}>{format(totalStock(v))} / min. {v.min_stock}</span></div>)}</div>}
      </article>
      <article className="stock-insights-card">
        <div className="stock-card-title"><div><ShoppingCart size={18}/><h3>Suggestions de réapprovisionnement</h3></div><b>{reorder.length}</b></div>
        <p className="stock-helper">Quantité suggérée = ventes moyennes/jour × 14 jours + stock minimum − stock actuel.</p>
        {reorder.length===0?<p className="stock-empty">Aucun réapprovisionnement suggéré.</p>:<div className="stock-insights-list">{reorder.slice(0,8).map(v=><div className="stock-insights-row" key={v.id}><div><strong>{productName(v.product_id)}</strong><small>{v.sku} · Stock {format(v.stock)} · Ventes 90 j : {v.sold}</small></div><span className="stock-suggest">+{format(v.suggested)} à commander</span></div>)}</div>}
      </article>
      <article className="stock-insights-card">
        <div className="stock-card-title"><div><TrendingUp size={18}/><h3>Articles les plus vendus</h3></div><b>90 j</b></div>
        {bestSellers.length===0?<p className="stock-empty">Aucune vente sur la période analysée.</p>:<div className="stock-insights-list">{bestSellers.map((v,i)=><div className="stock-insights-row" key={v.id}><div><strong>{i+1}. {productName(v.product_id)}</strong><small>{v.sku} · {v.size||'Taille —'} · {v.color||'Couleur —'}</small></div><span className="stock-suggest">{format(v.sold)} vendue(s)</span></div>)}</div>}
      </article>
      <article className="stock-insights-card">
        <div className="stock-card-title"><div><PackageX size={18}/><h3>Articles dormants</h3></div><b>60 j</b></div>
        {stagnant.length===0?<p className="stock-empty">Aucun article dormant avec stock disponible.</p>:<div className="stock-insights-list">{stagnant.map(v=><div className="stock-insights-row" key={v.id}><div><strong>{productName(v.product_id)}</strong><small>{v.sku} · Dernière vente : {v.lastSale?new Date(v.lastSale).toLocaleDateString('fr-DZ'):'Jamais'}</small></div><span className="stock-warning">{format(v.stock)} en stock</span></div>)}</div>}
      </article>
    </div>
    {loading&&<p className="stock-helper">Chargement des données de stock et des ventes…</p>}
    <p className="stock-insights-footnote">Analyse calculée à partir des ventes et mouvements enregistrés. Valeurs exprimées en {currency}. Les suggestions sont indicatives et ne créent aucune commande automatiquement.</p>
  </section>
}
