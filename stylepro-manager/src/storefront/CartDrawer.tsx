import { useState } from 'react'
import type { FormEvent, InputHTMLAttributes, ReactNode } from 'react'
import { ArrowRight, Check, CheckCircle2, MapPin, Minus, Phone, Plus, ShoppingBag, Trash2, Truck, User, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from './Modal'
import { lowestPrice, readStored, store as remember } from './shop'
import type { CartLine, Money, Product, ShippingRate, Translate, Word } from './shop'
import { wilayaName } from './translations'
import type { ShopText } from './translations'
import type { ShopLanguage } from './themes'

type Customer = { name: string; phone: string; address: string }
type Field = keyof Customer | 'wilaya'
type Props = {
  storeId: string
  currency: string
  language: ShopLanguage
  lines: CartLine[]
  suggestions: Product[]
  rates: ShippingRate[]
  promotionsReady: boolean
  wilaya: string
  t: Translate
  word: Word
  money: Money
  onWilaya: (code: string) => void
  onQuantity: (variantId: string, quantity: number) => void
  onOpen: (product: Product) => void
  onOrdered: (number: string, value: number) => void
  onClose: () => void
}

const CUSTOMER_KEY = 'stylepro-shop-customer'
const EMPTY: Customer = { name: '', phone: '', address: '' }
const validPhone = (phone: string) => /^(0|213|00213)[2-7]\d{7,8}$/.test(phone.replace(/\D/g, ''))

export default function CartDrawer({ storeId, currency, language, lines, suggestions, rates, promotionsReady, wilaya, t, word, money, onWilaya, onQuantity, onOpen, onOrdered, onClose }: Props) {
  const [step, setStep] = useState<'cart' | 'delivery'>('cart')
  const [saved] = useState(() => readStored<Customer | null>(CUSTOMER_KEY, null))
  const [customer, setCustomer] = useState<Customer>(saved ?? EMPTY)
  const [keep, setKeep] = useState(Boolean(saved))
  const [errors, setErrors] = useState<Partial<Record<Field, ShopText>>>({})
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState('')
  const [orderNumber, setOrderNumber] = useState('')
  const rate = rates.find(item => item.wilaya_code === wilaya)
  const shipping = Number(rate?.delivery_price ?? 0)
  const [code, setCode] = useState('')
  const [checking, setChecking] = useState(false)
  const [codeError, setCodeError] = useState<ShopText | ''>('')
  // A code is worth what the database says for one exact cart: changing the cart asks for a new answer.
  const [quote, setQuote] = useState<{ code: string; cart: string; total: number } | null>(null)
  const cartKey = lines.map(line => `${line.variant.id}:${line.quantity}`).join()
  const items = lines.map(line => ({ variant_id: line.variant.id, quantity: line.quantity }))
  const subtotal = lines.reduce((sum, line) => sum + Number(line.variant.sale_price) * line.quantity, 0)
  const applied = quote?.cart === cartKey ? quote : null
  const total = applied?.total ?? subtotal
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)

  async function applyCode(event: FormEvent) {
    event.preventDefault()
    if (!code.trim() || checking) return
    setChecking(true); setCodeError(''); setQuote(null)
    const { data, error } = await supabase.rpc('quote_web_order', { p_store_id: storeId, p_items: items, p_promo_code: code })
    if (error) setCodeError('Impossible de vérifier ce code. Réessayez.')
    else if (data.code_error) setCodeError(/trop petit/.test(data.code_error) ? 'Votre panier est trop petit pour ce code.' : 'Ce code promo n’est pas valable.')
    else { setQuote({ code: data.code, cart: cartKey, total: Number(data.final_subtotal) }); setCode('') }
    setChecking(false)
  }

  function edit(field: keyof Customer, value: string) {
    setCustomer(current => ({ ...current, [field]: value }))
    setErrors(current => ({ ...current, [field]: undefined }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const found: Partial<Record<Field, ShopText>> = {}
    if (!customer.name.trim()) found.name = 'Écrivez votre nom.'
    if (!validPhone(customer.phone)) found.phone = 'Écrivez un numéro à 10 chiffres, par exemple 0550 12 34 56.'
    if (!rate) found.wilaya = 'Choisissez votre wilaya.'
    if (!customer.address.trim()) found.address = 'Écrivez votre adresse.'
    setErrors(found)
    const first = (['name', 'phone', 'wilaya', 'address'] as const).find(field => found[field])
    if (first || !rate) { event.currentTarget.querySelector<HTMLElement>(`#sf-${first}`)?.focus(); return }
    setSending(true)
    setFailure('')
    try {
      const order = {
        p_store_id: storeId,
        p_customer_name: customer.name.trim(),
        p_customer_phone: customer.phone.trim(),
        p_customer_note: `Livraison: ${rate.wilaya_code} - ${rate.wilaya_name} | Tarif: ${shipping} ${currency}`,
        p_delivery_address: customer.address.trim(),
        p_items: items,
      }
      const { data, error } = promotionsReady
        ? await supabase.rpc('submit_web_order_with_promotions', { ...order, p_promo_code: applied?.code ?? null })
        : await supabase.rpc('submit_web_order', order)
      if (error) throw error
      remember(CUSTOMER_KEY, keep ? customer : null)
      setOrderNumber(String(data.order_number))
      onOrdered(String(data.order_number), Number(data.final_subtotal ?? total))
    } catch (reason: unknown) {
      // The database explains refusals (stock, closed shop) in French only.
      const message = language === 'fr' ? (reason as { message?: string } | null)?.message : ''
      setFailure(message && !/fetch/i.test(message) ? message : t('Impossible d’envoyer la commande. Vérifiez votre connexion puis réessayez.'))
    } finally { setSending(false) }
  }

  const field = (name: keyof Customer, label: ShopText, placeholder: string, icon: ReactNode, props: InputHTMLAttributes<HTMLInputElement>) => <div className={`sf-field${errors[name] ? ' has-error' : ''}`}>
    <label htmlFor={`sf-${name}`}>{t(label)}</label>
    <div>{icon}<input id={`sf-${name}`} value={customer[name]} onChange={event => edit(name, event.target.value)} placeholder={placeholder} aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `sf-${name}-error` : undefined} {...props} /></div>
    {errors[name] && <p id={`sf-${name}-error`}>{t(errors[name])}</p>}
  </div>

  return <Modal className="sf-drawer" label={t('Votre panier')} onClose={onClose}>
    <div className="sf-drawer-panel">
      <header>
        <h2>{t(step === 'cart' || orderNumber ? 'Votre panier' : 'Votre livraison')}{count > 0 && step === 'cart' && <small>{count} {t(count > 1 ? 'articles' : 'article')}</small>}</h2>
        <button type="button" className="sf-round" onClick={onClose} aria-label={t('Fermer')}><X size={21} /></button>
      </header>

      {orderNumber ? <div className="sf-sent" role="status">
        <CheckCircle2 size={64} strokeWidth={1.5} /><h3>{t('Commande envoyée')}</h3>
        <p>{t('Numéro de commande')} : <b>{orderNumber}</b></p><p>{t('La boutique confirmera la disponibilité et la livraison avec vous.')}</p>
        <button type="button" className="sf-button" onClick={onClose}>{t('Continuer mes achats')}</button>
      </div>

      : !lines.length ? <div className="sf-sent"><ShoppingBag size={56} strokeWidth={1.3} /><p>{t('Votre panier est vide.')}</p><button type="button" className="sf-button" onClick={onClose}>{t('Voir les articles')}</button></div>

      : step === 'cart' ? <>
        <div className="sf-drawer-scroll">
          <ul className="sf-lines">{lines.map(({ product, variant, quantity }) => <li key={variant.id}>
            <button type="button" className="sf-thumb" onClick={() => onOpen(product)} aria-label={`${t('Voir l’article')} : ${product.name}`}>{product.images[0] ? <img src={product.images[0]} alt="" /> : <ShoppingBag size={22} />}</button>
            <div><b dir="auto">{product.name}</b><span>{[variant.size, variant.color].filter((value): value is string => Boolean(value)).map(word).join(language === 'ar' ? '، ' : ', ')}</span><strong><bdi>{money(Number(variant.sale_price) * quantity)}</bdi>{variant.full_price && <s><bdi>{money(variant.full_price * quantity)}</bdi></s>}</strong></div>
            <div className="sf-quantity">
              <button type="button" onClick={() => onQuantity(variant.id, quantity - 1)} aria-label={t(quantity > 1 ? 'Diminuer la quantité' : 'Retirer')}>{quantity > 1 ? <Minus size={16} /> : <Trash2 size={16} />}</button>
              <b>{quantity}</b>
              <button type="button" disabled={quantity >= variant.available} onClick={() => onQuantity(variant.id, quantity + 1)} aria-label={t('Augmenter la quantité')}><Plus size={16} /></button>
            </div>
          </li>)}</ul>
          {suggestions.length > 0 && <div className="sf-similar"><h3>{t('Complétez votre tenue')}</h3><div>{suggestions.map(product => <button type="button" key={product.id} onClick={() => onOpen(product)}>
            <span className="sf-thumb">{product.images[0] ? <img src={product.images[0]} alt="" loading="lazy" /> : <ShoppingBag size={22} />}</span><b dir="auto">{product.name}</b><bdi>{money(lowestPrice(product))}</bdi>
          </button>)}</div></div>}
        </div>
        <footer>
          {promotionsReady && (applied
            ? <p className="sf-code is-on"><Check size={17} /><span>{t('Code appliqué')} : <bdi>{applied.code}</bdi></span><button type="button" className="sf-link" onClick={() => setQuote(null)}>{t('Retirer')}</button></p>
            : <form className="sf-code" onSubmit={event => void applyCode(event)}>
              <input value={code} onChange={event => { setCode(event.target.value); setCodeError('') }} placeholder={t('Code promo')} aria-label={t('Code promo')} aria-invalid={Boolean(codeError)} autoCapitalize="characters" autoComplete="off" maxLength={30} />
              <button className="sf-button is-soft" disabled={!code.trim() || checking}>{t('Appliquer')}</button>
              {codeError && <p role="alert">{t(codeError)}</p>}
            </form>)}
          <dl>
            {applied && <div><dt>{t('Réduction')}</dt><dd><bdi>−{money(Math.round((subtotal - total) * 100) / 100)}</bdi></dd></div>}
            <div className="is-total"><dt>{t('Sous-total')}</dt><dd><bdi>{money(total)}</bdi></dd></div>
          </dl>
          {rates.length === 0 && <p className="sf-failure">{t('La livraison en ligne n’est pas encore configurée. Contactez la boutique pour commander.')}</p>}
          <button type="button" className="sf-button" disabled={rates.length === 0} onClick={() => setStep('delivery')}>{t('Continuer vers la livraison')}<ArrowRight size={18} /></button>
        </footer>
      </>

      : <form onSubmit={event => void submit(event)} noValidate>
        <div className="sf-drawer-scroll">
          {field('name', 'Votre nom', t('Nom et prénom'), <User size={18} />, { autoComplete: 'name', autoFocus: true })}
          {field('phone', 'Téléphone', '0550 12 34 56', <Phone size={18} />, { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
          <div className={`sf-field${errors.wilaya ? ' has-error' : ''}`}><label htmlFor="sf-wilaya">{t('Wilaya de livraison')}</label>
            <div><Truck size={18} /><select id="sf-wilaya" value={rate ? wilaya : ''} aria-invalid={Boolean(errors.wilaya)} onChange={event => { onWilaya(event.target.value); setErrors(current => ({ ...current, wilaya: undefined })) }}>
              <option value="">{t('Choisir une wilaya')}</option>{rates.map(item => <option key={item.wilaya_code} value={item.wilaya_code}>{item.wilaya_code} {wilayaName(language, item.wilaya_code, item.wilaya_name)}</option>)}
            </select></div>{errors.wilaya && <p>{t(errors.wilaya)}</p>}</div>
          {field('address', 'Adresse de livraison', t('Commune, rue, numéro'), <MapPin size={18} />, { autoComplete: 'street-address', maxLength: 500 })}
          <label className="sf-check"><input type="checkbox" checked={keep} onChange={event => setKeep(event.target.checked)} />{t('Retenir mes informations sur cet appareil')}</label>
        </div>
        <footer>
          <dl>
            <div><dt>{t('Sous-total')}</dt><dd><bdi>{money(total)}</bdi></dd></div>
            {rate && <div><dt>{t('Livraison vers')} {wilayaName(language, rate.wilaya_code, rate.wilaya_name)}</dt><dd><bdi>{shipping ? money(shipping) : t('Offerte')}</bdi></dd></div>}
            {rate && <div className="is-total"><dt>{t('Total avec livraison')}</dt><dd><bdi>{money(total + shipping)}</bdi></dd></div>}
          </dl>
          {failure && <p className="sf-failure" role="alert">{failure}</p>}
          <button type="submit" className="sf-button" disabled={sending}>{t(sending ? 'Envoi de la commande…' : 'Envoyer ma commande')}</button>
          <button type="button" className="sf-link" onClick={() => setStep('cart')}>{t('Retour au panier')}</button>
        </footer>
      </form>}
    </div>
  </Modal>
}
