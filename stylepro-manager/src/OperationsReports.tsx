import { uiText } from './i18n/translate'
import { useEffect, useMemo, useState } from 'react'
import { Download, FileText, Printer, PackageCheck, WalletCards, CalendarDays } from 'lucide-react'
import { supabase } from './lib/supabase'
import { escapePrintHtml, openPrintPreview } from './lib/printPreview'

type Sale = { id: string; sale_number: number; total: number; status: string; created_at: string; completed_at?: string | null }
type Expense = { amount: number; expense_date: string }
type ReturnRecord = { sale_id: string; total: number; created_at: string }
type LowStock = { id: string; sku: string; current: number; minimum: number }
type Reservation = { id: string; reservation_number: number; item_description: string; quantity: number; quantity_reserve: number; quantity_boutique: number; total_amount: number; status: string; created_at: string }
type ReservationPayment = { reservation_id: string; amount: number; created_at: string }

type Props = {
  storeId: string
  sales: Sale[]
  expenses: Expense[]
  returns: ReturnRecord[]
  lowStock: LowStock[]
  currency: string
  storeName: string
}

const localDateKey = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
const formatMoney = (value: number, currency: string) =>
  `${Number(value || 0).toLocaleString('fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
const reservationStatusLabel = (status: string) => (({ reserved: 'Réservé', ready: 'Prêt à retirer', delivered: 'Remis au client', cancelled: 'Annulé' } as Record<string, string>)[status] || status)
const csvCell = (value: unknown) => {
  const text = String(value ?? '')
  const safe = /^[=+@-]/.test(text) ? "'" + text : text
  return '"' + safe.replace(/"/g, '""') + '"'
}
export default function OperationsReports({ storeId, sales, expenses, returns, lowStock, currency, storeName }: Props) {
  const today = localDateKey(new Date())
  const [dateFrom, setDateFrom] = useState(today)
  const [dateTo, setDateTo] = useState(today)
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [reservationPayments, setReservationPayments] = useState<ReservationPayment[]>([])
  const [reservationLoading, setReservationLoading] = useState(false)
  const validRange = dateFrom <= dateTo

  useEffect(() => {
    if (!storeId) return
    let active = true
    const loadReservations = async () => {
      setReservationLoading(true)
      setReservations([])
      setReservationPayments([])
      const [reservationResult, paymentResult] = await Promise.all([
        supabase.from('customer_reservations').select('id,reservation_number,item_description,quantity,quantity_reserve,quantity_boutique,total_amount,status,created_at').eq('store_id', storeId).order('created_at', { ascending: false }).limit(3000),
        supabase.from('customer_reservation_payments').select('reservation_id,amount,created_at').eq('store_id', storeId).order('created_at', { ascending: false }).limit(10000),
      ])
      if (!active) return
      if (reservationResult.error || paymentResult.error) {
        setReservations([])
        setReservationPayments([])
        console.error('Chargement des réservations dans les rapports impossible', reservationResult.error || paymentResult.error)
      } else {
        setReservations((reservationResult.data || []) as Reservation[])
        setReservationPayments((paymentResult.data || []) as ReservationPayment[])
      }
      setReservationLoading(false)
    }
    void loadReservations()
    return () => { active = false }
  }, [storeId])

  const report = useMemo(() => {
    if (!validRange) return { daySales: [], dayReturns: [], dayExpenses: [], grossSales: 0, returned: 0, netSales: 0, costs: 0, netAfterExpenses: 0 }
    const inRange = (key: string) => key >= dateFrom && key <= dateTo
    const daySales = sales.filter(sale => inRange(localDateKey(new Date(sale.completed_at || sale.created_at))))
    const dayReturns = returns.filter(item => inRange(localDateKey(new Date(item.created_at))))
    const dayExpenses = expenses.filter(item => inRange(item.expense_date))
    const grossSales = daySales.reduce((sum, sale) => sum + Number(sale.total || 0), 0)
    const returned = dayReturns.reduce((sum, item) => sum + Number(item.total || 0), 0)
    const costs = dayExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0)
    const netSales = grossSales - returned
    return { daySales, dayReturns, dayExpenses, grossSales, returned, netSales, costs, netAfterExpenses: netSales - costs }
  }, [sales, expenses, returns, dateFrom, dateTo, validRange])

  const dailyTrend = useMemo(() => {
    if (!validRange) return []
    const start = new Date(`${dateFrom}T00:00:00`)
    const end = new Date(`${dateTo}T00:00:00`)
    const span = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1)
    const step = span > 31 ? Math.ceil(span / 31) : 1
    const buckets: Array<{ label: string; sales: number; returns: number; expenses: number }> = []
    for (let offset = 0; offset < span; offset += step) {
      const bucketStart = new Date(start)
      bucketStart.setDate(start.getDate() + offset)
      const bucketEnd = new Date(start)
      bucketEnd.setDate(start.getDate() + Math.min(span - 1, offset + step - 1))
      const from = localDateKey(bucketStart)
      const to = localDateKey(bucketEnd)
      const salesTotal = report.daySales.filter(s => {
        const key = localDateKey(new Date(s.completed_at || s.created_at))
        return key >= from && key <= to
      }).reduce((sum, s) => sum + Number(s.total || 0), 0)
      const returnsTotal = report.dayReturns.filter(r => {
        const key = localDateKey(new Date(r.created_at))
        return key >= from && key <= to
      }).reduce((sum, r) => sum + Number(r.total || 0), 0)
      const expensesTotal = report.dayExpenses.filter(e => e.expense_date >= from && e.expense_date <= to)
        .reduce((sum, e) => sum + Number(e.amount || 0), 0)
      buckets.push({ label: span > 31 ? `${from.slice(5)} – ${to.slice(5)}` : bucketStart.toLocaleDateString('fr-DZ', { day: '2-digit', month: '2-digit' }), sales: salesTotal, returns: returnsTotal, expenses: expensesTotal })
    }
    return buckets
  }, [dateFrom, dateTo, report, validRange])
  const trendMax = Math.max(1, ...dailyTrend.map(item => item.sales))
  const inReportRange = (value: string) => {
    const key = localDateKey(new Date(value))
    return key >= dateFrom && key <= dateTo
  }
  const reportReservations = reservations.filter(row => inReportRange(row.created_at))
  const paidByReservation = reservationPayments.reduce<Record<string, number>>((map, payment) => {
    map[payment.reservation_id] = (map[payment.reservation_id] || 0) + Number(payment.amount || 0)
    return map
  }, {})
  const reservationAdvances = reservationPayments.filter(payment => inReportRange(payment.created_at))
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
  const activeReservations = reportReservations.filter(row => !['cancelled', 'delivered'].includes(row.status))
  const reservationOutstanding = activeReservations.reduce((sum, row) => sum + Math.max(0, Number(row.total_amount) - (paidByReservation[row.id] || 0)), 0)
  const reserveUnits = activeReservations.reduce((sum, row) => sum + Number(row.quantity_reserve || 0), 0)
  const boutiqueUnits = activeReservations.reduce((sum, row) => sum + Number(row.quantity_boutique || 0), 0)

  function setPreset(days: number) {
    const end = new Date()
    const start = new Date(end)
    start.setDate(end.getDate() - days + 1)
    setDateFrom(localDateKey(start))
    setDateTo(localDateKey(end))
  }

  function exportCsv() {
    const rows: unknown[][] = [
      ['Boutique', storeName],
      ['Période', dateFrom, dateTo],
      [],
      ['Type', 'Date', 'Référence', 'Montant', 'Devise', 'Détail'],
      ...report.daySales.map(sale => ['Vente', localDateKey(new Date(sale.completed_at || sale.created_at)), sale.sale_number, sale.total, currency, 'Facture complétée']),
      ...report.dayReturns.map((item, index) => ['Retour', localDateKey(new Date(item.created_at)), index + 1, item.total, currency, 'Retour enregistré']),
      ...report.dayExpenses.map((item, index) => ['Dépense', item.expense_date, index + 1, item.amount, currency, 'Dépense enregistrée']),
      ...reportReservations.map(row => ['Réservation', localDateKey(new Date(row.created_at)), row.reservation_number, row.total_amount, currency, row.item_description + '; Qté ' + row.quantity + '; Réserve ' + row.quantity_reserve + '; Boutique ' + row.quantity_boutique + '; Statut ' + reservationStatusLabel(row.status) + '; Avances ' + (paidByReservation[row.id] || 0)]),
      ...lowStock.map(item => ['Alerte stock', today, item.sku, Math.max(0, item.minimum - item.current), 'unité(s)', `Stock actuel: ${item.current}; minimum: ${item.minimum}`]),
      [],
      ['TOTAL VENTES', '', '', report.grossSales, currency, ''],
      ['TOTAL RETOURS', '', '', report.returned, currency, ''],
      ['VENTES NETTES APRÈS RETOURS', '', '', report.netSales, currency, ''],
      ['TOTAL DÉPENSES', '', '', report.costs, currency, ''],
      ['SOLDE INDICATIF APRÈS DÉPENSES', '', '', report.netAfterExpenses, currency, 'Ne représente pas un comptage physique de caisse'],
    ]
    const csv = '\uFEFF' + rows.map(row => row.map(csvCell).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `stylepro-rapport-${dateFrom}-${dateTo}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  function printReport() {
    if (!validRange) return
    const rows = [
      ...report.daySales.map(sale => `<tr><td>Vente</td><td>${escapePrintHtml(localDateKey(new Date(sale.completed_at || sale.created_at)))}</td><td>#${escapePrintHtml(sale.sale_number)}</td><td>${escapePrintHtml(formatMoney(Number(sale.total), currency))}</td></tr>`),
      ...report.dayReturns.map((item, index) => `<tr><td>Retour</td><td>${escapePrintHtml(localDateKey(new Date(item.created_at)))}</td><td>${index + 1}</td><td>-${escapePrintHtml(formatMoney(Number(item.total), currency))}</td></tr>`),
      ...report.dayExpenses.map((item, index) => `<tr><td>Dépense</td><td>${escapePrintHtml(item.expense_date)}</td><td>${index + 1}</td><td>-${escapePrintHtml(formatMoney(Number(item.amount), currency))}</td></tr>`),
      ...reportReservations.map(row => `<tr><td>Réservation</td><td>${escapePrintHtml(localDateKey(new Date(row.created_at)))}</td><td>#${escapePrintHtml(row.reservation_number)} · ${escapePrintHtml(row.item_description)} · Réserve ${row.quantity_reserve} / Boutique ${row.quantity_boutique} · ${escapePrintHtml(reservationStatusLabel(row.status))}</td><td>${escapePrintHtml(formatMoney(Number(row.total_amount), currency))}</td></tr>`),
    ].join('')
    const stockRows = lowStock.map(item => `<tr><td>${escapePrintHtml(item.sku)}</td><td>${item.current}</td><td>${item.minimum}</td><td>${Math.max(0, item.minimum - item.current)}</td></tr>`).join('')
    const content = `<table><thead><tr><th>Indicateur</th><th>Montant</th></tr></thead><tbody>
      <tr><td>Ventes brutes</td><td>${escapePrintHtml(formatMoney(report.grossSales, currency))}</td></tr>
      <tr><td>Retours</td><td>-${escapePrintHtml(formatMoney(report.returned, currency))}</td></tr>
      <tr><td>Ventes nettes après retours</td><td><strong>${escapePrintHtml(formatMoney(report.netSales, currency))}</strong></td></tr>
      <tr><td>Dépenses</td><td>-${escapePrintHtml(formatMoney(report.costs, currency))}</td></tr>
      <tr><td>Solde indicatif après dépenses</td><td><strong>${escapePrintHtml(formatMoney(report.netAfterExpenses, currency))}</strong></td></tr>
    </tbody></table>
    <p><strong>Activité :</strong> ${report.daySales.length} vente(s) · ${report.dayReturns.length} retour(s) · ${report.dayExpenses.length} dépense(s)</p>
    <h2>Journal des opérations</h2>
    <table><thead><tr><th>Opération</th><th>Date</th><th>Référence</th><th>Montant</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Aucune opération pour cette période.</td></tr>'}</tbody></table>
    <h2>Réservations & arrhes</h2><p>${reportReservations.length} bon(s) · Avances encaissées sur la période : ${escapePrintHtml(formatMoney(reservationAdvances, currency))} · Solde actif : ${escapePrintHtml(formatMoney(reservationOutstanding, currency))} · Quantités réservées actives : Réserve ${reserveUnits}, Boutique ${boutiqueUnits}</p><h2>Alertes de stock</h2>
    <table><thead><tr><th>Référence</th><th>Stock actuel</th><th>Seuil minimum</th><th>Manque</th></tr></thead><tbody>${stockRows || '<tr><td colspan="4">Aucune alerte de stock chargée.</td></tr>'}</tbody></table>
    <p>Rapport calculé à partir des enregistrements chargés dans StylePro Manager. Le solde indicatif n'est ni un bénéfice net comptable certifié ni un comptage physique de caisse.</p>`
    const opened = openPrintPreview({ title: 'Rapport de gestion', storeName, subtitle: `Période : ${dateFrom} → ${dateTo} · Devise : ${currency}`, content, format: 'a4' })
    if (!opened) window.alert(uiText('Autorisez les fenêtres pop-up pour afficher l’aperçu du rapport.'))
  }

  return <section className="panel operations-reports">
    <div className="panel-title">
      <WalletCards size={21} />
      <div><h2>Rapports & réapprovisionnement</h2><p>Analysez une journée ou une période personnalisée, puis exportez les résultats.</p></div>
    </div>
    <div className="operations-report-toolbar operations-report-range">
      <label className="field"><CalendarDays size={15}/> Du<input type="date" value={dateFrom} max={dateTo} onChange={event => setDateFrom(event.target.value)} /></label>
      <label className="field"><CalendarDays size={15}/> Au<input type="date" value={dateTo} min={dateFrom} onChange={event => setDateTo(event.target.value)} /></label>
      <div className="operations-report-presets">
        <button type="button" className="secondary-button" onClick={() => setPreset(1)}>Aujourd'hui</button>
        <button type="button" className="secondary-button" onClick={() => setPreset(7)}>7 jours</button>
        <button type="button" className="secondary-button" onClick={() => setPreset(30)}>30 jours</button>
      </div>
      <div className="operations-report-actions">
        <button type="button" className="secondary-button" onClick={printReport} disabled={!validRange}><Printer size={16}/> PDF / Imprimer</button>
        <button type="button" className="primary-button" onClick={exportCsv} disabled={!validRange}><Download size={16}/> Exporter CSV</button>
      </div>
    </div>
    {!validRange && <div className="alert error">La date de début doit être antérieure ou égale à la date de fin.</div>}
    <div className="operations-report-kpis">
      <div><span>Ventes brutes</span><strong>{formatMoney(report.grossSales, currency)}</strong><small>{report.daySales.length} facture(s)</small></div>
      <div><span>Retours</span><strong>{formatMoney(report.returned, currency)}</strong><small>{report.dayReturns.length} opération(s)</small></div>
      <div><span>Ventes nettes</span><strong>{formatMoney(report.netSales, currency)}</strong><small>Après déduction des retours</small></div>
      <div><span>Dépenses</span><strong>{formatMoney(report.costs, currency)}</strong><small>{report.dayExpenses.length} dépense(s)</small></div>
      <div className="operations-report-total"><span>Solde indicatif</span><strong>{formatMoney(report.netAfterExpenses, currency)}</strong><small>Hors comptage physique de caisse</small></div>
    </div>
    <section className="operations-reservations-report">
      <div className="operations-reorder-heading"><div><h3>Réservations & bons d’arrhes</h3><p>Suivi des avances et des quantités retirées des emplacements source.</p></div><span>{reservationLoading ? 'Actualisation…' : reportReservations.length + ' bon(s)'}</span></div>
      <div className="operations-report-kpis">
        <div><span>Bons sur la période</span><strong>{reportReservations.length}</strong><small>Créés entre les deux dates</small></div>
        <div><span>Avances encaissées</span><strong>{formatMoney(reservationAdvances, currency)}</strong><small>Paiements reçus pendant la période</small></div>
        <div><span>Solde à percevoir</span><strong>{formatMoney(reservationOutstanding, currency)}</strong><small>Bons actifs de la période</small></div>
        <div><span>Qté depuis Réserve</span><strong>{reserveUnits}</strong><small>Unités encore réservées</small></div>
        <div><span>Qté depuis Boutique</span><strong>{boutiqueUnits}</strong><small>Unités encore réservées</small></div>
      </div>
      <div className="operations-reservations-table-wrap"><table><thead><tr><th>Bon</th><th>Article</th><th>Qté totale</th><th>Réserve</th><th>Boutique</th><th>Montant</th><th>Avances</th><th>Statut</th></tr></thead><tbody>
        {reportReservations.map(row => <tr key={row.id}><td>#{row.reservation_number}<small>{localDateKey(new Date(row.created_at))}</small></td><td>{row.item_description}</td><td>{row.quantity}</td><td>{row.quantity_reserve}</td><td>{row.quantity_boutique}</td><td>{formatMoney(Number(row.total_amount), currency)}</td><td>{formatMoney(paidByReservation[row.id] || 0, currency)}</td><td>{reservationStatusLabel(row.status)}</td></tr>)}
        {!reportReservations.length && <tr><td colSpan={8}>{reservationLoading ? 'Chargement…' : 'Aucune réservation sur cette période.'}</td></tr>}
      </tbody></table></div>
    </section>
    <div className="operations-trend">
      <div className="operations-reorder-heading"><FileText size={18}/><strong>Évolution de l'activité</strong><span>{dailyTrend.length} période(s)</span></div>
      {dailyTrend.length === 0 || !report.daySales.length && !report.dayReturns.length && !report.dayExpenses.length
        ? <p className="muted">Aucune opération sur la période sélectionnée.</p>
        : <div className="operations-trend-chart">{dailyTrend.map((item, index) => <div className="operations-trend-column" key={index} title={`${item.label} · Ventes: ${formatMoney(item.sales, currency)} · Retours: ${formatMoney(item.returns, currency)} · Dépenses: ${formatMoney(item.expenses, currency)}`}>
          <strong>{item.sales ? item.sales.toLocaleString('fr-DZ', { notation: 'compact', maximumFractionDigits: 1 }) : '—'}</strong>
          <div className="operations-trend-track"><span style={{ height: `${item.sales ? Math.max(4, item.sales / trendMax * 100) : 2}%` }}/></div>
          <small>{item.label}</small>
        </div>)}</div>}
      <p className="operations-trend-legend"><span/> Ventes brutes · Les retours et dépenses sont visibles au survol de chaque période.</p>
    </div>
    <div className="operations-reorder">
      <div className="operations-reorder-heading"><PackageCheck size={18}/><strong>Proposition de réapprovisionnement</strong><span>{lowStock.length} référence(s) à contrôler</span></div>
      {!lowStock.length ? <p className="muted">Aucun article sous son seuil minimum.</p> :
        <div className="table-wrap"><table><thead><tr><th>SKU</th><th>Stock actuel</th><th>Seuil minimum</th><th>Qté pour atteindre le seuil</th></tr></thead>
          <tbody>{lowStock.map(item => <tr key={item.id}><td><strong>{item.sku}</strong></td><td>{item.current}</td><td>{item.minimum}</td><td><strong>{Math.max(0, item.minimum - item.current)}</strong></td></tr>)}</tbody>
        </table></div>}
    </div>
    <p className="operations-report-disclaimer"><FileText size={15}/> Rapport indicatif calculé à partir des enregistrements accessibles. Le solde n'est ni un bénéfice net comptable ni un comptage physique de caisse. Les ventes affichées dépendent des données chargées par le tableau de bord (maximum 500 factures récentes).</p>
  </section>
}
