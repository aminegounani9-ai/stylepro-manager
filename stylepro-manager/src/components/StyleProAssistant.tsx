import { useEffect, useRef, useState } from 'react'
import { Bot, Send, Sparkles, X, RotateCcw, LoaderCircle, Store } from 'lucide-react'
import { supabase } from '../lib/supabase'
import './stylepro-assistant.css'

type ChatMessage = { role: 'user' | 'assistant'; content: string }
type Props = {
  storeId: string
  storeName: string
  userId: string
  language: 'fr' | 'ar'
  currentView: string
}

const suggestions: Record<'fr' | 'ar', string[]> = {
  fr: ['Comment enregistrer une vente ?', 'Quel est mon stock faible ?', 'Explique-moi la clôture de caisse'],
  ar: ['كيفاش نسجل عملية بيع؟', 'وش من articles راهم في stock faible؟', 'كيفاش ندير clôture ta3 caisse؟'],
}

export default function StyleProAssistant({ storeId, storeName, userId, language, currentView }: Props) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const storageKey = `stylepro-ai-chat:${storeId}:${userId}`

  useEffect(() => {
    let saved: ChatMessage[] = []
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed = raw ? JSON.parse(raw) as ChatMessage[] : []
      saved = Array.isArray(parsed) ? parsed.filter(item =>
        item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string'
      ).slice(-16) : []
    } catch { /* start with an empty conversation */ }
    const timer = window.setTimeout(() => {
      setMessages(saved)
      setError('')
    }, 0)
    return () => window.clearTimeout(timer)
  }, [storageKey])

  useEffect(() => {
    if (!messages.length) return
    try { localStorage.setItem(storageKey, JSON.stringify(messages.slice(-16))) } catch { /* local chat history is optional */ }
  }, [messages, storageKey])

  useEffect(() => {
    if (!open) return
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy, open])

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 100)
  }, [open])

  async function sendMessage(text = draft) {
    const question = text.trim()
    if (!question || busy || !storeId) return
    const history = messages.slice(-8).map(item => ({ role: item.role, content: item.content.slice(0, 1400) }))
    const next = [...messages, { role: 'user' as const, content: question }]
    setMessages(next)
    setDraft('')
    setBusy(true)
    setError('')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('stylepro-assistant', {
        body: {
          store_id: storeId,
          message: question,
          history,
          language,
          current_view: currentView,
        },
      })
      if (invokeError) {
        let detail = invokeError.message || 'Connexion à l’assistant impossible.'
        try {
          const response = (invokeError as { context?: Response }).context
          if (response) {
            const body = await response.clone().json() as { error?: string }
            if (body.error) detail = body.error
          }
        } catch { /* keep the original error */ }
        throw new Error(detail)
      }
      if (!data?.reply || typeof data.reply !== 'string') throw new Error('Réponse vide. Réessayez.')
      setMessages(current => [...current, { role: 'assistant' as const, content: String(data.reply) }].slice(-16))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Une erreur est survenue.')
    } finally {
      setBusy(false)
      window.setTimeout(() => inputRef.current?.focus(), 50)
    }
  }

  function clearConversation() {
    setMessages([])
    setError('')
    try { localStorage.removeItem(storageKey) } catch { /* optional */ }
  }

  const initial = messages.length === 0

  return (
    <>
      {open && (
        <section className="stylepro-ai-panel" role="dialog" aria-label="Assistant IA StylePro" aria-modal="false">
          <header className="stylepro-ai-header">
            <div className="stylepro-ai-brand">
              <span className="stylepro-ai-avatar"><Bot size={21} /></span>
              <span><strong>StylePro AI</strong><small><span className="stylepro-ai-online-dot" /> Assistant de votre boutique</small></span>
            </div>
            <div className="stylepro-ai-header-actions">
              <button type="button" title="Nouvelle conversation" aria-label="Nouvelle conversation" onClick={clearConversation}><RotateCcw size={16} /></button>
              <button type="button" title="Fermer" aria-label="Fermer l’assistant" onClick={() => setOpen(false)}><X size={19} /></button>
            </div>
          </header>

          <div className="stylepro-ai-store-strip"><Store size={14} /><span>{storeName}</span><span className="stylepro-ai-private">Espace privé</span></div>

          <div className="stylepro-ai-messages" aria-live="polite">
            {initial && (
              <div className="stylepro-ai-welcome">
                <span className="stylepro-ai-welcome-icon"><Sparkles size={22} /></span>
                <strong>Salam ! Comment je peux t’aider ?</strong>
                <p>Je connais les modules StylePro et les données autorisées de cette boutique. Pose ta question dans ta langue.</p>
                <div className="stylepro-ai-suggestions">
                  {suggestions[language].map(item => <button type="button" key={item} onClick={() => void sendMessage(item)}>{item}</button>)}
                </div>
              </div>
            )}
            {messages.map((item, index) => (
              <div className={`stylepro-ai-message ${item.role}`} key={`${index}-${item.role}`} dir="auto">
                {item.role === 'assistant' && <span className="stylepro-ai-message-avatar"><Bot size={14} /></span>}
                <div className="stylepro-ai-bubble">{item.content}</div>
              </div>
            ))}
            {busy && <div className="stylepro-ai-message assistant"><span className="stylepro-ai-message-avatar"><Bot size={14} /></span><div className="stylepro-ai-bubble typing"><i /><i /><i /></div></div>}
            {error && <div className="stylepro-ai-error" role="alert">{error}</div>}
            <div ref={bottomRef} />
          </div>

          <form className="stylepro-ai-composer" onSubmit={event => { event.preventDefault(); void sendMessage() }}>
            <textarea
              ref={inputRef}
              value={draft}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage() } }}
              placeholder="Écris ta question…"
              rows={1}
              maxLength={1500}
              disabled={busy}
              aria-label="Votre question"
            />
            <button type="submit" disabled={busy || !draft.trim()} aria-label="Envoyer">
              {busy ? <LoaderCircle size={18} className="stylepro-ai-spin" /> : <Send size={18} />}
            </button>
          </form>
          <footer className="stylepro-ai-footer">Réponses basées sur les données de cette boutique · Vérifie les opérations avant validation.</footer>
        </section>
      )}

      <button
        type="button"
        className={`stylepro-ai-fab ${open ? 'is-open' : ''}`}
        onClick={() => setOpen(value => !value)}
        aria-label={open ? 'Fermer StylePro AI' : 'Ouvrir StylePro AI'}
        aria-expanded={open}
      >
        <span className="stylepro-ai-fab-ring" aria-hidden="true" />
        <span className="stylepro-ai-fab-core" aria-hidden="true">
          {open ? <X size={22} /> : (
            <svg viewBox="0 0 28 28" width="28" height="28" fill="currentColor">
              <path className="stylepro-ai-star" d="M12 4.5c.9 5.2 2.8 7.1 8 8-5.2.9-7.1 2.8-8 8-.9-5.2-2.8-7.1-8-8 5.2-.9 7.1-2.8 8-8Z" />
              <path className="stylepro-ai-star is-second" d="M21.5 2.5c.4 2.3 1.2 3.1 3.5 3.5-2.3.4-3.1 1.2-3.5 3.5-.4-2.3-1.2-3.1-3.5-3.5 2.3-.4 3.1-1.2 3.5-3.5Z" />
              <path className="stylepro-ai-star is-third" d="M21 18c.4 2.3 1.2 3.1 3.5 3.5-2.3.4-3.1 1.2-3.5 3.5-.4-2.3-1.2-3.1-3.5-3.5 2.3-.4 3.1-1.2 3.5-3.5Z" />
            </svg>
          )}
        </span>
        {!open && <span className="stylepro-ai-fab-tip" aria-hidden="true">Assistant IA</span>}
      </button>
    </>
  )
}
