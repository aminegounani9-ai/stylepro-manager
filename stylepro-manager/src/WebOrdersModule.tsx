import { useCallback,useEffect,useState } from 'react'
import { RefreshCw,ShoppingBag,Phone,MessageCircle,TriangleAlert,TicketPercent,Clock3,MapPin,Truck,CheckCircle2,Printer } from 'lucide-react'
import { escapePrintHtml, openPrintPreview } from './lib/printPreview'
import { supabase } from './lib/supabase'
import { fetchAll } from './lib/paging'
import { isMissingFeature } from './lib/featureErrors'
import { phoneKey, whatsappLink } from './lib/phone'
import './web-orders.css'
type Item={variant_id:string;product_name:string;sku:string;size:string|null;color:string|null;quantity:number;unit_price:number;line_total:number}
type Order={id:string;order_number:number;customer_name:string;customer_phone:string;customer_note:string|null;delivery_address:string|null;delivery_id:string|null;status:string;subtotal:number;currency:string;created_at:string;items:Item[];promo_code?:string|null;full_subtotal?:number}
type Adjustment={order_id:string;lines:{variant_id:string;quantity:number;price:number}[];promo_code:string|null;final_subtotal:number}
type Attempt={id:string;recipient_phone:string|null;status:string}
const labels:Record<string,string>={pending:'Nouvelle',confirmed:'Confirmée',preparing:'En préparation',shipped:'Expédiée',completed:'Terminée',cancelled:'Annulée'}
const statuses=Object.keys(labels)
const shippingInfo=(note:string|null)=>{const match=note?.match(/Livraison:\s*(\d{2})\s*-\s*([^|]+)\|\s*Tarif:\s*([0-9.]+)\s*(.*)/i);return match?{code:match[1],wilaya:match[2].trim(),price:Number(match[3]),currency:match[4].trim()||'DZD'}:null}
export default function WebOrdersModule({storeId,storeName='StylePro Manager',onOpenDelivery}:{storeId:string;storeName?:string;onOpenDelivery:()=>void}){
 const [orders,setOrders]=useState<Order[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[creating,setCreating]=useState(''),[filter,setFilter]=useState('all'),[error,setError]=useState('')
 const [failures,setFailures]=useState<Record<string,number>>({})
 /** Orders with the promotional prices, and the failed deliveries of each telephone number. */
 const readAll=useCallback(async()=>{
  const [list,adjustments,deliveries,shipments]=await Promise.all([
   supabase.rpc('get_web_orders',{p_store_id:storeId}),
   supabase.from('web_order_adjustments').select('order_id,lines,promo_code,final_subtotal').eq('store_id',storeId).order('created_at',{ascending:false}).limit(1000),
   fetchAll<Attempt>((from,to)=>supabase.from('deliveries').select('id,recipient_phone,status').eq('store_id',storeId).neq('status','draft').order('id').range(from,to)).catch(()=>[] as Attempt[]),
   supabase.from('delivery_shipments').select('delivery_id').eq('store_id',storeId).eq('status','returned').limit(1000),
  ])
  if(list.error)throw list.error
  // Without the database update no order can have a promotional price.
  if(adjustments.error&&!isMissingFeature(adjustments.error))throw adjustments.error
  const byOrder=new Map(((adjustments.data??[]) as Adjustment[]).map(row=>[row.order_id,row]))
  const rows=((list.data??[]) as Order[]).map(order=>{
   const reduced=byOrder.get(order.id)
   if(!reduced)return order
   return {...order,subtotal:Number(reduced.final_subtotal),full_subtotal:Number(order.subtotal),promo_code:reduced.promo_code,items:order.items.map(item=>{
    const price=reduced.lines.find(line=>line.variant_id===item.variant_id)?.price
    return price===undefined?item:{...item,unit_price:Number(price),line_total:Number(price)*item.quantity}
   })}
  })
  const back=new Set((shipments.data??[]).map(row=>row.delivery_id as string))
  const refused=deliveries.filter(row=>['returned','failed'].includes(row.status)||back.has(row.id))
  const count:Record<string,number>={}
  // A cancelled order whose parcel also failed must only count once.
  for(const phone of [...refused.map(row=>row.recipient_phone),...rows.filter(order=>order.status==='cancelled'&&!order.delivery_id).map(order=>order.customer_phone)]){
   const key=phoneKey(phone)
   if(key.length===9)count[key]=(count[key]??0)+1
  }
  return {rows,count}
 },[storeId])
 const failureText=(cause:unknown)=>(cause as {message?:string}|null)?.message||'Impossible de charger les commandes.'
 useEffect(()=>{
  let active=true
  readAll().then(result=>{if(active){setOrders(result.rows);setFailures(result.count)}},cause=>{if(active)setError(failureText(cause))}).finally(()=>{if(active)setLoading(false)})
  return()=>{active=false}
 },[readAll])
 async function load(){
  setLoading(true);setError('')
  try{const result=await readAll();setOrders(result.rows);setFailures(result.count)}catch(cause){setError(failureText(cause))}
  setLoading(false)
 }
 const risk=(order:Order)=>failures[phoneKey(order.customer_phone)]??0
 function confirmation(order:Order){
  const rate=shippingInfo(order.customer_note)
  const items=order.items.map(item=>`- ${item.product_name}${[item.size,item.color].some(Boolean)?` (${[item.size,item.color].filter(Boolean).join(', ')})`:''} x ${item.quantity}`).join('\n')
  const total=money(order.subtotal+(rate?.price||0),order.currency)
  return whatsappLink(order.customer_phone,`Bonjour ${order.customer_name}, ici ${storeName}. Confirmez-vous votre commande n° ${order.order_number} ?\n${items}\nTotal avec livraison : ${total}\nAdresse : ${order.delivery_address||'à préciser'}\nRépondez OUI pour confirmer.\n\nالسلام عليكم، معكم ${storeName}. هل تؤكدون طلبكم رقم ${order.order_number}؟ المجموع مع التوصيل: ${total}. أجيبوا بنعم للتأكيد.`)
 }
 async function update(id:string,status:string){setBusy(id);const r=await supabase.rpc('update_web_order_status',{p_order_id:id,p_status:status});if(r.error)setError(r.error.message);else setOrders(v=>v.map(o=>o.id===id?{...o,status}:o));setBusy('')}
 async function confirmAndCreateDelivery(order:Order){
  if(creating) return
  setCreating(order.id);setError('')
  const r=await supabase.rpc('create_delivery_from_web_order',{p_order_id:order.id})
  if(r.error){setError(r.error.message);setCreating('');return}
  const deliveryId=r.data?.delivery_id as string|undefined
  if(order.full_subtotal!==undefined){
   const {error:priceError}=await supabase.rpc('apply_web_order_prices',{p_order_id:order.id})
   if(priceError){setError('BL créé, mais les prix en promotion n’ont pas été reportés. Corrigez-les sur le bon : '+priceError.message);setOrders(v=>v.map(o=>o.id===order.id?{...o,status:'confirmed',delivery_id:deliveryId||o.delivery_id}:o));setCreating('');return}
  }
  const rate=shippingInfo(order.customer_note)
  if(deliveryId && rate){
   const {data:delivery,error:readError}=await supabase.from('deliveries').select('notes').eq('store_id',storeId).eq('id',deliveryId).maybeSingle()
   if(readError){setError('BL créé, mais lecture des frais de livraison impossible : '+readError.message);setCreating('');return}
   const tariffNote=`Livraison: ${rate.code} - ${rate.wilaya} | Tarif: ${rate.price} ${rate.currency}`
   if(!(delivery?.notes||'').includes(tariffNote)){
    const {error:noteError}=await supabase.from('deliveries').update({notes:[delivery?.notes,tariffNote].filter(Boolean).join(' · ')}).eq('store_id',storeId).eq('id',deliveryId)
    if(noteError){setError('BL créé, mais ajout du tarif au bon impossible : '+noteError.message);setCreating('');return}
   }
  }
  setOrders(v=>v.map(o=>o.id===order.id?{...o,status:'confirmed',delivery_id:deliveryId||o.delivery_id}:o))
  setCreating('')
  onOpenDelivery()
 }
 const visible=orders.filter(o=>filter==='all'||o.status===filter)
 const money=(n:number,c:string)=>`${Number(n).toLocaleString('fr-DZ',{maximumFractionDigits:2})} ${c}`
 function printOrders(list:typeof orders,single=false){
  const total=list.reduce((sum,o)=>sum+Number(o.subtotal||0)+(shippingInfo(o.customer_note)?.price||0),0)
  const rows=list.map(o=>{
   const itemRows=o.items.map(it=>`<tr><td>${escapePrintHtml(it.product_name)}</td><td>${escapePrintHtml(it.sku)}</td><td>${escapePrintHtml([it.size,it.color].filter(Boolean).join(' / ')||'—')}</td><td>${it.quantity}</td><td>${escapePrintHtml(money(it.unit_price,o.currency))}</td><td>${escapePrintHtml(money(it.line_total,o.currency))}</td></tr>`).join('')
   return `<section class="order-report-card"><h3>Commande web #${o.order_number} · ${escapePrintHtml(labels[o.status]||o.status)}</h3><p><strong>Client :</strong> ${escapePrintHtml(o.customer_name)} · <strong>Téléphone :</strong> ${escapePrintHtml(o.customer_phone)} · <strong>Date :</strong> ${escapePrintHtml(new Date(o.created_at).toLocaleString('fr-DZ'))}</p><p><strong>Adresse :</strong> ${escapePrintHtml(o.delivery_address||'Non renseignée')}</p>${o.customer_note?`<p><strong>Note client :</strong> ${escapePrintHtml(o.customer_note)}</p>`:''}<table><thead><tr><th>Article</th><th>Référence</th><th>Variante</th><th>Qté</th><th>Prix unit.</th><th>Total</th></tr></thead><tbody>${itemRows}</tbody></table><p><strong>Total articles : ${escapePrintHtml(money(o.subtotal,o.currency))}</strong></p>${shippingInfo(o.customer_note)?`<p><strong>Frais de livraison : ${escapePrintHtml(money(shippingInfo(o.customer_note)?.price||0,shippingInfo(o.customer_note)?.currency||o.currency))}</strong></p><p><strong>Total avec livraison : ${escapePrintHtml(money(o.subtotal+(shippingInfo(o.customer_note)?.price||0),o.currency))}</strong></p>`:''}</section>`
  }).join('')
  const content=`${single?'':`<div class="summary-grid"><div class="summary-card"><span>Commandes affichées</span><strong>${list.length}</strong></div><div class="summary-card"><span>Montant total</span><strong>${escapePrintHtml(money(total,list[0]?.currency||'DZD'))}</strong></div></div>`}${rows||'<p>Aucune commande dans ce filtre.</p>'}`
  const opened=openPrintPreview(single?{title:`Commande web #${list[0].order_number}`,storeName,content}:{title:'Rapport des commandes Web',storeName,subtitle:`Filtre : ${filter==='all'?'Tous les statuts':labels[filter]||filter} · ${visible.length} commande(s)`,content,format:'a4'})
  if(!opened)setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du rapport.')
 }
 return <section className="panel web-orders-panel">
 <div className="panel-heading"><div className="panel-title"><ShoppingBag size={23}/><div><h2>Commandes Web</h2><p>Commandes reçues avec les coordonnées et l’adresse de livraison.</p></div></div><div className="web-order-report-actions"><button className="secondary-button" onClick={()=>printOrders(visible)} disabled={!visible.length}><Printer size={16}/> Aperçu / Imprimer</button><button className="secondary-button" onClick={()=>void load()} disabled={loading}><RefreshCw size={16}/> Actualiser</button></div></div>
 <div className="web-order-stats"><div><span>Total commandes</span><strong>{orders.length}</strong></div><div><span>À traiter</span><strong>{orders.filter(o=>o.status==='pending').length}</strong></div><div><span>Terminées</span><strong>{orders.filter(o=>o.status==='completed').length}</strong></div></div>
 <div className="web-order-toolbar"><div><h3>Suivi des commandes</h3><p>{visible.length} commande(s)</p></div><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Tous les statuts</option>{statuses.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></div>
 {error&&<div className="web-order-error">{error}</div>}
 {loading?<div className="web-order-empty">Chargement…</div>:!visible.length?<div className="web-order-empty"><ShoppingBag size={30}/><strong>Aucune commande pour le moment</strong><span>Les commandes du site apparaîtront ici.</span></div>:
 <div className="web-order-list">{visible.map(o=><article className="web-order-card" key={o.id}>
 <div className="web-order-card-head"><div><span className="web-order-number">COMMANDE WEB #{o.order_number}</span><h3>{o.customer_name}</h3><a href={`tel:${o.customer_phone}`}><Phone size={14}/>{o.customer_phone}</a></div><div className="web-order-head-right"><span className={`web-order-status ${o.status}`}>{labels[o.status]||o.status}</span><small><Clock3 size={13}/>{new Date(o.created_at).toLocaleString('fr-DZ')}</small></div></div>
 <div className="web-order-items">{o.items.map((it,i)=><div className="web-order-item" key={i}><div><b>{it.product_name}</b><span>{it.sku} · {it.size||'Standard'} · {it.color||'—'} × {it.quantity}</span></div><strong>{money(it.line_total,o.currency)}</strong></div>)}</div>
 {risk(o)>0&&<p className="web-order-note web-order-risk"><TriangleAlert size={14}/> {`Client à risque : ${risk(o)} commande(s) annulée(s) ou colis non livré(s) avec ce numéro. Appelez avant d’expédier.`}</p>}
 {o.full_subtotal!==undefined&&<p className="web-order-note"><TicketPercent size={14}/> {`Réduction : ${money(o.full_subtotal-o.subtotal,o.currency)}`}{o.promo_code&&<> · <bdi>{o.promo_code}</bdi></>}</p>}
 {o.delivery_address&&<p className="web-order-note"><MapPin size={14}/> Adresse : {o.delivery_address}</p>}{shippingInfo(o.customer_note)&&<p className="web-order-note"><Truck size={14}/> Livraison : {shippingInfo(o.customer_note)?.wilaya} ({shippingInfo(o.customer_note)?.code}) · {money(shippingInfo(o.customer_note)?.price||0,shippingInfo(o.customer_note)?.currency||o.currency)}</p>}{o.customer_note&&!shippingInfo(o.customer_note)&&<p className="web-order-note">Note client : {o.customer_note}</p>}
 <div className="web-order-card-foot"><strong>Total à payer : {money(o.subtotal+(shippingInfo(o.customer_note)?.price||0),o.currency)}<small className="web-order-shipping-total">Articles : {money(o.subtotal,o.currency)}{shippingInfo(o.customer_note)?` · Livraison ${shippingInfo(o.customer_note)?.wilaya||''} : ${money(shippingInfo(o.customer_note)?.price||0,shippingInfo(o.customer_note)?.currency||o.currency)}`:''}</small></strong>{['pending','confirmed'].includes(o.status)&&confirmation(o)&&<a className="secondary-button" href={confirmation(o)} target="_blank" rel="noreferrer"><MessageCircle size={15}/> Confirmer sur WhatsApp</a>}<button type="button" className="secondary-button" onClick={()=>printOrders([o],true)}><Printer size={15}/> Imprimer</button>{o.delivery_id ? <button type="button" className="secondary-button" onClick={onOpenDelivery}><Truck size={15}/> BL créé · Voir Livraisons</button> : <button type="button" className="primary-button" disabled={creating===o.id || !o.delivery_address} onClick={()=>void confirmAndCreateDelivery(o)}>{creating===o.id?<RefreshCw size={15} className="spin"/>:<CheckCircle2 size={15}/>} Confirmer & créer BL</button>}<label>Statut<select value={o.status} disabled={busy===o.id} onChange={e=>void update(o.id,e.target.value)}>{statuses.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label></div>
 </article>)}</div>}
 </section>
}
