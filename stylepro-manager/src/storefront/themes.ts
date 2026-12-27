export type ShopLanguage = 'fr' | 'ar'
export type StorefrontThemeId = 'signature' | 'nuit' | 'street' | 'douceur' | 'epure' | 'medina'
export type HeroLayout = 'mosaic' | 'cover' | 'poster' | 'bubbles' | 'compact' | 'arch'

type HeroCopy = { title: string; text: string }

export type StorefrontTheme = {
  id: StorefrontThemeId
  name: string
  description: string
  hero: HeroLayout
  /** Google Fonts "family" parameters, loaded only when the theme is displayed. */
  fonts: string[]
  /** Arabic name, shown in the theme preview. */
  nameAr: string
  /** A null title displays the name of the store. */
  copy: Record<ShopLanguage, HeroCopy | { title: null; text: string }>
}

// Colours, type and shapes live in themes.css under [data-shop-theme].
export const STOREFRONT_THEMES: StorefrontTheme[] = [
  {
    id: 'signature',
    name: 'Signature',
    nameAr: 'سيغنتشر',
    description: 'Bleu pétrole et corail, photos en mosaïque. Convient à toutes les boutiques.',
    hero: 'mosaic',
    fonts: ['Readex+Pro:wght@300;400;500;600'],
    copy: {
      fr: { title: 'Trouvez la pièce qui vous va.', text: 'Choisissez votre taille et votre couleur, puis commandez en ligne. La boutique confirme votre commande avec vous.' },
      ar: { title: 'اختر القطعة التي تناسبك.', text: 'اختر المقاس واللون، ثم اطلب عبر الإنترنت. يؤكد المتجر طلبك معك مباشرة.' },
    },
  },
  {
    id: 'nuit',
    name: 'Nuit',
    nameAr: 'ليل',
    description: 'Aubergine et or rose, grandes photos en fondu. Pour les tenues de soirée et le haut de gamme.',
    hero: 'cover',
    fonts: ['Marcellus', 'Jost:wght@400;500;600', 'Amiri:wght@400;700', 'Tajawal:wght@400;500;700'],
    copy: {
      fr: { title: 'Pour les soirées qui comptent.', text: 'Des pièces choisies pour vos grandes occasions, à commander en quelques minutes.' },
      ar: { title: 'لأمسيات لا تُنسى.', text: 'قطع مختارة لمناسباتكم الكبيرة، تطلبونها في دقائق.' },
    },
  },
  {
    id: 'street',
    name: 'Street',
    nameAr: 'ستريت',
    description: 'Bleu électrique, nom de la boutique en géant et photos qui défilent. Pour les baskets, le sport et les jeunes marques.',
    hero: 'poster',
    fonts: ['Unbounded:wght@700;800', 'Sora:wght@400;600;700', 'Cairo:wght@400;700;900'],
    copy: {
      fr: { title: null, text: 'Les dernières pièces de la boutique, disponibles maintenant.' },
      ar: { title: null, text: 'أحدث قطع المتجر، متوفرة الآن.' },
    },
  },
  {
    id: 'douceur',
    name: 'Douceur',
    nameAr: 'نعومة',
    description: 'Rose framboise, bleu ciel et formes rondes. Pour l’enfant, la lingerie et les accessoires.',
    hero: 'bubbles',
    fonts: ['Fredoka:wght@500;600', 'Nunito:wght@400;600;700', 'Baloo+Bhaijaan+2:wght@400;500;600;700'],
    copy: {
      fr: { title: 'Doux à porter, facile à choisir.', text: 'Parcourez les articles, choisissez la bonne taille et recevez votre commande chez vous.' },
      ar: { title: 'ناعم في اللبس، سهل في الاختيار.', text: 'تصفحوا المنتجات، اختاروا المقاس المناسب واستلموا طلبكم في المنزل.' },
    },
  },
  {
    id: 'epure',
    name: 'Épure',
    nameAr: 'بساطة',
    description: 'Blanc et ardoise, la recherche en premier. Pour les catalogues avec beaucoup de références.',
    hero: 'compact',
    fonts: ['Hanken+Grotesk:wght@400;500;600', 'Noto+Sans+Arabic:wght@400;500;600'],
    copy: {
      fr: { title: 'Toute la boutique, en un coup d’œil.', text: 'Cherchez un article, choisissez votre taille, commandez.' },
      ar: { title: 'كل المتجر في لمحة واحدة.', text: 'ابحث عن منتج، اختر مقاسك، ثم اطلب.' },
    },
  },
  {
    id: 'medina',
    name: 'Médina',
    nameAr: 'المدينة',
    description: 'Bleu majolique, arcs et motif zellige. Pour les caftans, karakous et tenues traditionnelles.',
    hero: 'arch',
    fonts: ['El+Messiri:wght@500;600;700', 'Mulish:wght@400;600;700', 'Tajawal:wght@400;500;700'],
    copy: {
      fr: { title: 'L’élégance d’ici, pour toutes vos occasions.', text: 'Découvrez les tenues de la boutique et commandez la vôtre à votre taille.' },
      ar: { title: 'أناقة من هنا، لكل مناسباتكم.', text: 'اكتشفوا أزياء المتجر واطلبوا ما يناسب مقاسكم.' },
    },
  },
]

export const DEFAULT_STOREFRONT_THEME = STOREFRONT_THEMES[0]

export const findStorefrontTheme = (id: unknown): StorefrontTheme | undefined =>
  STOREFRONT_THEMES.find(theme => theme.id === id)

export function loadThemeFonts(themes: StorefrontTheme[]) {
  for (const theme of themes) {
    const id = `storefront-fonts-${theme.id}`
    if (document.getElementById(id)) continue
    const link = document.createElement('link')
    link.id = id
    link.rel = 'stylesheet'
    link.href = `https://fonts.googleapis.com/css2?${theme.fonts.map(font => `family=${font}`).join('&')}&display=swap`
    document.head.appendChild(link)
  }
}
