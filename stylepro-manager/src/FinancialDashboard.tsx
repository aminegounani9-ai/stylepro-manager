import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, ArrowDownRight, ArrowUpRight, Banknote, CalendarDays, Download, FileText, Printer, RefreshCw, TrendingUp, Wallet } from 'lucide-react'
import { supabase } from './lib/supabase'
import { escapePrintHtml, openPrintPreview } from './lib/printPreview'
import './financial-dashboard.css'

type Sale = { id:string; sale_number:number; total:number; status:string; created_at:string; currency:string }
type Expense = { id:string; description:string; amount:number; expense_date:string; expense_type:string; payment_source:string; payee_name:string|null }
type Payment = { amount:number; method:string; status:string; created_at:string }
type Purchase = { id:string; order_number:string; status:string; total:number; due_date:string|null; supplier_id:string|null }
type CashSession = { id:string; opened_at:string; closed_at:string|null; status:string; expected_cash:number|null; closing_cash_count:number|null; cash_difference:number|null; net_profit:number|null }
type Reservation = { id:string; reservation_number:number; item_description:string; quantity:number; quantity_reserve:number; quantity_boutique:number; total_amount:number; status:string; created_at:string }
type ReservationPayment = { reservation_id:string; amount:number; created_at:string }

type Props = { storeId:string; storeName:string; currency?:string }
const localDate = (d:Date) => new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
const money = (n:number,c:string) => new Intl.NumberFormat('fr-DZ',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' '+c
const monthStart = (months:number) => { const d=new Date(); d.setDate(1); d.setMonth(d.getMonth()-months); return localDate(d) }

const EXPENSE_TYPES: Record<string,string> = { cash_withdrawal:'Retrait de caisse', salary:'Salaire / avance', delivery:'Livraison / transport', company:'Dépense de l’entreprise', other:'Autre dépense' }
const typeLabel = (type:string) => EXPENSE_TYPES[type] ?? type.replaceAll('_',' ')
export default function FinancialDashboard({storeId,storeName,currency='DZD'}:Props) {
 const [period,setPeriod]=useState<'month'|'quarter'|'year'>('month')
 const [sales,setSales]=useState<Sale[]>([])
 const [expenses,setExpenses]=useState<Expense[]>([])
 const [payments,setPayments]=useState<Payment[]>([])
 const [purchases,setPurchases]=useState<Purchase[]>([])
 const [sessions,setSessions]=useState<CashSession[]>([])
 const [reservations,setReservations]=useState<Reservation[]>([])
 const [reservationPayments,setReservationPayments]=useState<ReservationPayment[]>([])
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const load=useCallback(async()=>{
  if(!storeId)return
  setLoading(true);setError('')
  try {
   const from=period==='month'?monthStart(0):period==='quarter'?monthStart(2):monthStart(11)
   const [s,e,p,o,c,rp,rpay]=await Promise.all([
    supabase.from('sales').select('id,sale_number,total,status,created_at,currency').eq('store_id',storeId).gte('created_at',from+'T00:00:00').order('created_at',{ascending:false}).limit(5000),
    supabase.from('expenses').select('id,description,amount,expense_date,expense_type,payment_source,payee_name').eq('store_id',storeId).gte('expense_date',from).order('expense_date',{ascending:false}).limit(5000),
    supabase.from('payments').select('amount,method,status,created_at').eq('store_id',storeId).gte('created_at',from+'T00:00:00').limit(5000),
    supabase.from('purchase_orders').select('id,order_number,status,total,due_date,supplier_id').eq('store_id',storeId).in('status',['draft','ordered','part_received']).order('created_at',{ascending:false}).limit(500),
    supabase.from('cash_register_sessions').select('id,opened_at,closed_at,status,expected_cash,closing_cash_count,cash_difference,net_profit').eq('store_id',storeId).gte('opened_at',from+'T00:00:00').order('opened_at',{ascending:false}).limit(100),
    supabase.from('customer_reservations').select('id,reservation_number,item_description,quantity,quantity_reserve,quantity_boutique,total_amount,status,created_at').eq('store_id',storeId).order('created_at',{ascending:false}).limit(3000),
    supabase.from('customer_reservation_payments').select('reservation_id,amount,created_at').eq('store_id',storeId).order('created_at',{ascending:false}).limit(10000),
   ])
   if(s.error)throw s.error;if(e.error)throw e.error;if(p.error)throw p.error;if(o.error)throw o.error;if(c.error)throw c.error
   setSales((s.data||[]) as Sale[]);setExpenses((e.data||[]) as Expense[]);setPayments((p.data||[]) as Payment[]);setPurchases((o.data||[]) as Purchase[]);setSessions((c.data||[]) as CashSession[])
   if(!rp.error && !rpay.error){setReservations((rp.data||[]) as Reservation[]);setReservationPayments((rpay.data||[]) as ReservationPayment[])}else{setReservations([]);setReservationPayments([])}
  } catch(err){setError(err instanceof Error?err.message:'Impossible de charger les données financières.')}
  finally{setLoading(false)}
 },[storeId,period])
 useEffect(()=>{const t=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(t)},[load])
 const completed=sales.filter(s=>['completed','paid','closed'].includes(s.status))
 const revenue=completed.reduce((a,s)=>a+Number(s.total||0),0)
 const expensesTotal=expenses.reduce((a,e)=>a+Number(e.amount||0),0)
 const cashPaid=payments.filter(p=>p.status==='received'&&['cash','mixed'].includes(p.method)).reduce((a,p)=>a+Number(p.amount||0),0)
 const bankPaid=payments.filter(p=>p.status==='received'&&!['cash','mixed'].includes(p.method)).reduce((a,p)=>a+Number(p.amount||0),0)
 const openPurchases=purchases.reduce((a,p)=>a+Number(p.total||0),0)
 const estimatedResult=revenue-expensesTotal
 const activeReservations=reservations.filter(r=>['reserved','ready'].includes(r.status))
 const paidByReservation=reservationPayments.reduce<Record<string,number>>((map,p)=>{map[p.reservation_id]=(map[p.reservation_id]||0)+Number(p.amount||0);return map},{})
 const reservationOutstanding=activeReservations.reduce((sum,r)=>sum+Math.max(0,Number(r.total_amount)-(paidByReservation[r.id]||0)),0)
 const reservationAdvancesInPeriod=reservationPayments.filter(p=>p.created_at>=monthStart(period==='month'?0:period==='quarter'?2:11)+'T00:00:00').reduce((sum,p)=>sum+Number(p.amount||0),0)
 const reserveUnits=activeReservations.reduce((sum,r)=>sum+Number(r.quantity_reserve||0),0)
 const boutiqueUnits=activeReservations.reduce((sum,r)=>sum+Number(r.quantity_boutique||0),0)
 const expenseByType=useMemo(()=>Object.entries(expenses.reduce<Record<string,number>>((a,e)=>{a[e.expense_type]=(a[e.expense_type]||0)+Number(e.amount||0);return a},{})).sort((a,b)=>b[1]-a[1]),[expenses])
 const daily=(()=>{
  const count=period==='month'?new Date().getDate():period==='quarter'?90:365
  const buckets=Array.from({length:period==='month'?Math.min(count,31):period==='quarter'?3:12},(_,i)=>({label:period==='month'?String(i+1):period==='quarter'?['M-2','M-1','Ce mois'][i]:['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Août','Sep','Oct','Nov','Déc'][i],value:0}))
  for(const sale of sales){if(!['completed','paid','closed'].includes(sale.status))continue;const d=new Date(sale.created_at);const age=(new Date().getFullYear()-d.getFullYear())*12+new Date().getMonth()-d.getMonth();const idx=period==='month'?d.getDate()-1:period==='quarter'?Math.max(0,Math.min(2,2-age)):d.getMonth();if(buckets[idx])buckets[idx].value+=Number(sale.total||0)}
  return buckets
 })()
 const maxDaily=Math.max(1,...daily.map(x=>x.value))
 const latestSessions=sessions.slice(0,6)
 function exportCsv(){
  const quote=(v:unknown)=>'"'+String(v??'').replace(/"/g,'""')+'"'
  const rows=[['Boutique',storeName],['Période',period],['Chiffre d’affaires',revenue],['Dépenses',expensesTotal],['Résultat estimatif',estimatedResult],['Bons d’arrhes actifs',activeReservations.length],['Avances clients sur la période',reservationAdvancesInPeriod],['Solde restant des bons actifs',reservationOutstanding],['Quantité depuis Réserve',reserveUnits],['Quantité depuis Boutique',boutiqueUnits],[],['Date','Type','Description','Bénéficiaire','Source','Montant'],...expenses.map(e=>[e.expense_date,typeLabel(e.expense_type),e.description,e.payee_name,e.payment_source,e.amount]),[],['Bon','Article','Qté','Réserve','Boutique','Montant total','Avances reçues','Reste','Statut'],...activeReservations.map(r=>[r.reservation_number,r.item_description,r.quantity,r.quantity_reserve,r.quantity_boutique,r.total_amount,paidByReservation[r.id]||0,Math.max(0,Number(r.total_amount)-(paidByReservation[r.id]||0)),r.status])]
  const blob=new Blob(['\uFEFF'+rows.map(r=>r.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'})
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='stylepro-situation-financiere.csv';a.click();URL.revokeObjectURL(url)
 }
 function printReport(){
  const expenseRows=expenses.slice(0,250).map(e=>'<tr><td>'+escapePrintHtml(e.expense_date)+'</td><td>'+escapePrintHtml(typeLabel(e.expense_type))+'</td><td>'+escapePrintHtml(e.description)+'</td><td>'+escapePrintHtml(e.payee_name||'—')+'</td><td style="text-align:right">'+escapePrintHtml(money(Number(e.amount),currency))+'</td></tr>').join('')
  const reservationRows=activeReservations.slice(0,500).map(r=>'<tr><td>#'+escapePrintHtml(String(r.reservation_number))+'</td><td>'+escapePrintHtml(r.item_description)+'</td><td>'+r.quantity+'</td><td>'+r.quantity_reserve+'</td><td>'+r.quantity_boutique+'</td><td>'+escapePrintHtml(money(Number(r.total_amount),currency))+'</td><td>'+escapePrintHtml(money(paidByReservation[r.id]||0,currency))+'</td><td>'+escapePrintHtml(money(Math.max(0,Number(r.total_amount)-(paidByReservation[r.id]||0)),currency))+'</td></tr>').join('');const content='<div class="summary-grid"><div class="summary-card"><span>Chiffre d’affaires</span><strong>'+escapePrintHtml(money(revenue,currency))+'</strong></div><div class="summary-card"><span>Dépenses</span><strong>'+escapePrintHtml(money(expensesTotal,currency))+'</strong></div><div class="summary-card"><span>Résultat estimatif</span><strong>'+escapePrintHtml(money(estimatedResult,currency))+'</strong></div><div class="summary-card"><span>Commandes ouvertes</span><strong>'+escapePrintHtml(money(openPurchases,currency))+'</strong></div></div><h3>Réservations et bons d’arrhes</h3><p>'+activeReservations.length+' bon(s) actif(s) · Avances période : '+escapePrintHtml(money(reservationAdvancesInPeriod,currency))+' · Solde restant : '+escapePrintHtml(money(reservationOutstanding,currency))+' · Réserve : '+reserveUnits+' · Boutique : '+boutiqueUnits+'</p><table><thead><tr><th>Bon</th><th>Article</th><th>Qté</th><th>Réserve</th><th>Boutique</th><th>Total</th><th>Avances</th><th>Reste</th></tr></thead><tbody>'+reservationRows+'</tbody></table><h3>Détail des dépenses</h3><table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Bénéficiaire</th><th>Montant</th></tr></thead><tbody>'+expenseRows+'</tbody></table><p>Le résultat estimatif correspond au chiffre d’affaires enregistré moins les dépenses saisies. Il ne constitue pas un bénéfice comptable certifié et ne déduit pas automatiquement le coût des marchandises.</p>'
  if(!openPrintPreview({title:'Situation financière',storeName,subtitle:'Période : '+(period==='month'?'Mois en cours':period==='quarter'?'3 derniers mois':'12 derniers mois')+' · '+currency,content,format:'a4'}))setError('Autorisez les fenêtres pop-up pour afficher l’aperçu.')
 }
 return <section className="panel financial-page">
  <header className="financial-hero"><div className="financial-icon"><Activity size={25}/></div><div><span className="financial-kicker">PILOTAGE FINANCIER</span><h2>Situation financière</h2><p>Vue consolidée des ventes, dépenses, commandes et clôtures de caisse · {storeName}</p></div><div className="financial-actions"><select value={period} onChange={e=>setPeriod(e.target.value as typeof period)} aria-label="Période"><option value="month">Ce mois</option><option value="quarter">3 derniers mois</option><option value="year">12 derniers mois</option></select><button type="button" className="secondary-button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Actualiser</button></div></header>
  {error&&<div className="alert error">{error}</div>}
  <div className="financial-kpis">
   <article><span><ArrowUpRight size={17}/> Chiffre d’affaires</span><strong>{money(revenue,currency)}</strong><small>{completed.length} ventes finalisées</small></article>
   <article><span><ArrowDownRight size={17}/> Dépenses enregistrées</span><strong>{money(expensesTotal,currency)}</strong><small>{expenses.length} opérations</small></article>
   <article className={estimatedResult>=0?'positive':'negative'}><span><TrendingUp size={17}/> Résultat estimatif</span><strong>{money(estimatedResult,currency)}</strong><small>CA moins dépenses saisies</small></article>
   <article><span><Wallet size={17}/> Commandes ouvertes</span><strong>{money(openPurchases,currency)}</strong><small>{purchases.length} bons non clôturés · pas un solde fournisseur payé</small></article>
   <article><span><FileText size={17}/> Bons d’arrhes actifs</span><strong>{activeReservations.length}</strong><small>Réserve : {reserveUnits} · Boutique : {boutiqueUnits}</small></article>
   <article><span><Banknote size={17}/> Avances clients</span><strong>{money(reservationAdvancesInPeriod,currency)}</strong><small>Avances reçues sur la période · reste actif : {money(reservationOutstanding,currency)}</small></article>
  </div>
  <div className="financial-grid">
   <section className="financial-card financial-chart"><div className="financial-card-head"><div><h3>Évolution du chiffre d’affaires</h3><p>Ventes finalisées sur la période</p></div><Banknote size={19}/></div><div className="financial-bars">{daily.map((d,i)=><div className="financial-bar-column" key={i}><div className="financial-bar-track"><span style={{height:(d.value/maxDaily*100)+'%'}} title={money(d.value,currency)} /></div><small>{d.label}</small></div>)}</div></section>
   <section className="financial-card"><div className="financial-card-head"><div><h3>Répartition des paiements</h3><p>Paiements confirmés enregistrés</p></div></div><div className="financial-payment-row"><span>Espèces / mixte</span><strong>{money(cashPaid,currency)}</strong></div><div className="financial-payment-row"><span>Carte / autres</span><strong>{money(bankPaid,currency)}</strong></div><div className="financial-payment-total"><span>Total paiements</span><strong>{money(cashPaid+bankPaid,currency)}</strong></div><p className="financial-muted">Les modes sont repris tels qu’enregistrés dans les paiements du point de vente.</p></section>
   <section className="financial-card"><div className="financial-card-head"><div><h3>Dépenses par catégorie</h3><p>Sur la période sélectionnée</p></div></div>{expenseByType.length?expenseByType.map(([name,value])=><div className="financial-payment-row" key={name}><span>{typeLabel(name)}</span><strong>{money(value,currency)}</strong></div>):<p className="financial-muted">Aucune dépense enregistrée.</p>}</section>
   <section className="financial-card"><div className="financial-card-head"><div><h3>Dernières clôtures de caisse</h3><p>Rapprochement du montant théorique et compté</p></div></div>{latestSessions.length?latestSessions.map(s=><div className="financial-session" key={s.id}><span>{new Date(s.opened_at).toLocaleDateString('fr-DZ')} · {s.status==='open'?'Ouverte':'Clôturée'}</span><strong>{s.cash_difference==null?'En cours':money(Number(s.cash_difference),currency)}</strong></div>):<p className="financial-muted">Aucune session sur cette période.</p>}</section>
  </div>
  <section className="financial-card financial-reservations">
   <div className="financial-card-head"><div><h3>Réservations & bons d’arrhes</h3><p>Suivi des quantités retirées de chaque source et des avances reçues.</p></div><FileText size={19}/></div>
   <div className="financial-reservation-summary"><span>{activeReservations.length} bon(s) actif(s)</span><span>Réserve : <strong>{reserveUnits}</strong></span><span>Boutique : <strong>{boutiqueUnits}</strong></span><span>Reste à percevoir : <strong>{money(reservationOutstanding,currency)}</strong></span></div>
   <div className="financial-table-wrap"><table><thead><tr><th>Bon</th><th>Article</th><th>Qté</th><th>Réserve</th><th>Boutique</th><th>Avances</th><th>Reste</th><th>Statut</th></tr></thead><tbody>
    {activeReservations.slice(0,100).map(r=><tr key={r.id}><td>#{r.reservation_number}</td><td>{r.item_description}</td><td>{r.quantity}</td><td>{r.quantity_reserve}</td><td>{r.quantity_boutique}</td><td>{money(paidByReservation[r.id]||0,currency)}</td><td>{money(Math.max(0,Number(r.total_amount)-(paidByReservation[r.id]||0)),currency)}</td><td>{r.status==='ready'?'Prêt':r.status==='reserved'?'Réservé':r.status}</td></tr>)}
    {!activeReservations.length&&<tr><td colSpan={8} className="financial-muted">Aucun bon actif.</td></tr>}
   </tbody></table></div>
  </section>
  <section className="financial-card financial-expenses"><div className="financial-card-head"><div><h3>Dernières dépenses</h3><p>Historique financier de la boutique</p></div><div className="financial-actions"><button type="button" className="secondary-button" onClick={printReport} disabled={loading}><Printer size={15}/> Imprimer</button><button type="button" className="secondary-button" onClick={exportCsv} disabled={!expenses.length}><Download size={15}/> Export CSV</button></div></div><div className="financial-table-wrap"><table><thead><tr><th>Date</th><th>Description</th><th>Type</th><th>Bénéficiaire</th><th>Source</th><th>Montant</th></tr></thead><tbody>{expenses.slice(0,12).map(e=><tr key={e.id}><td>{e.expense_date}</td><td>{e.description}</td><td>{typeLabel(e.expense_type)}</td><td>{e.payee_name||'—'}</td><td>{e.payment_source}</td><td>{money(Number(e.amount),currency)}</td></tr>)}{!expenses.length&&<tr><td colSpan={6} className="financial-muted">{loading?'Chargement…':'Aucune dépense enregistrée.'}</td></tr>}</tbody></table></div></section>
  <footer className="financial-footnote"><CalendarDays size={15}/><span>Les données sont isolées par boutique. Les commandes ouvertes représentent des engagements d’achat, pas des factures fournisseurs impayées. Le résultat affiché est indicatif : il ne déduit pas le coût des marchandises ni les autres charges non saisies.</span></footer>
 </section>
}
