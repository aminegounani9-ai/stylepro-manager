import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { ClipboardList, Plus, RefreshCw, Truck, Printer, Search, PackageCheck, X, FileText, History } from 'lucide-react'
import SupplierDebts from './SupplierDebts'
import { supabase } from './lib/supabase'
import { escapePrintHtml, openPrintPreview } from './lib/printPreview'
import './purchases-pro.css'

type Supplier = { id:string; name:string; phone:string|null; email:string|null; address:string|null }
type Location = { id:string; name:string }
type Variant = { id:string; sku:string; size:string|null; color:string|null; purchase_cost:number; product_id:string; product?:{name:string}|null }
type Order = { id:string; order_number:string; status:string; total:number; order_date:string; expected_date:string|null; supplier_id:string|null; notes:string|null; currency:string; received_at:string|null; destination_location_id:string|null; supplier_invoice_number:string|null; supplier_invoice_date:string|null; due_date:string|null }
type Line = { id:string; variant_id:string; quantity_ordered:number; quantity_received:number; unit_cost:number; discount_amount:number; variant?:Variant }
type DraftLine = { variant_id:string; quantity:string; unit_cost:string; discount:string }
const today=()=>new Date().toISOString().slice(0,10)
const money=(v:number,c:string)=>new Intl.NumberFormat('fr-DZ',{maximumFractionDigits:2}).format(v)+' '+c

export default function PurchasesModule({storeId,userId,storeName,currency='DZD',canCancel=false}:{storeId:string;userId:string;storeName:string;currency?:string;canCancel?:boolean}) {
 const [suppliers,setSuppliers]=useState<Supplier[]>([])
 const [locations,setLocations]=useState<Location[]>([])
 const [variants,setVariants]=useState<Variant[]>([])
 const [orders,setOrders]=useState<Order[]>([])
 const [currentDate]=useState(today)
 const [lines,setLines]=useState<Record<string,Line[]>>({})
 const [loading,setLoading]=useState(false)
 const [saving,setSaving]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [search,setSearch]=useState('')
 const [showForm,setShowForm]=useState(false)
 const [supplierId,setSupplierId]=useState('')
 const [orderDate,setOrderDate]=useState(today())
 const [expectedDate,setExpectedDate]=useState('')
 const [invoiceNumber,setInvoiceNumber]=useState('')
 const [invoiceDate,setInvoiceDate]=useState('')
 const [dueDate,setDueDate]=useState('')
 const [statusFilter,setStatusFilter]=useState('all')
 const [expandedOrder,setExpandedOrder]=useState<string|null>(null)
 const [receiptHistory,setReceiptHistory]=useState<Record<string,{id:string;receipt_number:string;received_at:string;location_id:string;notes:string|null}[]>>({})
 const [invoiceEditing,setInvoiceEditing]=useState<Order|null>(null)
 const [invoiceDraft,setInvoiceDraft]=useState({number:'',date:'',due:''})
 const [locationId,setLocationId]=useState('')
 const [notes,setNotes]=useState('')
 const [draftLines,setDraftLines]=useState<DraftLine[]>([{variant_id:'',quantity:'1',unit_cost:'',discount:'0'}])
 const [newSupplier,setNewSupplier]=useState({name:'',phone:'',email:'',address:''})
 const [receiving,setReceiving]=useState<Order|null>(null)
 const [receiveLocation,setReceiveLocation]=useState('')
 const [receiveQty,setReceiveQty]=useState<Record<string,string>>({})

 const load=useCallback(async()=>{
  if(!storeId)return
  setLoading(true)
  try {
   const [s,l,v,o]=await Promise.all([
    supabase.from('suppliers').select('id,name,phone,email,address').eq('store_id',storeId).order('name'),
    supabase.from('stock_locations').select('id,name').eq('store_id',storeId).order('name'),
    supabase.from('product_variants').select('id,sku,size,color,purchase_cost,product_id,product:products(name)').eq('store_id',storeId).eq('active',true).order('sku'),
    supabase.from('purchase_orders').select('id,order_number,status,total,order_date,expected_date,supplier_id,notes,currency,received_at,destination_location_id,supplier_invoice_number,supplier_invoice_date,due_date').eq('store_id',storeId).order('created_at',{ascending:false}).limit(200)
   ])
   if(s.error)throw s.error;if(l.error)throw l.error;if(v.error)throw v.error;if(o.error)throw o.error
   setSuppliers((s.data||[]) as Supplier[]);setLocations((l.data||[]) as Location[]);setVariants((v.data||[]) as unknown as Variant[]);setOrders((o.data||[]) as Order[]);setError('')
   if(!locationId&&l.data?.[0])setLocationId(l.data[0].id)
  } catch(e){setError(e instanceof Error?e.message:'Chargement des achats impossible')}
  finally{setLoading(false)}
 },[storeId,locationId])
 useEffect(()=>{const timer=window.setTimeout(()=>{void load()},0);return()=>window.clearTimeout(timer)},[load])

 const totals=useMemo(()=>draftLines.reduce((a,x)=>a+Math.max(0,Number(x.quantity)||0)*Math.max(0,Number(x.unit_cost)||0)-Math.max(0,Number(x.discount)||0),0),[draftLines])
 const visible=orders.filter(o=>{const matches=[o.order_number,o.status,o.supplier_invoice_number||'',suppliers.find(s=>s.id===o.supplier_id)?.name||''].join(' ').toLowerCase().includes(search.toLowerCase());const late=['ordered','part_received'].includes(o.status)&&!!o.expected_date&&o.expected_date<currentDate;const statusMatches=statusFilter==='all'||(statusFilter==='late'?late:statusFilter==='open'?['draft','ordered','part_received'].includes(o.status):o.status===statusFilter);return matches&&statusMatches})
 const supplierName=(id:string|null)=>suppliers.find(s=>s.id===id)?.name||'Fournisseur non renseigné'

 async function addSupplier(){
  if(!newSupplier.name.trim())return
  setSaving(true);setError('');setNotice('')
  try{
   const {data,error:e}=await supabase.from('suppliers').insert({store_id:storeId,...newSupplier}).select('id,name,phone,email,address').single()
   if(e)throw e
   setSuppliers(p=>[...p,data as Supplier].sort((a,b)=>a.name.localeCompare(b.name)))
   setSupplierId(data.id);setNewSupplier({name:'',phone:'',email:'',address:''});setNotice('Fournisseur ajouté.')
  }catch(e){setError(e instanceof Error?e.message:'Ajout fournisseur impossible')}
  finally{setSaving(false)}
 }
 async function saveOrder(event:React.FormEvent){
  event.preventDefault();setSaving(true);setError('');setNotice('')
  try{
   if(!supplierId)throw new Error('Sélectionnez un fournisseur.')
   if(!locationId)throw new Error('Sélectionnez un emplacement de réception.')
   const clean=draftLines.filter(x=>x.variant_id&&Number(x.quantity)>0)
   if(!clean.length)throw new Error('Ajoutez au moins un article.')
   const orderNumber='ACH-'+new Date().toISOString().replace(/[-:TZ.]/g,'').slice(0,14)+'-'+crypto.randomUUID().slice(0,5).toUpperCase()
   const total=clean.reduce((a,x)=>a+Number(x.quantity)*Number(x.unit_cost)-Number(x.discount||0),0)
   if(clean.some(x=>!Number.isFinite(Number(x.quantity))||!Number.isInteger(Number(x.quantity))||Number(x.quantity)<=0||!Number.isFinite(Number(x.unit_cost))||Number(x.unit_cost)<0||!Number.isFinite(Number(x.discount||0))||Number(x.discount||0)<0||Number(x.discount||0)>Number(x.quantity)*Number(x.unit_cost)))throw new Error('Vérifiez les quantités, coûts unitaires et remises : les valeurs doivent être positives et la remise ne peut pas dépasser le montant de la ligne.')
   const {data:order,error:e}=await supabase.from('purchase_orders').insert({store_id:storeId,supplier_id:supplierId,order_number:orderNumber,status:'draft',total:Math.max(0,total),created_by:userId,order_date:orderDate,expected_date:expectedDate||null,supplier_invoice_number:invoiceNumber.trim()||null,supplier_invoice_date:invoiceDate||null,due_date:dueDate||null,currency,notes,destination_location_id:locationId}).select('id').single()
   if(e)throw e
   const payload=clean.map(x=>({store_id:storeId,purchase_order_id:order.id,variant_id:x.variant_id,quantity_ordered:Number(x.quantity),quantity_received:0,unit_cost:Number(x.unit_cost),discount_amount:Number(x.discount||0)}))
   const {error:le}=await supabase.from('purchase_order_items').insert(payload)
   if(le){await supabase.from('purchase_orders').delete().eq('id',order.id).eq('store_id',storeId);throw le}
   setNotice('Bon d’achat créé en brouillon. Confirmez la commande pour pouvoir réceptionner le stock.')
   setShowForm(false);setDraftLines([{variant_id:'',quantity:'1',unit_cost:'',discount:'0'}]);setNotes('');setInvoiceNumber('');setInvoiceDate('');setDueDate('');await load()
  }catch(e){setError(e instanceof Error?e.message:'Création du bon impossible')}
  finally{setSaving(false)}
 }
 async function setStatus(order:Order,status:string){
  setSaving(true);setError('')
  try{
   const {error:e}=await supabase.from('purchase_orders').update({status,updated_at:new Date().toISOString()}).eq('id',order.id).eq('store_id',storeId)
   if(e)throw e
   setNotice(status==='ordered'?'Commande confirmée.':'Commande mise à jour.');await load()
  }catch(e){setError(e instanceof Error?e.message:'Mise à jour impossible')}
  finally{setSaving(false)}
 }
 async function saveInvoice(){
  if(!invoiceEditing)return
  setSaving(true);setError('')
  try{
   const {error:e}=await supabase.from('purchase_orders').update({supplier_invoice_number:invoiceDraft.number.trim()||null,supplier_invoice_date:invoiceDraft.date||null,due_date:invoiceDraft.due||null,updated_at:new Date().toISOString()}).eq('id',invoiceEditing.id).eq('store_id',storeId)
   if(e)throw e
   setInvoiceEditing(null);setNotice('Informations de facture fournisseur mises à jour.');await load()
  }catch(e){setError(e instanceof Error?e.message:'Mise à jour de la facture impossible')}
  finally{setSaving(false)}
 }
 async function toggleHistory(order:Order){
  if(expandedOrder===order.id){setExpandedOrder(null);return}
  setExpandedOrder(order.id)
  if(receiptHistory[order.id])return
  const {data,error:e}=await supabase.from('purchase_receipts').select('id,receipt_number,received_at,location_id,notes').eq('store_id',storeId).eq('purchase_order_id',order.id).order('received_at',{ascending:false})
  if(e){setError(e.message);return}
  setReceiptHistory(p=>({...p,[order.id]:(data||[]) as {id:string;receipt_number:string;received_at:string;location_id:string;notes:string|null}[]}))
 }
 async function openReceive(order:Order){
  const {data,error:e}=await supabase.from('purchase_order_items').select('id,variant_id,quantity_ordered,quantity_received,unit_cost,discount_amount').eq('store_id',storeId).eq('purchase_order_id',order.id)
  if(e){setError(e.message);return}
  setLines(p=>({...p,[order.id]:(data||[]) as Line[]}));setReceiveQty(Object.fromEntries((data||[]).map(x=>[x.id,String(x.quantity_ordered-x.quantity_received)])))
  setReceiving(order);setReceiveLocation(order.destination_location_id||locations[0]?.id||'')
 }
 async function confirmReceipt(){
  if(!receiving||!receiveLocation)return
  setSaving(true);setError('')
  try{
   const items=(lines[receiving.id]||[]).map(x=>({purchase_order_item_id:x.id,quantity_received:Number(receiveQty[x.id]||0)})).filter(x=>x.quantity_received>0)
   if(!items.length)throw new Error('Saisissez au moins une quantité reçue.')
   const {data,error:e}=await supabase.rpc('confirm_purchase_receipt',{p_store_id:storeId,p_purchase_order_id:receiving.id,p_location_id:receiveLocation,p_items:items,p_idempotency_key:crypto.randomUUID(),p_notes:null})
   if(e)throw e
   setNotice('Réception enregistrée et stock mis à jour. Référence : '+(data?.receipt_number||'OK'));setReceiving(null);await load()
  }catch(e){setError(e instanceof Error?e.message:'Réception impossible')}
  finally{setSaving(false)}
 }
 async function printOrder(order:Order){
  // Opened before the request: browsers block a window that no longer follows a tap.
  const popup=window.open('','_blank')
  if(!popup){setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du rapport.');return}
  const {data,error:e}=await supabase.from('purchase_order_items').select('id,variant_id,quantity_ordered,quantity_received,unit_cost,discount_amount,variant:product_variants(sku,size,color,product:products(name))').eq('store_id',storeId).eq('purchase_order_id',order.id)
  if(e){popup.close();setError(e.message);return}
  type Named={name?:string};type Detail={sku?:string|null;size?:string|null;color?:string|null;product?:Named|Named[]|null}
  // The database answers with one object, although the generated types announce a list.
  const one=<T,>(value:T|T[]|null|undefined)=>Array.isArray(value)?value[0]:value??undefined
  const content=(thermal:boolean)=>{
  const rows=(data||[]).map((x)=>{const v:Detail=one(x.variant as Detail|Detail[]|null)??{};const p=one(v.product);const name=escapePrintHtml(p?.name||'Article');const sku=escapePrintHtml(v.sku||'');const variant=escapePrintHtml([v.size,v.color].filter(Boolean).join(' / '));const qty=Number(x.quantity_ordered);const unit=money(Number(x.unit_cost),currency);const line=money(qty*Number(x.unit_cost)-Number(x.discount_amount||0),currency);return thermal?'<tr><td><strong>'+name+'</strong><br><small>'+sku+' · '+variant+'</small><br><small>PU : '+unit+'</small></td><td style="text-align:center">'+qty+'</td><td style="text-align:right">'+line+'</td></tr>':'<tr><td>'+name+'</td><td>'+sku+'</td><td>'+variant+'</td><td>'+qty+'</td><td>'+unit+'</td><td>'+line+'</td></tr>'}).join('')
  const table=thermal?'<table><thead><tr><th>Article / détail</th><th>Qté</th><th>Total</th></tr></thead><tbody>'+rows+'</tbody></table>':'<table><thead><tr><th>Article</th><th>SKU</th><th>Variante</th><th>Qté</th><th>Coût unitaire</th><th>Total</th></tr></thead><tbody>'+rows+'</tbody></table>'
  const invoiceInfo=order.supplier_invoice_number?'<p>Facture fournisseur : '+escapePrintHtml(order.supplier_invoice_number)+' · Date : '+escapePrintHtml(order.supplier_invoice_date||'—')+' · Échéance : '+escapePrintHtml(order.due_date||'—')+'</p>':''
  return '<p><span>Date : '+escapePrintHtml(order.order_date)+'</span> · <span>Livraison prévue : '+escapePrintHtml(order.expected_date||'—')+'</span></p>'+invoiceInfo+table+'<h2>Total : '+money(Number(order.total),currency)+'</h2><p>'+escapePrintHtml(order.notes||'')+'</p>'+(thermal?'':'<p>Signature fournisseur : ____________________ &nbsp; Réception : ____________________</p>')
  }
  openPrintPreview({storeName,title:'Bon de commande fournisseur',subtitle:order.order_number+' · '+supplierName(order.supplier_id),content,popup})
 }
 return <><section className="panel purchases-module">
  <div className="panel-title"><ClipboardList size={22}/><div><h2>Gestion des achats</h2><p>Commandes fournisseurs, réceptions et entrées de stock · {storeName}</p></div><button className="secondary-button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Actualiser</button><button type="button" className="primary-button" aria-expanded={showForm} aria-controls="purchase-order-form" onClick={(event)=>{event.preventDefault();event.stopPropagation();setError('');setNotice('');setShowForm(true)}}><Plus size={16}/> {showForm?'Bon ouvert':'Nouveau bon'}</button></div>
  {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}
  <div className="purchase-kpis"><div><small>Bons de commande</small><strong>{orders.length}</strong><span>Toutes périodes</span></div><div><small>Commandes ouvertes</small><strong>{orders.filter(x=>['draft','ordered','part_received'].includes(x.status)).length}</strong><span>Brouillons et livraisons en cours</span></div><div><small>Livraisons en retard</small><strong>{orders.filter(x=>['ordered','part_received'].includes(x.status)&&!!x.expected_date&&x.expected_date<currentDate).length}</strong><span>Date prévue dépassée</span></div><div><small>Montant des achats</small><strong>{money(orders.reduce((a,x)=>a+Number(x.total),0),currency)}</strong><span>Montant total des bons</span></div></div>
  {showForm&&<form id="purchase-order-form" className="purchase-form" onSubmit={saveOrder} style={{display:"grid",visibility:"visible",opacity:1}}>
   <div className="panel-heading"><h3>Nouveau bon de commande</h3><button type="button" className="icon-button" onClick={()=>setShowForm(false)}><X size={16}/></button></div>
   <div className="purchase-grid">
    <label className="field">Fournisseur<select required value={supplierId} onChange={e=>setSupplierId(e.target.value)}><option value="">Choisir</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label className="field">Date commande<input type="date" value={orderDate} onChange={e=>setOrderDate(e.target.value)} required/></label>
    <label className="field">Livraison prévue<input type="date" value={expectedDate} onChange={e=>setExpectedDate(e.target.value)}/></label>
    <label className="field">N° facture fournisseur (facultatif)<input value={invoiceNumber} onChange={e=>setInvoiceNumber(e.target.value)} placeholder="N° facture"/></label>
    <label className="field">Date facture<input type="date" value={invoiceDate} onChange={e=>setInvoiceDate(e.target.value)}/></label>
    <label className="field">Date d'échéance<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
    <label className="field">Emplacement réception<select value={locationId} onChange={e=>setLocationId(e.target.value)} required><option value="">Choisir</option>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
   </div>
   <div className="purchase-supplier-add"><label className="field">Nom du fournisseur<input placeholder="Nom du fournisseur" value={newSupplier.name} onChange={e=>setNewSupplier(p=>({...p,name:e.target.value}))}/></label><label className="field">Téléphone<input placeholder="Téléphone" value={newSupplier.phone} onChange={e=>setNewSupplier(p=>({...p,phone:e.target.value}))}/></label><label className="field">E-mail<input type="email" placeholder="E-mail" value={newSupplier.email} onChange={e=>setNewSupplier(p=>({...p,email:e.target.value}))}/></label><label className="field">Adresse<input placeholder="Adresse du fournisseur" value={newSupplier.address} onChange={e=>setNewSupplier(p=>({...p,address:e.target.value}))}/></label><button type="button" className="secondary-button" disabled={saving||!newSupplier.name.trim()} onClick={()=>void addSupplier()}><Plus size={15}/> Ajouter fournisseur</button></div>
   <h3>Articles commandés</h3>
   {draftLines.map((line,i)=><div className="purchase-line" key={i}><label className="field">Article / variante<select required value={line.variant_id} onChange={e=>setDraftLines(p=>p.map((x,j)=>j===i?{...x,variant_id:e.target.value,unit_cost:String(variants.find(v=>v.id===e.target.value)?.purchase_cost??0)}:x))}><option value="">Choisir un article</option>{variants.map(v=><option key={v.id} value={v.id}>{v.product?.name||'Article'} · {v.sku} · {[v.size,v.color].filter(Boolean).join('/')}</option>)}</select></label><label className="field">Quantité<input type="number" min="1" step="1" aria-label="Quantité" value={line.quantity} onChange={e=>setDraftLines(p=>p.map((x,j)=>j===i?{...x,quantity:e.target.value}:x))}/></label><label className="field">Coût unitaire<input type="number" min="0" step=".01" aria-label="Coût unitaire" placeholder="0,00" value={line.unit_cost} onChange={e=>setDraftLines(p=>p.map((x,j)=>j===i?{...x,unit_cost:e.target.value}:x))}/></label><label className="field">Remise<input type="number" min="0" step=".01" aria-label="Remise" placeholder="0,00" value={line.discount} onChange={e=>setDraftLines(p=>p.map((x,j)=>j===i?{...x,discount:e.target.value}:x))}/></label><button type="button" className="icon-button" title="Supprimer cette ligne" aria-label="Supprimer cette ligne" onClick={()=>setDraftLines(p=>p.filter((_,j)=>j!==i))} disabled={draftLines.length===1}><X size={15}/></button></div>)}
   <button type="button" className="secondary-button" onClick={()=>setDraftLines(p=>[...p,{variant_id:'',quantity:'1',unit_cost:'',discount:'0'}])}><Plus size={15}/> Ajouter une ligne</button>
   <label className="field">Notes / informations complémentaires<textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={2}/></label>
   <div className="purchase-form-footer"><strong>Total estimé : {money(totals,currency)}</strong><button className="primary-button" disabled={saving}>{saving?'Enregistrement…':'Enregistrer brouillon'}</button></div>
  </form>}
  <div className="purchase-toolbar"><label><Search size={16}/><span>Recherche</span><input placeholder="Bon, fournisseur, facture…" value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="purchase-filter-label">Statut<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">Tous les statuts</option><option value="open">Commandes ouvertes</option><option value="late">En retard</option><option value="draft">Brouillon</option><option value="ordered">Commandée</option><option value="part_received">Partiellement reçue</option><option value="received">Réceptionnée</option><option value="cancelled">Annulée</option></select></label></div>
  <div className="table-wrap"><table className="data-table"><thead><tr><th>Bon</th><th>Fournisseur</th><th>Date</th><th>Livraison prévue</th><th>Statut</th><th>Facture fournisseur</th><th>Total</th><th>Actions</th></tr></thead><tbody>
   {visible.map(o=><Fragment key={o.id}><tr><td><strong>{o.order_number}</strong></td><td>{supplierName(o.supplier_id)}</td><td>{o.order_date}</td><td>{o.expected_date||'—'}</td><td><span className={'purchase-status '+o.status}>{({draft:'Brouillon',ordered:'Commandée',part_received:'Partiellement reçue',received:'Réceptionnée',cancelled:'Annulée'} as Record<string,string>)[o.status]||o.status}</span>{['ordered','part_received'].includes(o.status)&&o.expected_date&&o.expected_date<currentDate&&<small className="purchase-late-label">En retard</small>}</td><td>{o.supplier_invoice_number||'—'}{o.due_date&&<small className="purchase-invoice-due">Échéance : {o.due_date}</small>}</td><td>{money(Number(o.total),currency)}</td><td className="purchase-actions"><button className="icon-button" title="Aperçu / Imprimer" onClick={()=>void printOrder(o)}><Printer size={15}/></button><button className="icon-button" title="Facture fournisseur" onClick={()=>{setInvoiceEditing(o);setInvoiceDraft({number:o.supplier_invoice_number||'',date:o.supplier_invoice_date||'',due:o.due_date||''})}}><FileText size={15}/></button><button className="icon-button" title="Historique des réceptions" onClick={()=>void toggleHistory(o)}><History size={15}/></button>{o.status==='draft'&&<button className="secondary-button" onClick={()=>void setStatus(o,'ordered')} disabled={saving}>Confirmer</button>}{['ordered','part_received'].includes(o.status)&&<button className="secondary-button" onClick={()=>void openReceive(o)}><PackageCheck size={15}/> Réception</button>}</td></tr>{expandedOrder===o.id&&<tr className="purchase-history-row"><td colSpan={8}><strong>Historique des réceptions</strong>{!receiptHistory[o.id]?<p>Chargement de l'historique…</p>:receiptHistory[o.id].length===0?<p>Aucune réception enregistrée.</p>:<div className="purchase-history-list">{receiptHistory[o.id].map(r=><div key={r.id}><strong>{r.receipt_number}</strong><span>{new Date(r.received_at).toLocaleString('fr-DZ')}</span><span>{locations.find(l=>l.id===r.location_id)?.name||'Emplacement'}</span><small>{r.notes||'—'}</small></div>)}</div>}</td></tr>}</Fragment>)}
   {!visible.length&&<tr><td colSpan={8} className="empty-state">Aucun bon de commande trouvé.</td></tr>}
  </tbody></table></div>
  {invoiceEditing&&<div className="purchase-modal-backdrop"><div className="purchase-modal"><div className="panel-heading"><div><h3>Facture fournisseur</h3><p>{invoiceEditing.order_number} · {supplierName(invoiceEditing.supplier_id)}</p></div><button className="icon-button" onClick={()=>setInvoiceEditing(null)}><X size={16}/></button></div><label className="field">Numéro de facture<input value={invoiceDraft.number} onChange={e=>setInvoiceDraft(p=>({...p,number:e.target.value}))} placeholder="Référence facture fournisseur"/></label><label className="field">Date de facture<input type="date" value={invoiceDraft.date} onChange={e=>setInvoiceDraft(p=>({...p,date:e.target.value}))}/></label><label className="field">Date d'échéance<input type="date" value={invoiceDraft.due} onChange={e=>setInvoiceDraft(p=>({...p,due:e.target.value}))}/></label><button className="primary-button" onClick={()=>void saveInvoice()} disabled={saving}>{saving?'Enregistrement…':'Enregistrer la facture'}</button></div></div>}
  {receiving&&<div className="purchase-modal-backdrop"><div className="purchase-modal"><div className="panel-heading"><div><h3>Réception marchandises</h3><p>{receiving.order_number} · {supplierName(receiving.supplier_id)}</p></div><button className="icon-button" onClick={()=>setReceiving(null)}><X size={16}/></button></div><label className="field">Emplacement de réception<select value={receiveLocation} onChange={e=>setReceiveLocation(e.target.value)}>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>{(lines[receiving.id]||[]).map(x=><div className="purchase-receive-line" key={x.id}><span>{variants.find(v=>v.id===x.variant_id)?.sku||x.variant_id.slice(0,8)}<small>Commandé : {x.quantity_ordered} · Déjà reçu : {x.quantity_received} · Reste : {x.quantity_ordered-x.quantity_received}</small></span><label className="field">Quantité reçue<input type="number" min="0" max={x.quantity_ordered-x.quantity_received} value={receiveQty[x.id]||'0'} onChange={e=>setReceiveQty(p=>({...p,[x.id]:e.target.value}))}/></label></div>)}<button className="primary-button" disabled={saving} onClick={()=>void confirmReceipt()}><Truck size={16}/> Confirmer la réception</button></div></div>}
 </section>
 <SupplierDebts storeId={storeId} storeName={storeName} userId={userId} currency={currency} canCancel={canCancel} refreshKey={orders}/></>
}
