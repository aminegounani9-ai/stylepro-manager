import { ARABIC_STRINGS } from './arabic'

const EDGES = /^([^\p{L}\p{N}]*)([\s\S]*?)([^\p{L}\p{N}).!?…%]*)$/u
const NUMBER_FIRST = /^([+−-]?\d[\d\s.,/]*\s)(\D[\s\S]*)$/u
/** One kind of space and apostrophe. Digit groups keep a non-breaking space: with a plain one, "30 900" would read "900 30" from right to left. */
const normalise = (text: string) => text
  .replace(/\s+/g, (space, at: number) => /[\u202f\u00a0]/.test(space) && /\d/.test(text[at - 1] ?? '') && /\d/.test(text[at + space.length] ?? '') ? '\u202f' : ' ')
  .trim().replace(/’/g, "'")
const coreOf = (text: string) => normalise(EDGES.exec(text)?.[2] ?? text)

type Pattern = { test: RegExp; result: string; words: number }

function buildDictionary(sources: Record<string, string>[]) {
  const exact = new Map<string, string>()
  const patterns: Pattern[] = []
  for (const source of sources) {
    for (const [french, arabic] of Object.entries(source)) {
      if (!french.includes('{}')) {
        const key = coreOf(french)
        if (key && !exact.has(key)) exact.set(key, french.trim() === EDGES.exec(french.trim())?.[2] ? arabic : EDGES.exec(arabic)?.[2] ?? arabic)
        continue
      }
      const body = normalise(french).split('{}').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]+?)')
      patterns.push({ test: new RegExp(`^${body}$`, 'u'), result: arabic, words: french.replaceAll('{}', '').length })
    }
  }
  // The most specific wording first, so that a general pattern never hides a precise one.
  patterns.sort((a, b) => b.words - a.words)
  return { exact, patterns }
}

export function createArabicTranslator(...sources: Record<string, string>[]) {
  const { exact, patterns } = buildDictionary([...sources, ARABIC_STRINGS])
  const cache = new Map<string, string | null>()

  /** Arabic text of a phrase, or null when nothing in it is known (names, references, amounts…). */
  const phrase = (text: string, depth: number): string | null => {
    const known = exact.get(text) ?? exact.get(text.replace(/[.!?…]+$/, ''))
    if (known) return known
    if (depth > 3) return null
    for (const { test, result } of patterns) {
      const match = test.exec(text)
      if (!match) continue
      let index = 1
      return result.replace(/\{\}/g, () => { const value = match[index++] ?? ''; return edged(value, depth + 1) ?? value })
    }
    const numbered = NUMBER_FIRST.exec(text)
    if (numbered) { const rest = edged(numbered[2], depth + 1); if (rest) return numbered[1] + rest }
    // Then piece by piece: sentences first, then "a · b", "a — b", "a | b" and "label : value".
    for (const separator of [/([.!?…]) (?=\p{Lu})/gu, / · /g, / — /g, / \| /g, / : |: /g]) {
      const sentences = separator.source.startsWith('(')
      const parts = sentences ? text.replace(separator, '$1\n').split('\n') : text.split(separator)
      if (parts.length < 2) continue
      const joints = sentences ? parts.map(() => ' ') : text.match(separator) ?? []
      const translated = parts.map(part => edged(part, depth + 1))
      if (translated.some(Boolean)) return parts.map((part, index) => (translated[index] ?? part) + (index < parts.length - 1 ? joints[index] ?? '' : '')).join('')
    }
    return null
  }

  const edged = (value: string, depth: number): string | null => {
    const match = EDGES.exec(value)
    if (!match?.[2] || !/\p{Script=Latin}{2}|\d\sj$/u.test(match[2])) return null
    const translated = phrase(normalise(match[2]), depth)
    return translated === null ? null : match[1] + translated + match[3]
  }

  return (value: string): string => {
    // The French plural is often a text node of its own ("article" + "s"): Arabic has no use for it.
    if (value === 's') return ''
    const cached = cache.get(value)
    if (cached !== undefined) return cached ?? value
    if (cache.size > 5000) cache.clear()
    const translated = edged(value, 0)
    cache.set(value, translated)
    return translated ?? value
  }
}

let translator: ((value: string) => string) | null = null
export const setArabicTranslator = (next: (value: string) => string) => { translator = next }
const isArabic = () => localStorage.getItem('stylepro-language') === 'ar'

/** For text that never reaches the page: browser confirmations, prompts and alerts. */
export const uiText = (text: string) => translator && isArabic() ? text.split('\n').map(translator).join('\n') : text

/** Translates a finished document (print preview) and turns it right to left. */
export function translateDocument(target: Document) {
  if (!translator || !isArabic()) return
  target.documentElement.lang = 'ar'
  target.documentElement.dir = 'rtl'
  target.title = translator(target.title)
  const walker = target.createTreeWalker(target.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    const next = translator(node.nodeValue ?? '')
    if (next !== node.nodeValue) node.nodeValue = next
  }
}
