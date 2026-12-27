import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowRight, MessageCircle, Pause, Play } from 'lucide-react'
import { lowestPrice } from './shop'
import type { Money, Product, Translate } from './shop'
import type { HeroLayout } from './themes'

export type HeroSlide = { src: string; product?: Product }
type Props = { layout: HeroLayout; title: string; text: string; slides: HeroSlide[]; whatsappHref: string; search: ReactNode; t: Translate; money: Money; onOpen: (product: Product) => void }

export default function Hero({ layout, title, text, slides, whatsappHref, search, t, money, onOpen }: Props) {
  const [current, setCurrent] = useState(0)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [held, setHeld] = useState(false)
  const rotates = slides.length > 1 && layout !== 'poster' && layout !== 'compact'
  useEffect(() => {
    if (!rotates || paused || held) return
    const timer = window.setInterval(() => { if (!document.hidden) setCurrent(index => index + 1) }, 5000)
    return () => window.clearInterval(timer)
  }, [rotates, paused, held])

  const at = (offset: number) => slides[(current + offset) % slides.length]
  const active = slides.length ? at(0) : undefined
  const sideCount = Math.min(2, slides.length - 1)
  const tag = active?.product && <button type="button" className="sf-hero-tag" onClick={() => active.product && onOpen(active.product)}>
    <span><b dir="auto">{active.product.name}</b><bdi>{money(lowestPrice(active.product))}</bdi></span><ArrowRight size={18} />
  </button>
  const pause = (rotates || (layout === 'poster' && slides.length > 1)) && <button type="button" className="sf-round sf-hero-pause" onClick={() => setPaused(value => !value)} aria-label={t(paused ? 'Reprendre le défilement' : 'Mettre en pause')}>{paused ? <Play size={16} /> : <Pause size={16} />}</button>

  return <section className={`sf-hero is-${layout}${slides.length ? '' : ' no-photo'}`} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
    <div className="sf-hero-copy">
      <h1>{title}</h1>
      <p>{text}</p>
      {layout === 'compact' ? search : <div className="sf-hero-actions">
        <a href="#catalogue" className="sf-button">{t('Voir les articles')}<ArrowRight size={18} /></a>
        {whatsappHref && <a className="sf-button is-quiet" href={whatsappHref} target="_blank" rel="noreferrer"><MessageCircle size={18} />{t('Écrire sur WhatsApp')}</a>}
      </div>}
    </div>
    {slides.length > 0 && (layout === 'poster'
      ? <div className={`sf-marquee${paused ? ' is-paused' : ''}`}><div>{(slides.length > 1 ? [0, 1] : [0]).map(copy => <ul key={copy} aria-hidden={copy > 0}>{slides.map(slide => <li key={slide.src}>
        <button type="button" tabIndex={copy > 0 ? -1 : 0} disabled={!slide.product} onClick={() => slide.product && onOpen(slide.product)} aria-label={slide.product?.name}><img src={slide.src} alt="" />{slide.product && <span><b dir="auto">{slide.product.name}</b><bdi>{money(lowestPrice(slide.product))}</bdi></span>}</button>
      </li>)}</ul>)}</div>{pause}</div>
      : layout !== 'compact' && <div className={`sf-hero-photos has-${sideCount}-sides`}>
        <div className="sf-hero-main">{slides.map(slide => <img key={slide.src} src={slide.src} alt="" className={slide === active ? 'is-active' : ''} />)}{layout !== 'cover' && tag}{pause}</div>
        {layout !== 'cover' && Array.from({ length: sideCount }, (_, index) => <div className="sf-hero-side" key={index}><img key={at(index + 1).src} src={at(index + 1).src} alt="" /></div>)}
        {layout === 'cover' && tag}
      </div>)}
  </section>
}
