
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, CSSProperties } from 'react'
import type { User } from '@supabase/supabase-js'
import {
  Shirt,
  Store,
  Package,
  LogOut,
  Plus,
  Sun,
  Moon,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
  ShoppingBag,
  Settings,
  Users,
  TrendingUp,
  Search,
  ChevronRight,
  LockKeyhole,
  Pencil,
  Copy,
  RotateCcw,
  CheckSquare,
  Square,
  Printer,
  Download,
  Check,
  QrCode,
  Boxes,
  Truck,
  Activity,
  Globe2,
  Gauge,
  Grid2X2,
  Scissors,
  BadgePercent,
  Warehouse,
  Wallet,
  ShoppingBasket,
  Undo2,
  ContactRound,
  ChartNoAxesCombined,
  SlidersHorizontal,
  Menu,
  X,
  Bell,
  Sparkles,
} from 'lucide-react'
import { supabase } from './lib/supabase'
import { escapePrintHtml, openPrintPreview } from './lib/printPreview'
import { getLocalRecords, cacheServerRecord, enqueueSyncOperation } from './lib/offlineDb'
import { registerSyncAdapter } from './lib/syncEngine'
import type { EntityTable } from './lib/offlineDb'

async function cacheRows<T extends { id: string }>(
  table: EntityTable,
  storeId: string,
  rows: T[],
): Promise<void> {
  await Promise.all(rows.map(row => cacheServerRecord(table, storeId, row as unknown as T & Record<string, unknown>)))
}

async function cachedRows<T>(
  table: EntityTable,
  storeId: string,
): Promise<T[]> {
  const rows = await getLocalRecords<T>(storeId, table)
  return rows.map(row => row.data)
}
import MobileScanner from './MobileScanner'
import SyncStatus from './components/SyncStatus'
import StyleProAssistant from './components/StyleProAssistant'
import AtelierModule from './AtelierModule'
import LivraisonModule from './LivraisonModule'
import UserManagement from './components/UserManagement'
import StorePrintSettings from './StorePrintSettings'
import OperationsReports from './OperationsReports'
import ExpensesModule from './ExpensesModule'
import FinancialDashboard from './FinancialDashboard'
import './returns-enhancements.css'
import CashRegisterPanel from './CashRegisterPanel'
import WebOrdersModule from './WebOrdersModule'
import PurchasesModule from './PurchasesModule'
import CustomerDepositsModule from './CustomerDepositsModule'
import StockInsightsModule from './StockInsightsModule'
import MobileBoutique from './MobileBoutique'
import './atelier.css'

import './stylepro.css'
import './dark-mode-overrides.css'
import './stylepro-premium.css'

function operationFingerprint(value: unknown): string {
  const input = JSON.stringify(value)
  let hash = 2166136261
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function getStableIdempotencyKey(scope: string, payload: unknown): string {
  const storageKey = `stylepro:idempotency:${scope}:${operationFingerprint(payload)}`
  const existing = localStorage.getItem(storageKey)
  if (existing) return existing
  const key = crypto.randomUUID()
  localStorage.setItem(storageKey, key)
  return key
}


registerSyncAdapter('deliveries', {
  supportsServerIdempotency: true,
  apply: async operation => {
    const payload = operation.payload as { delivery_id: string; sources?: Array<{ delivery_item_id: string; location_id: string }> }
    const { error } = payload.sources?.length
      ? await supabase.rpc('confirm_delivery_with_sources_idempotent', { p_delivery_id: payload.delivery_id, p_idempotency_key: operation.idempotency_key, p_sources: payload.sources })
      : await supabase.rpc('confirm_delivery_idempotent', { p_delivery_id: payload.delivery_id, p_idempotency_key: operation.idempotency_key })
    if (error) throw error
  },
})

registerSyncAdapter('stock_movements', {
  supportsServerIdempotency: true,
  apply: async operation => {
    const payload = operation.payload as {
      variant_id: string; from_location_id: string; to_location_id: string;
      quantity: number; reason: string
    }
    const { error } = await supabase.rpc('transfer_stock_idempotent', {
      p_store_id: operation.store_id, p_variant_id: payload.variant_id,
      p_from_location_id: payload.from_location_id, p_to_location_id: payload.to_location_id,
      p_quantity: payload.quantity, p_reason: payload.reason,
      p_idempotency_key: operation.idempotency_key,
    })
    if (error) throw error
  },
})

registerSyncAdapter('returns', {
  supportsServerIdempotency: true,
  apply: async operation => {
    const payload = operation.payload as {
      sale_id: string
      items: Array<{ sale_item_id: string; quantity: number; restock: boolean }>
      reason: string
      refund_method?: 'cash' | 'card' | 'transfer' | 'other'
    }
    if (!payload.refund_method || !['cash', 'card', 'transfer', 'other'].includes(payload.refund_method)) {
      throw new Error('Retour en attente : le mode de remboursement est absent. Aucun remboursement n’a été enregistré.')
    }
    const { error } = await supabase.rpc('create_pos_return_paid_idempotent', {
      p_store_id: operation.store_id,
      p_sale_id: payload.sale_id,
      p_items: payload.items,
      p_reason: payload.reason,
      p_idempotency_key: operation.idempotency_key,
      p_refund_method: payload.refund_method,
    })
    if (error) throw error
  },
})

registerSyncAdapter('sales', {
  supportsServerIdempotency: true,
  apply: async operation => {
    const payload = operation.payload as {
      items: Array<{ variant_id: string; quantity: number; discount: number }>
      customer_id: string | null
      payment_method?: 'cash' | 'card' | 'mixed'
      cash_amount?: number
      card_amount?: number
      cash_session_id?: string | null
    }
    if (!payload.cash_session_id) {
      throw new Error('Vente en attente : ouvrez la session de caisse d’origine pour synchroniser son paiement.')
    }
    if (!payload.payment_method || !['cash', 'card', 'mixed'].includes(payload.payment_method)) {
      throw new Error('Vente en attente : les informations de paiement sont absentes. Aucun paiement n’a été créé.')
    }
    const { error } = await supabase.rpc('create_pos_sale_paid_idempotent', {
      p_store_id: operation.store_id,
      p_items: payload.items,
      p_customer_id: payload.customer_id,
      p_idempotency_key: operation.idempotency_key,
      p_cash_session_id: payload.cash_session_id,
      p_payment_method: payload.payment_method,
      p_cash_amount: Number(payload.cash_amount ?? 0),
      p_card_amount: Number(payload.card_amount ?? 0),
    })
    if (error) throw error
  },
})


type PromotionRow = {
  id: string
  store_id: string
  name: string
  description: string | null
  discount_type: 'amount' | 'percent'
  discount_value: number
  start_at: string
  end_at: string
  is_active: boolean
  created_at: string
}

type StoreRow = {
  id: string
  name: string
  currency: string
}

type ProductRow = {
  id: string
  name: string
  target_audience: string
  description?: string | null
  category_id?: string | null
  brand_id?: string | null
  online_visible: boolean
  active: boolean
}


type CategoryRow = {
  id: string
  name: string
}

type BrandRow = {
  id: string
  name: string
}



type POSVariant = {
  id: string
  product_id: string
  sku: string
  barcode: string | null
  qr_token: string | null
  size: string | null
  color: string | null
  purchase_cost: number
  sale_price: number
  min_stock: number
  active: boolean
}

type POSCustomer = { id: string; full_name: string; phone: string | null }

type ReturnSale = {
  id: string
  sale_number: number
  total: number
  status: string
  created_at: string
  currency: string
}
type ReturnHistoryRow = {
  id: string
  sale_id: string
  sale_number: number
  reason: string
  total: number
  refund_method: string
  created_at: string
  item_count: number
  quantity: number
  restocked_quantity: number
  currency: string
}
type ReturnLine = {
  sale_item_id: string
  variant_id: string
  name: string
  sku: string
  size: string | null
  color: string | null
  sold_quantity: number
  already_returned: number
  unit_price: number
  remaining: number
  quantity: number
  restock: boolean
}
type POSCartItem = {
  variant_id: string
  name: string
  sku: string
  unit_price: number
  quantity: number
  stock: number
  size: string | null
  color: string | null
  discount_type: 'amount' | 'percent'
  discount_value: number
}

type StockMovementHistoryRow = {
  id: string
  variant_id: string
  location_id: string
  movement_type: string
  quantity_delta: number
  unit_cost: number | null
  reason: string | null
  created_at: string
}

type VariantDraft = {
  id?: string
  sku: string
  barcode: string
  size: string
  color: string
  purchase_cost: string
  sale_price: string
  min_stock: string
}

const ADMIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL as string | undefined

const EAN13_L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011']
const EAN13_G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111']
const EAN13_R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100']
const EAN13_PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL']

function makeInternalBarcode(sku: string): string {
  const source = sku.trim().toUpperCase() || crypto.randomUUID()
  let hashA = 2166136261
  let hashB = 0x9e3779b9
  for (let i = 0; i < source.length; i++) {
    const code = source.charCodeAt(i)
    hashA = Math.imul(hashA ^ code, 16777619) >>> 0
    hashB = Math.imul(hashB ^ (code + i), 2246822519) >>> 0
  }
  const payload = (BigInt(hashA) * 1000003n + BigInt(hashB)).toString().padStart(13, '0').slice(-12)
  const digits = payload.split('').map(Number)
  const sum = digits.reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 1 : 3), 0)
  return payload + String((10 - (sum % 10)) % 10)
}

function ean13DataUrl(value: string): string {
  if (!/^\d{13}$/.test(value)) throw new Error('EAN-13 doit contenir exactement 13 chiffres.')
  const digits = value.split('').map(Number)
  const checksum = digits.slice(0, 12).reduce((sum, digit, index) => sum + digit * (index % 2 === 0 ? 1 : 3), 0)
  if ((10 - (checksum % 10)) % 10 !== digits[12]) throw new Error('Clé de contrôle EAN-13 invalide.')
  const parity = EAN13_PARITY[digits[0]]
  let modules = '101'
  for (let i = 1; i <= 6; i++) modules += (parity[i - 1] === 'L' ? EAN13_L : EAN13_G)[digits[i]]
  modules += '01010'
  for (let i = 7; i <= 12; i++) modules += EAN13_R[digits[i]]
  modules += '101'

  const unit = 1.55
  const quiet = 8
  const barHeight = 34
  const bars: string[] = []
  for (let i = 0; i < modules.length; i++) {
    if (modules[i] !== '1') continue
    const isGuard = i < 3 || (i >= 45 && i < 50) || i >= 92
    bars.push('<rect x="' + (quiet + i * unit).toFixed(2) + '" y="0" width="' + unit + '" height="' + (isGuard ? 39 : barHeight) + '" fill="#111"/>')
  }
  const width = quiet * 2 + modules.length * unit
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width.toFixed(2) + '" height="49" viewBox="0 0 ' + width.toFixed(2) + ' 49"><rect width="100%" height="100%" fill="#fff"/>' + bars.join('') + '<text x="' + (quiet - 2) + '" y="47" font-family="Arial" font-size="8" text-anchor="middle" fill="#111">' + digits[0] + '</text><text x="' + (quiet + 24 * unit) + '" y="47" font-family="Arial" font-size="8" text-anchor="middle" fill="#111">' + digits.slice(1, 7).join('') + '</text><text x="' + (quiet + 71 * unit) + '" y="47" font-family="Arial" font-size="8" text-anchor="middle" fill="#111">' + digits.slice(7).join('') + '</text></svg>'
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}
const LABEL_SETTINGS_KEY = 'stylepro_label_settings_v2'

type LabelSettings = {
  labelPaperSize: 'A4' | '50x30' | '70x40'
  labelCodeType: 'qr' | 'barcode' | 'both'
  labelColumns: number
  labelCopies: number
  labelCopiesByVariant: Record<string, number>
  showLabelName: boolean
  showLabelSku: boolean
  showLabelPrice: boolean
  showLabelColor: boolean
  showLabelSize: boolean
}

function loadLabelSettings(): Partial<LabelSettings> {
  try {
    const raw = localStorage.getItem(LABEL_SETTINGS_KEY)
    if (!raw) return {}

    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}

    const data = value as Record<string, unknown>
    const result: Partial<LabelSettings> = {}
    if (['qr', 'barcode', 'both'].includes(String(data.labelCodeType))) result.labelCodeType = data.labelCodeType as LabelSettings['labelCodeType']
    if (['qr', 'barcode', 'both'].includes(String(data.labelCodeType))) result.labelCodeType = data.labelCodeType as LabelSettings['labelCodeType']

    if (['A4', '50x30', '70x40'].includes(String(data.labelPaperSize))) {
      result.labelPaperSize = data.labelPaperSize as LabelSettings['labelPaperSize']
    }

    if (typeof data.labelColumns === 'number' && [2, 3, 4].includes(data.labelColumns)) {
      result.labelColumns = data.labelColumns
    }

    if (typeof data.labelCopies === 'number' && Number.isInteger(data.labelCopies)) {
      result.labelCopies = Math.max(1, Math.min(100, data.labelCopies))
    }

    if (data.labelCopiesByVariant && typeof data.labelCopiesByVariant === 'object' && !Array.isArray(data.labelCopiesByVariant)) {
      const copies: Record<string, number> = {}
      for (const [id, count] of Object.entries(data.labelCopiesByVariant as Record<string, unknown>)) {
        if (typeof count === 'number' && Number.isInteger(count)) {
          copies[id] = Math.max(1, Math.min(100, count))
        }
      }
      result.labelCopiesByVariant = copies
    }

    for (const key of ['showLabelName', 'showLabelSku', 'showLabelPrice', 'showLabelColor', 'showLabelSize'] as const) {
      if (typeof data[key] === 'boolean') result[key] = data[key]
    }

    return result
  } catch {
    return {}
  }
}


type AppLanguage = 'fr' | 'ar'

const UI_TRANSLATIONS: Record<string, string> = {
  'Système opérationnel':'النظام يعمل بشكل طبيعي','Déconnexion':'تسجيل الخروج',
  'GESTION COMMERCIALE':'إدارة تجارية','Votre boutique.':'متجرك.','Votre réussite.':'نجاحك.',
  'Gérez vos articles, votre stock et vos ventes depuis un espace professionnel conçu pour simplifier votre quotidien.':'تسيير منتجاتك ومخزونك ومبيعاتك من مساحة احترافية تسهّل عملك اليومي.',
  'Stock centralisé':'مخزون مركزي','Articles, tailles et couleurs':'المنتجات والمقاسات والألوان',
  'Suivi commercial':'متابعة النشاط التجاري','Indicateurs et performance':'المؤشرات والأداء',
  'Accès sécurisé':'دخول آمن','Authentification Supabase':'تسجيل دخول آمن عبر Supabase',
  'ÉDITION BOUTIQUE':'نسخة المتجر','ESPACE PRIVÉ':'مساحة خاصة',
  'Bon retour parmi nous':'مرحباً بعودتك','Mot de passe oublié ?':'نسيت كلمة المرور؟',
  'Créer un nouveau mot de passe':'إنشاء كلمة مرور جديدة',
  'Connectez-vous pour accéder à votre espace de gestion.':'سجّل الدخول للوصول إلى مساحة التسيير.',
  'Saisissez votre adresse e-mail pour recevoir un lien sécurisé.':'أدخل بريدك الإلكتروني لاستلام رابط آمن.',
  'Choisissez un nouveau mot de passe pour votre compte.':'اختر كلمة مرور جديدة لحسابك.',
  'Adresse e-mail':'البريد الإلكتروني','Nouveau mot de passe':'كلمة المرور الجديدة','Mot de passe':'كلمة المرور',
  'Se connecter':'تسجيل الدخول','Connexion':'دخول','Retour à la connexion':'العودة إلى تسجيل الدخول',
  'Connexion sécurisée par Supabase':'اتصال آمن بواسطة Supabase','Découvrir StylePro en mode démonstration':'اكتشف StylePro في الوضع التجريبي','VOTRE ESPACE':'مساحتك',
  'GÉNÉRAL':'عام','BOUTIQUE':'المتجر','ANALYSE':'التحليلات',
  'Tableau de bord':'لوحة التحكم','Catalogue articles':'كتالوج المنتجات','Atelier / Production':'الورشة / الإنتاج',
  'Promotions':'العروض','Étiquettes QR / Code-barres':'ملصقات QR والباركود','Livraisons':'التوصيلات',
  'Gestion du stock':'تسيير المخزون','Ventes / Caisse':'المبيعات / الصندوق',
  'Retours / Remboursements':'المرتجعات / الاسترداد','Clients':'الزبائن','Statistiques':'الإحصائيات',
  'Paramètres':'الإعدادات','Compte connecté':'الحساب المتصل','Préparation de votre espace…':'جارٍ تحضير مساحتك…',
  'Mode clair':'الوضع الفاتح','Mode sombre':'الوضع الداكن','Activer le mode clair':'تفعيل الوضع الفاتح',
  'Activer le mode sombre':'تفعيل الوضع الداكن','Gestion des articles':'تسيير المنتجات',
  'Nouveau mouvement de stock':'حركة مخزون جديدة','Emplacement':'الموقع','Stock Boutique':'مخزون المتجر',
  'Stock Réserve':'مخزون المستودع','Article':'المنتج','Choisir un article':'اختر منتجاً',
  'Entrée':'دخول','Sortie':'خروج','Quantité':'الكمية','Motif':'السبب',
  'Enregistrer le mouvement':'حفظ الحركة','Transfert entre emplacements':'تحويل بين المواقع',
  'Recherche':'بحث','Rechercher':'ابحث','Enregistrer':'حفظ','Annuler':'إلغاء',
  'Ajouter':'إضافة','Modifier':'تعديل','Supprimer':'حذف','Fermer':'إغلاق',
  'Aucun résultat':'لا توجد نتائج','Chargement…':'جارٍ التحميل…','Total':'المجموع',
  'Prix':'السعر','Date':'التاريخ','Nom':'الاسم','Description':'الوصف',
  'Format d’impression':'تنسيق الطباعة','80 mm':'80 مم',
  'Affecter un compte existant à cette boutique':'إسناد حساب موجود إلى هذا المتجر',
  'Choisissez un compte déjà créé et son rôle dans la boutique sélectionnée. Son accès aux autres boutiques sera désactivé, sans supprimer ses données.':'اختر حساباً موجوداً ودوره في المتجر المحدد. سيتم تعطيل وصوله إلى المتاجر الأخرى دون حذف بياناته.',
  'Compte existant':'حساب موجود','Choisir un utilisateur':'اختر مستخدماً',
  'Rôle dans cette boutique':'الدور في هذا المتجر','Affecter à cette boutique':'إسناد إلى هذا المتجر',
  'Utilisateur affecté à cette boutique. Son accès aux autres boutiques a été désactivé.':'تم إسناد المستخدم إلى هذا المتجر وتعطيل وصوله إلى المتاجر الأخرى.',
  'Boutique à gérer / boutique du nouvel utilisateur':'المتجر المراد تسييره / متجر المستخدم الجديد',
  'Le Manager créé sera rattaché à la boutique sélectionnée. Ses employés seront ensuite créés dans cette même boutique.':'سيتم ربط المدير بالمتجر المحدد، ثم تُنشأ حسابات موظفيه ضمن المتجر نفسه.',

}

const EXTRA_AR_TRANSLATIONS: Record<string, string> = {
  "Stock indisponible hors ligne : aucun mouvement enregistré localement.": "المخزون غير متاح دون إنترنت: لم تُسجّل أي حركة محلياً.",
  "Mode hors ligne : données POS chargées depuis le cache local.": "وضع عدم الاتصال: تم تحميل بيانات نقطة البيع من الذاكرة المحلية.",
  "La quantité réelle doit être un entier positif ou zéro.": "يجب أن تكون الكمية الفعلية عدداً صحيحاً موجباً أو صفراً.",
  "La quantité doit être un entier strictement positif.": "يجب أن تكون الكمية عدداً صحيحاً أكبر من صفر.",
  "Le stock est déjà correct.": "المخزون صحيح بالفعل.",
  "Veuillez sélectionner un article.": "يرجى اختيار منتج.",
  "La quantité doit être un entier positif.": "يجب أن تكون الكمية عدداً صحيحاً موجباً.",
  "Les emplacements doivent être différents.": "يجب أن يكون موقعا التخزين مختلفين.",
  "Transfert de stock effectué avec succès.": "تم تحويل المخزون بنجاح.",
  "Autorisez les fenêtres pop-up pour exporter le PDF.": "اسمح بالنوافذ المنبثقة لتصدير ملف PDF.",
  "Impossible d’ouvrir la caméra.": "تعذّر تشغيل الكاميرا.",
  "Stock insuffisant pour cette quantité.": "المخزون غير كافٍ لهذه الكمية.",
  "Saisissez un numéro de facture valide.": "أدخل رقم فاتورة صحيحاً.",
  "Cette facture n’est pas éligible à un retour.": "هذه الفاتورة غير مؤهلة للإرجاع.",
  "Article supprimé ou introuvable": "المنتج محذوف أو غير موجود",
  "Les quantités de retour doivent être des entiers positifs ou zéro.": "يجب أن تكون كميات الإرجاع أعداداً صحيحة موجبة أو صفراً.",
  "La quantité demandée dépasse la quantité encore retournable.": "الكمية المطلوبة تتجاوز الكمية المتبقية القابلة للإرجاع.",
  "Sélectionnez au moins un article et une quantité.": "اختر منتجاً واحداً على الأقل وحدد الكمية.",
  "Échec de l’enregistrement du retour.": "فشل تسجيل الإرجاع.",
  "Vérifiez les quantités : elles doivent être entières et ne pas dépasser le stock disponible.": "تحقق من الكميات: يجب أن تكون أعداداً صحيحة وألا تتجاوز المخزون المتاح.",
  "Le montant reçu en espèces est insuffisant pour valider la vente.": "المبلغ النقدي المستلم غير كافٍ لتأكيد البيع.",
  "Le paiement mixte doit couvrir le total avec des montants positifs en espèces et par carte.": "يجب أن يغطي الدفع المختلط المبلغ الإجمالي بمبالغ موجبة نقداً وبالبطاقة.",
  "Échec de la vente.": "فشلت عملية البيع.",
  "Le nouveau mot de passe doit contenir au moins 8 caractères.": "يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.",
  "Mot de passe modifié avec succès. Vous pouvez vous connecter.": "تم تغيير كلمة المرور بنجاح. يمكنك تسجيل الدخول.",
  "Connexion réussie.": "تم تسجيل الدخول بنجاح.",
  "Boutique créée avec succès.": "تم إنشاء المتجر بنجاح.",
  "Création impossible.": "تعذّر الإنشاء.",
  "Copie préparée : vérifiez les SKU et codes-barres avant l’enregistrement.": "تم تجهيز النسخة: تحقق من رموز SKU والباركود قبل الحفظ.",
  "Produit chargé. Modifiez les champs puis enregistrez.": "تم تحميل المنتج. عدّل الحقول ثم احفظ.",
  "Le produit sera désactivé avec ses variantes.": "سيتم تعطيل المنتج وجميع خياراته.",
  "Le produit et ses variantes seront réactivés.": "سيتم إعادة تفعيل المنتج وخياراته.",
  "Connectez-vous et sélectionnez une boutique.": "سجّل الدخول واختر متجراً.",
  "Vérifiez les prix et le seuil de stock de chaque variante.": "تحقق من الأسعار والحد الأدنى للمخزون لكل خيار.",
  "Produit introuvable ou modification non autorisée.": "المنتج غير موجود أو التعديل غير مسموح.",
  "La création du produit a échoué.": "فشل إنشاء المنتج.",
  "Le produit est enregistré, mais la photo est invalide ou dépasse 5 Mo.": "تم حفظ المنتج، لكن الصورة غير صالحة أو يتجاوز حجمها 5 ميغابايت.",
  "Vous pourrez réessayer en modifiant le produit.": "يمكنك إعادة المحاولة عند تعديل المنتج.",
  "Produit et variantes modifiés avec succès.": "تم تعديل المنتج وخياراته بنجاح.",
  "Produit et variantes enregistrés avec succès.": "تم حفظ المنتج وخياراته بنجاح.",
  "Sélectionnez une boutique avant de créer une promotion.": "اختر متجراً قبل إنشاء عرض ترويجي.",
  "Vérifiez les dates de début et de fin.": "تحقق من تاريخ البداية والنهاية.",
  "Sélectionnez au moins un produit.": "اختر منتجاً واحداً على الأقل.",
  "Promotion modifiée.": "تم تعديل العرض الترويجي.",
  "Promotion créée.": "تم إنشاء العرض الترويجي.",
  "Promotion désactivée.": "تم إيقاف العرض الترويجي.",
  "Promotion activée.": "تم تفعيل العرض الترويجي.",
  "Sélectionnez une boutique.": "اختر متجراً.",
  "Impossible de charger les étiquettes.": "تعذّر تحميل الملصقات.",
  "Création de la session mobile…": "جارٍ إنشاء جلسة الهاتف…",
  "Realtime indisponible. Vérifiez la publication Supabase et les droits SELECT.": "التحديث الفوري غير متاح. تحقق من إعدادات Supabase وصلاحيات القراءة.",
  "Session mobile active. Scannez le QR avec votre téléphone.": "جلسة الهاتف نشطة. امسح رمز QR بهاتفك.",
  "Création de session impossible.": "تعذّر إنشاء الجلسة.",
  "Session mobile fermée.": "تم إغلاق جلسة الهاتف.",
  "Minimum 8 caractères": "8 أحرف على الأقل",
  "Répétez le nouveau mot de passe": "أعد إدخال كلمة المرور الجديدة",
  "Quantité réelle": "الكمية الفعلية",
  "Réception, retour, inventaire...": "استلام، إرجاع، جرد...",
  "Réapprovisionnement boutique...": "إعادة تزويد المتجر...",
  "Réduire ▲": "تصغير ▲",
  "Sélectionné": "محدد",
  "Étiquette QR": "ملصق QR",
  "Aperçu / Imprimer": "معاينة / طباعة",
  "Rechercher par numéro de facture": "ابحث برقم الفاتورة",
  "Scannez un code puis Entrée": "امسح الرمز ثم اضغط Enter",
  "Relier un téléphone": "ربط هاتف",
  "Montant en espèces (DZD)": "المبلغ نقداً (دج)",
  "Montant reçu (DZD)": "المبلغ المستلم (دج)",
  "Reste à payer": "المبلغ المتبقي",
  "Monnaie à rendre": "الباقي للإرجاع",
  "Défaut produit": "عيب في المنتج",
  "Cette offre est marquée comme active.": "هذا العرض محدد كنشط.",
  "Cette offre restera désactivée.": "سيبقى هذا العرض متوقفاً.",
  "Activer ou désactiver la promotion": "تفعيل أو إيقاف العرض الترويجي",
  "Aucune variante active chargée": "لم يتم تحميل أي خيار نشط",
  "Sans réf.": "بدون مرجع",
  "Désactivée": "متوقف",
  "À venir": "قريباً",
  "Terminée": "منتهٍ",
  "Désactiver": "تعطيل",
  "Dépenses des sept derniers jours": "مصاريف آخر سبعة أيام",
  "Format refusé. Choisissez une image JPG, PNG ou WebP.": "صيغة غير مقبولة. اختر صورة JPG أو PNG أو WebP.",
  "La photo ne doit pas dépasser 5 Mo.": "يجب ألا يتجاوز حجم الصورة 5 ميغابايت.",
  "Aperçu du produit": "معاينة المنتج",
  "Rechercher par article, marque ou catégorie…": "ابحث عن منتج أو علامة تجارية أو فئة…",
  "Non défini": "غير محدد",
  "Archivé": "مؤرشف",
  "Prix non défini": "السعر غير محدد",
  "Non définies": "غير محددة",
  "Non définie": "غير محددة",
  "Atelier / Production": "الورشة / الإنتاج",
  "Nouvelle production": "إنتاج جديد",
  "Numéro de production": "رقم الإنتاج",
  "Date de production": "تاريخ الإنتاج",
  "Fournisseur": "المورّد",
  "Ajouter un fournisseur": "إضافة مورّد",
  "Nom du fournisseur": "اسم المورّد",
  "Tissu": "القماش",
  "Nom du tissu": "اسم القماش",
  "Référence tissu": "مرجع القماش",
  "Quantité de tissu (m)": "كمية القماش (م)",
  "Prix du tissu / m": "سعر المتر من القماش",
  "Modèle": "الموديل",
  "Nombre de modèles": "عدد الموديلات",
  "Couleur": "اللون",
  "Tailles": "المقاسات",
  "Taille": "المقاس",
  "Quantité produite": "الكمية المنتجة",
  "Prix unitaire": "سعر الوحدة",
  "Prix de vente": "سعر البيع",
  "Total production": "إجمالي الإنتاج",
  "Total quantité": "إجمالي الكمية",
  "Ajouter un modèle": "إضافة موديل",
  "Supprimer le modèle": "حذف الموديل",
  "Enregistrer la production": "حفظ الإنتاج",
  "Production enregistrée avec succès.": "تم حفظ الإنتاج بنجاح.",
  "Échec de création des modèles. La nouvelle production a été annulée : ": "فشل إنشاء الموديلات. تم إلغاء الإنتاج الجديد: ",
  "Échec de sauvegarde des tailles. La production créée a été annulée : ": "فشل حفظ المقاسات. تم إلغاء الإنتاج الذي تم إنشاؤه: ",
  "Intégrer au stock": "إدماج في المخزون",
  "Production déjà intégrée au stock.": "تم إدماج الإنتاج في المخزون مسبقاً.",
  "Livraisons": "التوصيلات",
  "Nouvelle livraison": "توصيلة جديدة",
  "Bon de livraison": "سند التسليم",
  "Destinataire": "المستلم",
  "Téléphone du destinataire": "هاتف المستلم",
  "Adresse de livraison": "عنوان التسليم",
  "Choisir un client": "اختر زبوناً",
  "Ajouter un article": "إضافة منتج",
  "Source du stock": "مصدر المخزون",
  "Boutique": "المتجر",
  "Réserve": "المستودع",
  "Brouillon": "مسودة",
  "Sortie confirmée": "تم تأكيد الإخراج",
  "Expédiée": "تم الشحن",
  "Retour partiel": "إرجاع جزئي",
  "Retournée": "تم الإرجاع",
  "Historique des livraisons": "سجل التوصيلات",
  "Confirmer la sortie": "تأكيد إخراج المخزون",
  "Confirmer la sortie du BL-": "تأكيد إخراج سند التسليم رقم ",
  "Le stock sera déduit.": "سيتم خصم الكمية من المخزون.",
  "Brouillon enregistré. Aucun stock n’a été déduit.": "تم حفظ المسودة. لم يتم خصم أي كمية من المخزون.",
  "Seul un bon en brouillon peut être confirmé. Actualisez la liste.": "يمكن تأكيد سند التسليم الموجود في حالة مسودة فقط. حدّث القائمة.",
  "Le destinataire est obligatoire.": "اسم المستلم إجباري.",
  "Ajoutez au moins un article.": "أضف منتجاً واحداً على الأقل.",
  "Emplacement de stock invalide.": "موقع المخزون غير صالح.",
  "Motif du retour": "سبب الإرجاع",
  "État du produit": "حالة المنتج",
  "Neuf": "جديد",
  "Endommagé": "متضرر",
  "Défectueux": "معطوب",
  "Position de stockage": "موضع التخزين",
  "Notes": "ملاحظات",
  "Enregistrer le retour": "حفظ الإرجاع",
  "Aucun résultat trouvé.": "لم يتم العثور على نتائج.",
  "Mode hors ligne : données affichées depuis le cache local. Les modifications nécessitent une connexion.": "وضع عدم الاتصال: البيانات معروضة من الذاكرة المحلية. التعديلات تتطلب الاتصال بالإنترنت.",
  "Chargement impossible.": "تعذّر التحميل.",
  "Détail impossible à charger.": "تعذّر تحميل التفاصيل.",
  "Confirmation impossible.": "تعذّر التأكيد.",
  "Enregistrement impossible.": "تعذّر الحفظ.",
}


const MODULE_AR_TRANSLATIONS: Record<string, string> = {
  "PRODUCTION TEXTILE": "إنتاج النسيج",
  "Gestion multi-modèles, fournisseurs, coûts et rentabilité de production.": "إدارة متعددة الموديلات والموردين وتكاليف وربحية الإنتاج.",
  "Actualiser": "تحديث",
  "Fournisseurs": "الموردون",
  "Gérer les fournisseurs de tissu et de confection.": "إدارة موردي الأقمشة والخياطة.",
  "Nouveau fournisseur": "مورد جديد",
  "Type de fournisseur": "نوع المورد",
  "Nom du fournisseur *": "اسم المورد *",
  "Téléphone": "الهاتف",
  "Confection": "الخياطة",
  "Nouvelle production": "إنتاج جديد",
  "Numéro de production": "رقم الإنتاج",
  "Date de production": "تاريخ الإنتاج",
  "Nom du tissu": "اسم القماش",
  "Référence tissu": "مرجع القماش",
  "Quantité de tissu (m)": "كمية القماش (متر)",
  "Prix du tissu / m": "سعر متر القماش",
  "Nombre de modèles": "عدد الموديلات",
  "Modèle": "الموديل",
  "Couleur": "اللون",
  "Tailles": "المقاسات",
  "Taille": "المقاس",
  "Quantité produite": "الكمية المنتجة",
  "Prix unitaire": "سعر الوحدة",
  "Prix de vente": "سعر البيع",
  "Total production": "إجمالي الإنتاج",
  "Total quantité": "إجمالي الكمية",
  "Coût du tissu": "تكلفة القماش",
  "Coût total": "التكلفة الإجمالية",
  "Marge estimée": "الهامش التقديري",
  "Enregistrer la production": "حفظ الإنتاج",
  "Modifier la production": "تعديل الإنتاج",
  "Historique de production": "سجل الإنتاج",
  "Rechercher une production…": "ابحث عن إنتاج…",
  "Aucune production enregistrée.": "لا يوجد إنتاج مسجل.",
  "Production enregistrée avec succès.": "تم حفظ الإنتاج بنجاح.",
  "Production modifiée avec succès.": "تم تعديل الإنتاج بنجاح.",
  "Supprimer cette production ?": "هل تريد حذف هذا الإنتاج؟",
  "Sélectionner un fournisseur": "اختر مورداً",
  "Ajouter un modèle": "إضافة موديل",
  "Supprimer le modèle": "حذف الموديل",
  "Quantité totale": "الكمية الإجمالية",
  "Prix total": "السعر الإجمالي",
  "Montant total": "المبلغ الإجمالي",
  "Détails de production": "تفاصيل الإنتاج",
  "Gestion des livraisons": "إدارة التوصيلات",
  "Suivi des sorties, expéditions et retours.": "متابعة عمليات الإخراج والشحن والإرجاع.",
  "Nouvelle livraison": "توصيلة جديدة",
  "Créer une livraison": "إنشاء توصيل",
  "Numéro": "الرقم",
  "Statut": "الحالة",
  "Brouillon": "مسودة",
  "Sortie confirmée": "خروج مؤكد",
  "Expédiée": "تم الشحن",
  "Retour partiel": "إرجاع جزئي",
  "Retournée": "تم الإرجاع",
  "Échec": "فشل",
  "Destinataire": "المستلم",
  "Nom du destinataire": "اسم المستلم",
  "Téléphone du destinataire": "هاتف المستلم",
  "Adresse de livraison": "عنوان التوصيل",
  "Client": "الزبون",
  "Sélectionner un client": "اختر زبوناً",
  "Notes": "ملاحظات",
  "Ajouter un article": "إضافة منتج",
  "Produit": "المنتج",
  "Choisir un produit": "اختر منتجاً",
  "Variante": "الخيار",
  "Quantité": "الكمية",
  "Emplacement de sortie": "موقع الإخراج",
  "Boutique": "المتجر",
  "Réserve": "المستودع",
  "Total livraison": "إجمالي التوصيل",
  "Confirmer la sortie": "تأكيد الإخراج",
  "Enregistrer le brouillon": "حفظ كمسودة",
  "Annuler la livraison": "إلغاء التوصيل",
  "Rechercher par numéro, client ou téléphone…": "ابحث بالرقم أو الزبون أو الهاتف…",
  "Toutes les livraisons": "كل التوصيلات",
  "Toutes les statuts": "كل الحالات",
  "Date de début": "تاريخ البداية",
  "Date de fin": "تاريخ النهاية",
  "Aucune livraison trouvée.": "لم يتم العثور على توصيلات.",
  "Détails de la livraison": "تفاصيل التوصيل",
  "Articles livrés": "المنتجات الموصلة",
  "Historique des retours": "سجل الإرجاع",
  "Enregistrer un retour": "تسجيل إرجاع",
  "Motif du retour": "سبب الإرجاع",
  "État du produit": "حالة المنتج",
  "Neuf": "جديد",
  "Endommagé": "متضرر",
  "Défectueux": "معيب",
  "Quantité retournée": "الكمية المرجعة",
  "Retourner au stock": "إرجاع إلى المخزون",
  "Confirmer le retour": "تأكيد الإرجاع",
  "Fermer": "إغلاق",
  "Imprimer": "طباعة",
  "Actualiser la liste": "تحديث القائمة",
  "Aucun article ajouté.": "لم تتم إضافة أي منتج.",
  "Stock disponible": "المخزون المتاح",
  "Quantité expédiée": "الكمية المشحونة",
  "Quantité déjà retournée": "الكمية المرجعة سابقاً",
  "Quantité restante": "الكمية المتبقية",
  "Adresse": "العنوان",
  "Gestion des utilisateurs": "إدارة المستخدمين",
  "Ajoutez des comptes et gérez leurs rôles pour": "أضف حسابات وأدر أدوارها في",
  "Sélectionnez une boutique pour gérer ses utilisateurs.": "اختر متجراً لإدارة مستخدميه.",
  "Cette section est réservée aux administrateurs de la boutique.": "هذا القسم مخصص لمسؤولي المتجر.",
  "Nom complet": "الاسم الكامل",
  "Adresse e-mail": "البريد الإلكتروني",
  "Mot de passe temporaire": "كلمة مرور مؤقتة",
  "Rôle": "الدور",
  "Administrateur": "مسؤول",
  "Manager": "مدير",
  "Vendeur / Caisse": "بائع / صندوق",
  "Gestionnaire de stock": "مسؤول المخزون",
  "Ajouter utilisateur": "إضافة مستخدم",
  "Création…": "جارٍ الإنشاء…",
  "Utilisateurs de la boutique": "مستخدمو المتجر",
  "Aucun utilisateur trouvé.": "لم يتم العثور على مستخدمين.",
  "Actif": "نشط",
  "Désactivé": "معطل",
  "Désactiver": "تعطيل",
  "Activer": "تفعيل",
  "Compte créé et associé à cette boutique.": "تم إنشاء الحساب وربطه بهذا المتجر.",
  "Rôle mis à jour.": "تم تحديث الدور.",
  "Statut du compte mis à jour.": "تم تحديث حالة الحساب.",
  "Modification impossible": "تعذر التعديل",
  "Création impossible": "تعذر الإنشاء",
  "Système opérationnel": "النظام يعمل بشكل طبيعي",
  "FASHION RETAIL MANAGEMENT": "إدارة متاجر الأزياء",
  "Format d’impression": "تنسيق الطباعة",
  "Langue": "اللغة",
  "Français": "الفرنسية",
  "العربية": "العربية",
  "Système": "النظام",
  "Opérationnel": "يعمل بشكل طبيعي",
  "Date de création": "تاريخ الإنشاء",
  "Recherche par nom ou référence": "بحث بالاسم أو المرجع",
  "Aucun élément trouvé.": "لم يتم العثور على عناصر.",
  "Ajouter une catégorie": "إضافة فئة",
  "Nouvelle catégorie": "فئة جديدة",
  "Catégories": "الفئات",
  "Marques": "العلامات التجارية",
  "Ajouter une marque": "إضافة علامة تجارية",
  "Nouvelle marque": "علامة تجارية جديدة",
  "Référence": "المرجع",
  "Code-barres": "الباركود",
  "Code QR": "رمز QR",
  "Taille / Couleur": "المقاس / اللون",
  "Seuil minimum": "الحد الأدنى",
  "Coût d’achat": "تكلفة الشراء",
  "Marge": "الهامش",
  "Archiver": "أرشفة",
  "Nouvelle promotion": "عرض ترويجي جديد",
  "Nom de la promotion": "اسم العرض الترويجي",
  "Type de remise": "نوع التخفيض",
  "Montant": "المبلغ",
  "Pourcentage": "النسبة المئوية",
  "Valeur de remise": "قيمة التخفيض",
  "Produits concernés": "المنتجات المعنية",
  "Promotion active": "عرض نشط",
  "Créer la promotion": "إنشاء العرض",
  "Modifier la promotion": "تعديل العرض",
  "Aucune promotion.": "لا توجد عروض ترويجية.",
  "Générer les étiquettes": "إنشاء الملصقات",
  "Sélectionner les articles": "اختيار المنتجات",
  "Nombre de copies": "عدد النسخ",
  "Aperçu": "معاينة",
  "Imprimer les étiquettes": "طباعة الملصقات",
  "Paramètres généraux": "الإعدادات العامة",
  "Apparence": "المظهر",
  "Thème": "السمة",
  "Mode clair": "الوضع الفاتح",
  "Mode sombre": "الوضع الداكن",
  "Automatique": "تلقائي",
  "Couleur principale": "اللون الرئيسي",
  "Enregistrer les paramètres": "حفظ الإعدادات",
  "Préférences": "التفضيلات",
  "Compte connecté": "الحساب المتصل",
  "Déconnexion": "تسجيل الخروج",
  "Aucune donnée disponible": "لا توجد بيانات متاحة",
  "Chiffre d’affaires": "رقم الأعمال",
  "Bénéfice": "الربح",
  "Dépenses": "المصاريف",
  "Ventes du jour": "مبيعات اليوم",
  "Nombre de ventes": "عدد المبيعات",
  "Meilleurs articles": "أفضل المنتجات",
  "Évolution des ventes": "تطور المبيعات",
  "Période": "الفترة",
  "Aujourd’hui": "اليوم",
  "Cette semaine": "هذا الأسبوع",
  "Ce mois": "هذا الشهر",
  "Cette année": "هذه السنة",
  "Appliquer": "تطبيق",
  "Réinitialiser": "إعادة ضبط",
  "Exporter": "تصدير",
  "Télécharger": "تحميل",
  "Voir les détails": "عرض التفاصيل",
  "Confirmer": "تأكيد",
  "Oui": "نعم",
  "Non": "لا",
  "Précédent": "السابق",
  "Suivant": "التالي",
  "Page": "صفحة",
  "Aucun client enregistré.": "لا يوجد زبائن مسجلون.",
  "Nouveau client": "زبون جديد",
  "Bons d’arrhes & réservations": "سندات العربون والحجوزات",
  "Enregistrez les articles réservés, les avances reçues et le solde à régler.": "سجّل المنتجات المحجوزة والتسبيقات المستلمة والمبلغ المتبقي.",
  "Nouveau bon d’arrhes": "سند عربون جديد",
  "Nom du client *": "اسم الزبون *",
  "Numéro de téléphone *": "رقم الهاتف *",
  "Désignation de l’article réservé *": "وصف المنتج المحجوز *",
  "Quantité *": "الكمية *",
  "Prix unitaire (DZD) *": "سعر الوحدة (دج) *",
  "Avance reçue *": "العربون المستلم *",
  "Reste à payer": "المبلغ المتبقي",
  "Montant total calculé": "المبلغ الإجمالي المحسوب",
  "Créer le bon et enregistrer l’avance": "إنشاء السند وتسجيل العربون",
  "Ajouter un règlement": "إضافة دفعة",
  "Enregistrer le règlement": "تسجيل الدفعة",
  "Réservé": "محجوز",
  "Prêt à retirer": "جاهز للاستلام",
  "Remis au client": "تم تسليمه للزبون",
  "Annulé": "ملغى",
  "Avances encaissées": "التسبيقات المستلمة",
  "Solde restant": "المبلغ المتبقي",
  "Prêts à retirer": "جاهز للاستلام",
  "Client existant (facultatif)": "زبون موجود (اختياري)",
  "Article du catalogue (facultatif)": "منتج من الكتالوج (اختياري)",
  "Date prévue de retrait": "تاريخ الاستلام المتوقع",
  "Nom du client": "اسم الزبون",
  "Historique des achats": "سجل المشتريات",
  "Solde": "الرصيد",
  "E-mail": "البريد الإلكتروني",
  "Ajouter au panier": "إضافة إلى السلة",
  "Vider le panier": "إفراغ السلة",
  "Valider la vente": "تأكيد البيع",
  "Paiement": "الدفع",
  "Espèces": "نقداً",
  "Carte": "بطاقة",
  "Paiement mixte": "دفع مختلط",
  "Montant reçu": "المبلغ المستلم",
  "Monnaie à rendre": "الباقي للإرجاع",
  "Facture": "الفاتورة",
  "Ticket de caisse": "وصل البيع",
  "Retour / Remboursement": "إرجاع / استرداد",
  "Rechercher une facture": "البحث عن فاتورة",
  "Raison du retour": "سبب الإرجاع",
  "Rembourser": "استرداد المبلغ",
  "Remettre en stock": "إعادة إلى المخزون",
  "Enregistrer le retour": "تسجيل الإرجاع",
  "Aucun retour enregistré.": "لا توجد عمليات إرجاع مسجلة.",
  "Mouvement de stock": "حركة مخزون",
  "Historique des mouvements": "سجل الحركات",
  "Ajustement de stock": "تسوية المخزون",
  "Transfert de stock": "تحويل المخزون",
  "Stock actuel": "المخزون الحالي",
  "Stock minimum": "الحد الأدنى للمخزون",
  "Enregistrer le mouvement": "حفظ الحركة",
  "Motif du mouvement": "سبب الحركة",
  "Aucun mouvement trouvé.": "لم يتم العثور على حركات.",
  "Référence produit": "مرجع المنتج",
  "Sélectionner": "اختيار",
  "Sélectionner une boutique": "اختر متجراً",
  "Ouvrir le menu": "فتح القائمة",
  "Fermer le menu": "إغلاق القائمة",
  "Fournisseurs tissu": "موردو الأقمشة",
  "Choisir un fournisseur": "اختر مورداً",
  "Fournisseurs confection": "موردو الخياطة",
  "Aucun / Interne": "لا يوجد / داخلي",
  "Enregistrer une production avec plusieurs modèles et tailles.": "حفظ إنتاج يضم عدة موديلات ومقاسات.",
  "Nom du tissu *": "اسم القماش *",
  "Quantité tissu (m) *": "كمية القماش (متر) *",
  "Prix par mètre (DA) *": "سعر المتر (دج) *",
  "Coût total confection (DA)": "إجمالي تكلفة الخياطة (دج)",
  "Nom du modèle *": "اسم الموديل *",
  "Couleur *": "اللون *",
  "Catégorie": "الفئة",
  "Homme": "رجال",
  "Femme": "نساء",
  "Enfant": "أطفال",
  "Unisexe": "للجنسين",
  "Tailles adultes": "مقاسات الكبار",
  "Tailles enfants": "مقاسات الأطفال",
  "Ajouter une taille": "إضافة مقاس",
  "Coût unitaire (DA)": "تكلفة الوحدة (دج)",
  "Prix de vente (DA)": "سعر البيع (دج)",
  "Total vente": "إجمالي المبيعات",
  "Total modèle": "إجمالي الموديل",
  "Coût des articles": "تكلفة المنتجات",
  "Coût global": "التكلفة الإجمالية",
  "Vente prévisionnelle": "المبيعات المتوقعة",
  "Bénéfice prévisionnel": "الربح المتوقع",
  "Historique des productions": "سجل الإنتاج",
  "Recherche par numéro, SKU, modèle, fournisseur, tissu ou couleur.": "بحث بالرقم أو SKU أو الموديل أو المورد أو القماش أو اللون.",
  "Rapport PDF": "تقرير PDF",
  "Aucune production trouvée": "لم يتم العثور على إنتاج",
  "Déjà intégré": "مدمج مسبقاً",
  "Rapport Atelier": "تقرير الورشة",
  "STYLEPRO MANAGER — ATELIER": "ستايل برو ماناجر — الورشة",
  "Modèles / SKU": "الموديلات / SKU",
  "Ventes": "المبيعات",
  "Rapport généré depuis les données enregistrées dans cette boutique.": "تم إنشاء التقرير من البيانات المسجلة في هذا المتجر.",
  "LOGISTIQUE & EXPÉDITION": "الخدمات اللوجستية والشحن",
  "Préparation des bons, suivi des sorties et gestion des retours.": "إعداد سندات التسليم ومتابعة الإخراج وإدارة المرتجعات.",
  "Nouveau bon": "سند جديد",
  "NOUVELLE EXPÉDITION": "شحنة جديدة",
  "Créer un bon de livraison": "إنشاء سند تسليم",
  "Destinataire *": "المستلم *",
  "Client enregistré": "زبون مسجل",
  "Saisie libre": "إدخال يدوي",
  "Articles à livrer": "المنتجات المطلوب توصيلها",
  "Article / variante": "المنتج / الخيار",
  "Source": "المصدر",
  "Prix unitaire (DA)": "سعر الوحدة (دج)",
  "Total ligne": "إجمالي السطر",
  "Ajouter une ligne": "إضافة سطر",
  "Total du bon": "إجمالي السند",
  "Le brouillon ne déduit pas le stock. La déduction intervient uniquement après confirmation de la sortie.": "المسودة لا تخصم من المخزون. يتم الخصم فقط بعد تأكيد عملية الإخراج.",
  "SUIVI OPÉRATIONNEL": "المتابعة التشغيلية",
  "Historique des bons": "سجل السندات",
  "Tous les statuts": "جميع الحالات",
  "Brouillons": "مسودات",
  "Confirmés": "مؤكدة",
  "Expédiés": "تم شحنها",
  "Retours partiels": "مرتجعات جزئية",
  "Retournés": "تم إرجاعها",
  "Échecs": "فشلت",
  "Du": "من",
  "Au": "إلى",
  "Aucun bon trouvé": "لم يتم العثور على سندات",
  "Modifiez les filtres ou créez un bon.": "غيّر عوامل التصفية أو أنشئ سنداً جديداً.",
  "N° bon": "رقم السند",
  "Contact": "جهة الاتصال",
  "Confirmer sortie": "تأكيد الإخراج",
  "DOCUMENT DE LIVRAISON": "وثيقة التوصيل",
  "Chargement du détail…": "جارٍ تحميل التفاصيل…",
  "SKU / Variante": "SKU / الخيار",
  "Prix unit.": "سعر الوحدة",
  "Sortie / Retour": "إخراج / إرجاع",
  "État": "الحالة",
  "Neuf / revendable": "جديد / صالح للبيع",
  "Destination": "الوجهة",
  "Position (facultatif)": "الموقع (اختياري)",
  "Sans position précise": "دون موقع محدد",
  "Enregistré sans réintégration dans le stock vendable.": "تم التسجيل دون إعادة الإدراج في المخزون القابل للبيع.",
  "Observations": "ملاحظات",
  "Imprimer A4 / 80 mm": "طباعة A4 / 80 مم",
  "PU": "سعر الوحدة",
  "Signature du destinataire : __________________________": "توقيع المستلم: __________________________",
  "Article": "المنتج",
  "Tissu": "القماش",
  "N°": "رقم",
  "Qté": "الكمية",

  "Gestion des achats": "إدارة المشتريات",
  "Suivi des commandes fournisseurs et des réceptions.": "متابعة طلبات الموردين وعمليات الاستلام.",
  "Nouvelle commande": "طلب جديد",
  "Créer une commande": "إنشاء طلب",
  "Commande fournisseur": "طلب شراء من المورد",
  "Commandes d’achat": "طلبات الشراء",
  "Rechercher une commande…": "ابحث عن طلب…",
  "Aucune commande trouvée.": "لم يتم العثور على طلبات.",
  "Fournisseur": "المورد",
  "Date de commande": "تاريخ الطلب",
  "Date prévue": "التاريخ المتوقع",
  "Date de réception": "تاريخ الاستلام",
  "Facture fournisseur": "فاتورة المورد",
  "Numéro de facture": "رقم الفاتورة",
  "Date de facture": "تاريخ الفاتورة",
  "Date d’échéance": "تاريخ الاستحقاق",
  "Emplacement de destination": "موقع التخزين المستهدف",
  "Produit / Variante": "المنتج / الخيار",
  "Quantité commandée": "الكمية المطلوبة",
  "Quantité reçue": "الكمية المستلمة",
  "Coût unitaire": "تكلفة الوحدة",
  "Remise": "التخفيض",
  "Total commande": "إجمالي الطلب",
  "Enregistrer la commande": "حفظ الطلب",
  "Confirmer la réception": "تأكيد الاستلام",
  "Réception partielle": "استلام جزئي",
  "Réception complète": "استلام كامل",
  "En attente": "قيد الانتظار",
  "Reçue": "تم الاستلام",
  "Annulée": "ملغاة",
  "Gestion des dépenses": "إدارة المصاريف",
  "Suivi des sorties d’argent de la boutique.": "متابعة مصاريف المتجر.",
  "Nouvelle dépense": "مصروف جديد",
  "Type de dépense": "نوع المصروف",
  "Retrait de caisse": "سحب من الصندوق",
  "Salaire / avance": "راتب / تسبيق",
  "Livraison / transport": "التوصيل / النقل",
  "Dépense de l’entreprise": "مصروف المؤسسة",
  "Autre dépense": "مصروف آخر",
  "Source de paiement": "مصدر الدفع",
  "Caisse boutique": "صندوق المتجر",
  "Banque": "البنك",
  "Autre source": "مصدر آخر",
  "Bénéficiaire": "المستفيد",
  "Enregistrer la dépense": "حفظ المصروف",
  "Aucune dépense enregistrée.": "لا توجد مصاريف مسجلة.",
  "Description": "الوصف",
  "Date de dépense": "تاريخ المصروف",
  "Tableau financier": "لوحة المؤشرات المالية",
  "Vue financière": "النظرة المالية",
  "Chiffre d’affaires net": "صافي رقم الأعمال",
  "Ventes brutes": "المبيعات الإجمالية",
  "Retours": "المرتجعات",
  "Achats": "المشتريات",
  "Résultat net": "النتيجة الصافية",
  "Trésorerie": "الخزينة",
  "Solde de caisse": "رصيد الصندوق",
  "Écart de caisse": "فرق الصندوق",
  "Espèces attendues": "النقد المتوقع",
  "Espèces comptées": "النقد المعدود",
  "Ouverture de caisse": "فتح الصندوق",
  "Fermeture de caisse": "إغلاق الصندوق",
  "Ouvrir la caisse": "فتح الصندوق",
  "Fermer la caisse": "إغلاق الصندوق",
  "Fond de caisse": "رصيد افتتاحي",
  "Montant compté": "المبلغ المعدود",
  "Valider la clôture": "تأكيد الإغلاق",
  "Session de caisse": "جلسة الصندوق",
  "Session ouverte": "جلسة مفتوحة",
  "Session fermée": "جلسة مغلقة",
  "Historique des sessions": "سجل جلسات الصندوق",
  "Aucune session trouvée.": "لم يتم العثور على جلسات.",
  "Analyse du stock": "تحليل المخزون",
  "État du stock": "حالة المخزون",
  "Stock faible": "مخزون منخفض",
  "Rupture de stock": "نفاد المخزون",
  "Valeur du stock": "قيمة المخزون",
  "Rotation du stock": "دوران المخزون",
  "Articles les plus vendus": "المنتجات الأكثر مبيعاً",
  "Articles à réapprovisionner": "منتجات تحتاج إلى إعادة التزويد",
  "Scanner un code-barres": "مسح الباركود",
  "Quantité théorique": "الكمية النظرية",
  "Quantité comptée": "الكمية المحصاة",
  "Écart": "الفرق",
  "Valider l’inventaire": "تأكيد الجرد",
  "Commandes Web": "طلبات الموقع",
  "Gestion des commandes Web": "إدارة طلبات الموقع",
  "Nouvelle": "جديد",
  "Confirmée": "مؤكد",
  "En préparation": "قيد التحضير",
  "Terminée": "مكتملة",
  "Voir la livraison": "عرض التوصيل",
  "Créer la livraison": "إنشاء التوصيل",
  "Frais de livraison": "مصاريف التوصيل",
  "Total à payer": "المبلغ الإجمالي للدفع",
  "Total produits": "إجمالي المنتجات",
  "Nombre de commandes": "عدد الطلبات",
  "Rapports d’activité": "تقارير النشاط",
  "Rapport des ventes": "تقرير المبيعات",
  "Rapport des dépenses": "تقرير المصاريف",
  "Rapport des retours": "تقرير المرتجعات",
  "Filtrer": "تصفية",
  "Appliquer les filtres": "تطبيق عوامل التصفية",
  "Exporter le rapport": "تصدير التقرير",
  "Imprimer le rapport": "طباعة التقرير",
  "Chargement des données…": "جارٍ تحميل البيانات…",
  "Erreur lors du chargement.": "حدث خطأ أثناء التحميل.",
  "Réessayer": "إعادة المحاولة",
  "Enregistrer les modifications": "حفظ التعديلات",
  "Annuler": "إلغاء",
  "Tout": "الكل",
  "Total": "الإجمالي",
  "Actions": "الإجراءات",
  "Détails": "التفاصيل",
  "Rechercher…": "بحث…",
  "Aucun résultat.": "لا توجد نتائج.",
  "GESTION QUOTIDIENNE": "التسيير اليومي",
  "Caisse & clôture": "الصندوق والإغلاق",
  "Suivez le fond de caisse, sécurisez les encaissements et contrôlez les écarts.": "تابع رصيد الصندوق وأمّن المقبوضات وراقب الفروقات.",
  "Vérification de votre session…": "جارٍ التحقق من جلستك…",
  "SESSION ACTIVE": "الجلسة نشطة",
  "Fond de caisse initial": "رصيد الصندوق الافتتاحي",
  "Montant remis au caissier à l’ouverture": "المبلغ المسلّم لأمين الصندوق عند الفتح",
  "Clôturer la session": "إغلاق الجلسة",
  "Comptez physiquement les billets et les pièces avant validation.": "احسب الأوراق النقدية والقطع النقدية فعلياً قبل التأكيد.",
  "Montant réellement compté": "المبلغ المحسوب فعلياً",
  "Note de clôture": "ملاحظة الإغلاق",
  "FACULTATIF": "اختياري",
  "Aucune session ouverte": "لا توجد جلسة مفتوحة",
  "Ouvrez la caisse avant de commencer les ventes.": "افتح الصندوق قبل بدء عمليات البيع.",
  "FERMÉE": "مغلقة",
  "Enregistrez le montant de départ remis au caissier.": "سجّل مبلغ البداية المسلّم لأمين الصندوق.",
  "Note / personne ayant remis la caisse": "ملاحظة / الشخص الذي سلّم الصندوق",
  "RAPPORT DE SESSION": "تقرير الجلسة",
  "Dernière clôture": "آخر إغلاق",
  "Aperçu / Imprimer": "معاينة / طباعة",
  "Fond initial": "الرصيد الافتتاحي",
  "Ventes espèces": "المبيعات نقداً",
  "Dépenses caisse": "مصاريف الصندوق",
  "Remboursements espèces": "المبالغ المستردة نقداً",
  "Solde théorique": "الرصيد النظري",
  "Performance commerciale estimée": "الأداء التجاري التقديري",
  "Ventes totales (espèces + carte)": "إجمالي المبيعات (نقداً + بطاقة)",
  "Retours produits": "مرتجعات المنتجات",
  "Coût des articles vendus": "تكلفة المنتجات المباعة",
  "Marge brute estimée": "الهامش الإجمالي التقديري",
  "Total des dépenses": "إجمالي المصاريف",
  "Bénéfice net estimé": "صافي الربح التقديري",
  "TRAÇABILITÉ": "قابلية التتبع",
  "10 dernières sessions": "آخر 10 جلسات",
  "Ouverture": "الفتح",
  "Clôture": "الإغلاق",
  "Compté": "المحسوب",
  "Aucune session enregistrée pour le moment.": "لا توجد جلسات مسجلة حالياً.",
  "Sorties de caisse": "السحوبات من الصندوق",
  "Salaires & avances": "الرواتب والتسبيقات",
  "Période :": "الفترة:",
  "Nombre d’opérations :": "عدد العمليات:",
  "Aucune dépense pour cette période.": "لا توجد مصاريف خلال هذه الفترة.",
  "FINANCE & TRÉSORERIE": "المالية والخزينة",
  "Dépenses & sorties de caisse": "المصاريف والسحوبات من الصندوق",
  "Suivez les retraits, salaires, frais de livraison et dépenses générales de la boutique.": "تابع السحوبات والرواتب ومصاريف التوصيل والمصاريف العامة للمتجر.",
  "Total des sorties": "إجمالي المصروفات",
  "Payées depuis la caisse boutique": "المدفوعة من صندوق المتجر",
  "Rémunération du personnel": "أجور الموظفين",
  "Frais logistiques": "المصاريف اللوجستية",
  "Enregistrer une sortie": "تسجيل مصروف",
  "Chaque opération est rattachée à cette boutique et à l’utilisateur connecté.": "كل عملية مرتبطة بهذا المتجر والمستخدم المتصل.",
  "Type d’opération": "نوع العملية",
  "Source des fonds": "مصدر الأموال",
  "Bénéficiaire / employé": "المستفيد / الموظف",
  "Toutes les dates": "كل التواريخ",
  "Export CSV": "تصدير CSV",
  "PILOTAGE FINANCIER": "الإدارة المالية",
  "Situation financière": "الوضعية المالية",
  "3 derniers mois": "آخر 3 أشهر",
  "12 derniers mois": "آخر 12 شهراً",
  "Dépenses enregistrées": "المصاريف المسجلة",
  "CA moins dépenses saisies": "رقم الأعمال ناقص المصاريف المسجلة",
  "Évolution du chiffre d’affaires": "تطور رقم الأعمال",
  "Ventes finalisées sur la période": "المبيعات المكتملة خلال الفترة",
  "Répartition des paiements": "توزيع المدفوعات",
  "Paiements confirmés enregistrés": "المدفوعات المؤكدة والمسجلة",
  "Espèces / mixte": "نقداً / مختلط",
  "Carte / autres": "بطاقة / أخرى",
  "Total paiements": "إجمالي المدفوعات",
  "Les modes sont repris tels qu’enregistrés dans les paiements du point de vente.": "تُعرض طرق الدفع كما سُجلت في عمليات البيع.",
  "Dépenses par catégorie": "المصاريف حسب الفئة",
  "Sur la période sélectionnée": "خلال الفترة المحددة",
  "Dernières clôtures de caisse": "آخر عمليات إغلاق الصندوق",
  "Rapprochement du montant théorique et compté": "مطابقة المبلغ النظري مع المبلغ المحسوب",
  "Aucune session sur cette période.": "لا توجد جلسات خلال هذه الفترة.",
  "Dernières dépenses": "آخر المصاريف",
  "Historique financier de la boutique": "السجل المالي للمتجر",
  "Montant des achats": "مبلغ المشتريات",
  "Montant total des bons": "إجمالي قيمة الطلبات",
  "Nouveau bon de commande": "طلب شراء جديد",
  "Date commande": "تاريخ الطلب",
  "Livraison prévue": "التسليم المتوقع",
  "N° facture fournisseur (facultatif)": "رقم فاتورة المورد (اختياري)",
  "Date facture": "تاريخ الفاتورة",
  "Emplacement réception": "موقع الاستلام",
  "Nom du fournisseur": "اسم المورد",
  "Ajouter fournisseur": "إضافة مورد",
  "Articles commandés": "المنتجات المطلوبة",
  "Choisir un article": "اختر منتجاً",
  "Notes / informations complémentaires": "ملاحظات / معلومات إضافية",
  "En retard": "متأخر",
  "Commandée": "تم الطلب",
  "Partiellement reçue": "تم الاستلام جزئياً",
  "Réceptionnée": "تم الاستلام",
  "Bon": "الطلب",
  "Réception": "استلام",
  "Historique des réceptions": "سجل الاستلامات",
  "Chargement de l'historique…": "جارٍ تحميل السجل…",
  "Aucune réception enregistrée.": "لا توجد عمليات استلام مسجلة.",
  "Aucun bon de commande trouvé.": "لم يتم العثور على طلبات شراء.",
  "Réception marchandises": "استلام البضائع",
  "Emplacement de réception": "موقع استلام البضائع",
  "PILOTAGE INTELLIGENT": "إدارة ذكية",
  "Analyse & contrôle du stock": "تحليل ومراقبة المخزون",
  "Alertes, réapprovisionnement, inventaire par code-barres et rotation des articles.": "تنبيهات وإعادة تزويد وجرد بالباركود ومتابعة دوران المنتجات.",
  "Références sous seuil": "منتجات دون الحد الأدنى",
  "Ruptures et stocks faibles": "نفاد المخزون والمخزون المنخفض",
  "À réapprovisionner": "بحاجة إلى إعادة التزويد",
  "Basé sur 14 jours de couverture": "بناءً على تغطية 14 يوماً",
  "Unités dormantes": "منتجات راكدة",
  "Sans vente depuis 60 jours": "دون مبيعات منذ 60 يوماً",
  "Meilleures ventes": "الأكثر مبيعاً",
  "Références vendues sur 90 jours": "المنتجات المباعة خلال 90 يوماً",
  "Alertes de stock minimum": "تنبيهات الحد الأدنى للمخزون",
  "Aucune alerte : les niveaux sont suffisants.": "لا توجد تنبيهات: مستويات المخزون كافية.",
  "Suggestions de réapprovisionnement": "اقتراحات إعادة التزويد",
  "Aucun réapprovisionnement suggéré.": "لا توجد اقتراحات لإعادة التزويد.",
  "Aucune vente sur la période analysée.": "لا توجد مبيعات خلال الفترة المحللة.",
  "Articles dormants": "المنتجات الراكدة",
  "Aucun article dormant avec stock disponible.": "لا توجد منتجات راكدة متوفرة في المخزون.",
  "Inventaire par scan code-barres": "الجرد عبر مسح الباركود",
  "Scanner / saisir le code-barres": "امسح / أدخل الباركود",
  "Identifier": "تحديد",
  "Quantité physique comptée": "الكمية الفعلية المحصاة",
  "Stock théorique :": "المخزون النظري:",
  "Chargement des données de stock et des ventes…": "جارٍ تحميل بيانات المخزون والمبيعات…",
  "Commandes affichées": "الطلبات المعروضة",
  "Aucune commande dans ce filtre.": "لا توجد طلبات ضمن هذا التصفية.",
  "Commandes reçues avec les coordonnées et l’adresse de livraison.": "الطلبات المستلمة مع بيانات الاتصال وعنوان التوصيل.",
  "Total commandes": "إجمالي الطلبات",
  "À traiter": "قيد المعالجة",
  "Terminées": "مكتملة",
  "Suivi des commandes": "متابعة الطلبات",
  "Aucune commande pour le moment": "لا توجد طلبات حالياً",
  "Les commandes du site apparaîtront ici.": "ستظهر طلبات الموقع هنا.",
  "Vente nette": "صافي المبيعات",
  "Solde indicatif après dépenses": "الرصيد التقديري بعد المصاريف",
  "Journal des opérations": "سجل العمليات",
  "Aucune opération pour cette période.": "لا توجد عمليات خلال هذه الفترة.",
  "Alertes de stock": "تنبيهات المخزون",
  "Manque": "النقص",
  "Aucune alerte de stock chargée.": "لم يتم تحميل تنبيهات المخزون.",
  "Rapports & réapprovisionnement": "التقارير وإعادة التزويد",
  "Analysez une journée ou une période personnalisée, puis exportez les résultats.": "حلّل يوماً أو فترة مخصصة، ثم صدّر النتائج.",
  "Aujourd'hui": "اليوم",
  "7 jours": "7 أيام",
  "30 jours": "30 يوماً",
  "PDF / Imprimer": "PDF / طباعة",
  "La date de début doit être antérieure ou égale à la date de fin.": "يجب أن يكون تاريخ البداية قبل تاريخ النهاية أو مساوياً له.",
  "Ventes nettes": "صافي المبيعات",
  "Après déduction des retours": "بعد خصم المرتجعات",
  "Solde indicatif": "الرصيد التقديري",
  "Hors comptage physique de caisse": "باستثناء العد الفعلي للصندوق",
  "Évolution de l'activité": "تطور النشاط",
  "Aucune opération sur la période sélectionnée.": "لا توجد عمليات خلال الفترة المحددة.",
  "Proposition de réapprovisionnement": "اقتراح إعادة التزويد",
  "Aucun article sous son seuil minimum.": "لا توجد منتجات دون الحد الأدنى للمخزون.",
  "Qté pour atteindre le seuil": "الكمية اللازمة للوصول إلى الحد الأدنى",
  "Client :": "الزبون:",
  "Téléphone :": "الهاتف:",
  "Date :": "التاريخ:",
  "Adresse :": "العنوان:",
  "Note client :": "ملاحظة الزبون:",
  "BL créé · Voir Livraisons": "تم إنشاء سند التسليم · عرض التوصيلات",
}

// Merge the extended Arabic vocabulary separately so overlapping labels remain valid TypeScript.
Object.assign(UI_TRANSLATIONS, {
  "Mobile Boutique": "متجري عبر الهاتف",
  "ESPACE OPÉRATIONNEL": "مساحة العمل",
  "STYLEPRO · MOBILE": "ستايل برو · الهاتف",
  "Ma boutique,": "متجري،",
  "en un seul espace.": "في مساحة واحدة.",
  "Tout piloter, simplement.": "تحكم في كل شيء بسهولة.",
  "VOTRE ESPACE DE TRAVAIL": "مساحة عملك",
  "Les modules auxquels votre compte est autorisé.": "الوحدات المسموح بها لحسابك.",
  "Scanner & ouvrir la caisse": "امسح وافتح الصندوق",
  "Ventes aujourd'hui": "مبيعات اليوم",
  "Ventes du mois": "مبيعات الشهر",
  "Articles au catalogue": "المنتجات في الكتالوج",
  "Unités en stock boutique": "الوحدات في مخزون المتجر",
  "Accès rapide selon votre rôle et vos autorisations": "وصول سريع حسب دورك وصلاحياتك",
  "Caisse & ventes": "الصندوق والمبيعات",
  "Catalogue": "الكتالوج",
  "Stock": "المخزون",
  "Clients": "الزبائن",
  "Retours": "المرتجعات",
  "Livraisons": "التوصيلات",
  "Commandes web": "طلبات الويب",
  "Achats": "المشتريات",
  "Dépenses": "المصاريف",
  "Atelier & production": "الورشة والإنتاج",
  "Promotions": "العروض",
  "QR & étiquettes": "رموز QR والملصقات",
  "Situation financière": "الوضعية المالية",
  "Statistiques": "الإحصائيات",
  "Le scan utilise le scanner intégré à la caisse. Les opérations restent enregistrées dans les modules d'origine.": "يستخدم المسح الماسح المدمج في الصندوق. تبقى العمليات محفوظة في وحداتها الأصلية.",
  "Tableau de bord": "لوحة التحكم", "Articles": "المنتجات",
  "Gestion des ventes": "إدارة المبيعات", "Gestion des achats": "إدارة المشتريات",
  "Gestion des dépenses": "إدارة المصاريف", "Gestion financière": "الإدارة المالية",
  "Gestion des clients": "إدارة الزبائن", "Gestion des fournisseurs": "إدارة الموردين",
  "Gestion des stocks": "إدارة المخزون", "Mouvements de stock": "حركات المخزون",
  "Historique": "السجل", "Historique des ventes": "سجل المبيعات",
  "Historique des achats": "سجل المشتريات", "Historique des mouvements": "سجل الحركات",
  "Nouvelle vente": "عملية بيع جديدة", "Nouvel achat": "عملية شراء جديدة",
  "Nouvelle dépense": "مصروف جديد", "Nouveau client": "زبون جديد",
  "Nouveau fournisseur": "مورد جديد", "Nouvel article": "منتج جديد",
  "Ajouter un article": "إضافة منتج", "Ajouter un client": "إضافة زبون",
  "Ajouter un fournisseur": "إضافة مورد", "Ajouter une dépense": "إضافة مصروف",
  "Enregistrer les modifications": "حفظ التعديلات", "Confirmer": "تأكيد",
  "Confirmer la suppression": "تأكيد الحذف", "Êtes-vous sûr ?": "هل أنت متأكد؟",
  "Aucune donnée disponible": "لا توجد بيانات متاحة", "Aucun résultat trouvé": "لم يتم العثور على نتائج",
  "Chargement des données…": "جارٍ تحميل البيانات…", "Veuillez patienter…": "يرجى الانتظار…",
  "Actions": "الإجراءات", "Action": "الإجراء", "Détails": "التفاصيل",
  "Montant": "المبلغ", "Sous-total": "المجموع الفرعي", "Remise": "التخفيض",
  "TVA": "الضريبة على القيمة المضافة", "Bénéfice": "الربح", "Bénéfice net": "صافي الربح",
  "Coût": "التكلفة", "Coût total": "التكلفة الإجمالية", "Prix de vente": "سعر البيع",
  "Prix d’achat": "سعر الشراء", "Prix unitaire": "سعر الوحدة",
  "Quantité disponible": "الكمية المتاحة", "Quantité vendue": "الكمية المباعة",
  "Quantité restante": "الكمية المتبقية", "Stock actuel": "المخزون الحالي",
  "Stock minimum": "الحد الأدنى للمخزون", "En stock": "متوفر في المخزون",
  "En rupture": "نفد المخزون", "Faible stock": "مخزون منخفض",
  "En attente": "قيد الانتظار", "En cours": "قيد التنفيذ", "Terminé": "مكتمل",
  "Annulé": "ملغى", "Payé": "مدفوع", "Non payé": "غير مدفوع",
  "Partiellement payé": "مدفوع جزئياً", "Ouvert": "مفتوح", "Fermé": "مغلق",
  "Actif": "نشط", "Inactif": "غير نشط", "Oui": "نعم", "Non": "لا",
  "Nom du produit": "اسم المنتج", "Nom de l’article": "اسم المنتج",
  "Nom du client": "اسم الزبون", "Nom du fournisseur": "اسم المورد",
  "Téléphone": "الهاتف", "E-mail": "البريد الإلكتروني", "Adresse": "العنوان",
  "Ville": "المدينة", "Wilaya": "الولاية", "Code postal": "الرمز البريدي",
  "Catégorie": "الفئة", "Marque": "العلامة التجارية", "Taille": "المقاس",
  "Couleur": "اللون", "Référence": "المرجع", "Entrepôt": "المستودع",
  "Emplacement": "الموقع", "Utilisateur": "المستخدم", "Rôle": "الدور",
  "Date de début": "تاريخ البداية", "Date de fin": "تاريخ النهاية",
  "Période": "الفترة", "Aujourd’hui": "اليوم", "Cette semaine": "هذا الأسبوع",
  "Ce mois": "هذا الشهر", "Filtrer": "تصفية", "Réinitialiser": "إعادة ضبط",
  "Exporter": "تصدير", "Exporter Excel": "تصدير Excel", "Télécharger": "تحميل",
  "Imprimer": "طباعة", "Actualiser": "تحديث", "Voir tout": "عرض الكل",
  "Voir les détails": "عرض التفاصيل", "Sélectionner": "تحديد",
  "Sélectionner tout": "تحديد الكل", "Aucun élément sélectionné": "لم يتم تحديد أي عنصر",
  "Paramètres généraux": "الإعدادات العامة", "Apparence": "المظهر",
  "Personnalisation": "التخصيص", "Langue de l’application": "لغة التطبيق",
  "Français": "الفرنسية", "Arabe": "العربية", "Mode clair": "الوضع الفاتح",
  "Mode sombre": "الوضع الداكن", "Notifications": "الإشعارات",
  "Centre d’aide": "مركز المساعدة", "Besoin d’aide ?": "هل تحتاج إلى مساعدة؟",
  "Fermer": "إغلاق", "Retour": "رجوع", "Suivant": "التالي", "Précédent": "السابق",
  "Page": "صفحة", "sur": "من", "Résultats": "النتائج",
})


Object.assign(UI_TRANSLATIONS, {
  "Votre boutique.": "متجرك.",
  "Votre réussite.": "نجاحك.",
  "Gérez vos articles, votre stock et vos ventes depuis un espace professionnel conçu pour simplifier votre quotidien.": "أدر منتجاتك ومخزونك ومبيعاتك من مساحة احترافية مصممة لتسهيل عملك اليومي.",
  "Stock centralisé": "مخزون مركزي",
  "Articles, tailles et couleurs": "المنتجات والمقاسات والألوان",
  "Suivi commercial": "متابعة النشاط التجاري",
  "Indicateurs et performance": "المؤشرات والأداء",
  "Accès sécurisé": "دخول آمن",
  "Authentification Supabase": "مصادقة آمنة عبر Supabase",
  "ÉDITION BOUTIQUE": "نسخة المتجر",
  "ESPACE PRIVÉ": "مساحة خاصة",
  "Bon retour parmi nous": "مرحباً بعودتك",
  "Mot de passe oublié ?": "هل نسيت كلمة المرور؟",
  "Créer un nouveau mot de passe": "إنشاء كلمة مرور جديدة",
  "Connectez-vous pour accéder à votre espace de gestion.": "سجّل الدخول للوصول إلى مساحة التسيير الخاصة بك.",
  "Saisissez votre adresse e-mail pour recevoir un lien sécurisé.": "أدخل بريدك الإلكتروني لاستلام رابط آمن.",
  "Choisissez un nouveau mot de passe pour votre compte.": "اختر كلمة مرور جديدة لحسابك.",
  "Adresse e-mail": "البريد الإلكتروني",
  "Nouveau mot de passe": "كلمة المرور الجديدة",
  "Mot de passe": "كلمة المرور",
  "Se connecter": "تسجيل الدخول",
  "Connexion": "تسجيل الدخول",
  "Retour à la connexion": "العودة إلى تسجيل الدخول",
  "Connexion sécurisée par Supabase": "اتصال آمن بواسطة Supabase",
  "GESTION COMMERCIALE": "إدارة تجارية",
  "FASHION RETAIL MANAGEMENT": "إدارة متاجر الأزياء",
  "VOTRE ESPACE": "مساحتك",
  "GÉNÉRAL": "عام",
  "BOUTIQUE": "المتجر",
  "ANALYSE": "التحليلات",
  "Compte connecté": "الحساب المتصل",
  "Préparation de votre espace…": "جارٍ تحضير مساحتك…",
  "Système opérationnel": "النظام يعمل بشكل طبيعي",
  "Opérationnel": "يعمل بشكل طبيعي",
  "Langue": "اللغة",
  "Français": "الفرنسية",
  "العربية": "العربية",
  "Recherche": "بحث",
  "Rechercher": "ابحث",
  "Rechercher…": "بحث…",
  "Rechercher par nom ou référence…": "ابحث بالاسم أو المرجع…",
  "Nom complet": "الاسم الكامل",
  "Nom": "الاسم",
  "Prénom": "الاسم الشخصي",
  "Adresse": "العنوان",
  "Téléphone": "الهاتف",
  "E-mail": "البريد الإلكتروني",
  "Rôle": "الدور",
  "Statut": "الحالة",
  "Utilisateur": "المستخدم",
  "Utilisateurs": "المستخدمون",
  "Équipe": "الفريق",
  "Employés": "الموظفون",
  "Administrateur": "مسؤول",
  "Manager": "مدير",
  "Vendeur": "بائع",
  "Caissier": "أمين الصندوق",
  "Superviseur": "مشرف",
  "Gestionnaire de stock": "مسؤول المخزون",
  "Autorisations": "الصلاحيات",
  "Permissions": "الأذونات",
  "Accès refusé": "تم رفض الوصول",
  "Vous n’avez pas l’autorisation d’effectuer cette action.": "ليس لديك صلاحية لتنفيذ هذا الإجراء.",
  "Ajouter un utilisateur": "إضافة مستخدم",
  "Créer un compte": "إنشاء حساب",
  "Modifier le compte": "تعديل الحساب",
  "Supprimer le compte": "حذف الحساب",
  "Activer le compte": "تفعيل الحساب",
  "Désactiver le compte": "تعطيل الحساب",
  "Enregistrer": "حفظ",
  "Enregistrer les modifications": "حفظ التعديلات",
  "Annuler": "إلغاء",
  "Fermer": "إغلاق",
  "Retour": "رجوع",
  "Continuer": "متابعة",
  "Confirmer": "تأكيد",
  "Valider": "اعتماد",
  "Ajouter": "إضافة",
  "Modifier": "تعديل",
  "Supprimer": "حذف",
  "Afficher": "عرض",
  "Masquer": "إخفاء",
  "Activer": "تفعيل",
  "Désactiver": "تعطيل",
  "Actualiser": "تحديث",
  "Exporter": "تصدير",
  "Télécharger": "تحميل",
  "Imprimer": "طباعة",
  "Actions": "الإجراءات",
  "Détails": "التفاصيل",
  "Historique": "السجل",
  "Aucun résultat": "لا توجد نتائج",
  "Aucun résultat trouvé.": "لم يتم العثور على نتائج.",
  "Aucune donnée disponible": "لا توجد بيانات متاحة",
  "Chargement…": "جارٍ التحميل…",
  "Veuillez patienter…": "يرجى الانتظار…",
  "Erreur": "خطأ",
  "Succès": "نجاح",
  "Attention": "تنبيه",
  "Informations": "معلومات",
  "Date": "التاريخ",
  "Date de début": "تاريخ البداية",
  "Date de fin": "تاريخ النهاية",
  "Période": "الفترة",
  "Aujourd’hui": "اليوم",
  "Cette semaine": "هذا الأسبوع",
  "Ce mois": "هذا الشهر",
  "Cette année": "هذه السنة",
  "Total": "الإجمالي",
  "Sous-total": "المجموع الفرعي",
  "Montant": "المبلغ",
  "Quantité": "الكمية",
  "Prix": "السعر",
  "Prix unitaire": "سعر الوحدة",
  "Prix de vente": "سعر البيع",
  "Prix d’achat": "سعر الشراء",
  "Coût total": "التكلفة الإجمالية",
  "Remise": "التخفيض",
  "Bénéfice": "الربح",
  "Marge": "الهامش",
  "Chiffre d’affaires": "رقم الأعمال",
  "Ventes du jour": "مبيعات اليوم",
  "Nombre de ventes": "عدد المبيعات",
  "Articles": "المنتجات",
  "Catalogue articles": "كتالوج المنتجات",
  "Gestion des articles": "إدارة المنتجات",
  "Nouvel article": "منتج جديد",
  "Nom du produit": "اسم المنتج",
  "Catégorie": "الفئة",
  "Marque": "العلامة التجارية",
  "Référence": "المرجع",
  "Code-barres": "الباركود",
  "Code QR": "رمز QR",
  "Taille": "المقاس",
  "Couleur": "اللون",
  "Stock actuel": "المخزون الحالي",
  "Stock minimum": "الحد الأدنى للمخزون",
  "En stock": "متوفر في المخزون",
  "Stock faible": "مخزون منخفض",
  "Rupture de stock": "نفاد المخزون",
  "Clients": "الزبائن",
  "Nouveau client": "زبون جديد",
  "Gestion des clients": "إدارة الزبائن",
  "Fournisseurs": "الموردون",
  "Nouveau fournisseur": "مورد جديد",
  "Gestion des fournisseurs": "إدارة الموردين",
  "Achats": "المشتريات",
  "Nouvelle commande": "طلب جديد",
  "Commandes d’achat": "طلبات الشراء",
  "Ventes": "المبيعات",
  "Nouvelle vente": "عملية بيع جديدة",
  "Valider la vente": "تأكيد البيع",
  "Caisse": "الصندوق",
  "Caisse & clôture": "الصندوق والإغلاق",
  "Ouvrir la caisse": "فتح الصندوق",
  "Fermer la caisse": "إغلاق الصندوق",
  "Fond de caisse": "رصيد افتتاحي",
  "Paiement": "الدفع",
  "Espèces": "نقداً",
  "Carte": "بطاقة",
  "Paiement mixte": "دفع مختلط",
  "Ticket de caisse": "وصل البيع",
  "Retours": "المرتجعات",
  "Remboursement": "استرداد",
  "Livraisons": "التوصيلات",
  "Commandes Web": "طلبات الموقع",
  "Atelier / Production": "الورشة / الإنتاج",
  "Promotions": "العروض",
  "Étiquettes QR / Code-barres": "ملصقات QR والباركود",
  "Statistiques": "الإحصائيات",
  "Rapports": "التقارير",
  "Paramètres": "الإعدادات",
  "Paramètres généraux": "الإعدادات العامة",
  "Apparence": "المظهر",
  "Personnalisation": "التخصيص",
  "Thème": "السمة",
  "Mode clair": "الوضع الفاتح",
  "Mode sombre": "الوضع الداكن",
  "Automatique": "تلقائي",
  "Couleur principale": "اللون الرئيسي",
  "Notifications": "الإشعارات",
  "Centre d’aide": "مركز المساعدة",
  "Besoin d’aide ?": "هل تحتاج إلى مساعدة؟",
  "Votre gestion, simplifiée.": "تسييرك أصبح أسهل.",
  "Scanner un code-barres": "مسح الباركود",
  "Scanner / saisir le code-barres": "امسح / أدخل الباركود",
  "Ajouter au panier": "إضافة إلى السلة",
  "Vider le panier": "إفراغ السلة",
  "Mon panier": "سلتي",
  "Panier": "السلة",
  "Valider la commande": "تأكيد الطلب",
  "Envoyer ma demande": "إرسال طلبي",
  "Votre nom": "اسمك",
  "Nom et prénom": "الاسم واللقب",
  "Wilaya de livraison": "ولاية التوصيل",
  "Choisir une wilaya": "اختر الولاية",
  "Adresse de livraison": "عنوان التوصيل",
  "Total avec livraison": "الإجمالي مع التوصيل",
  "Tous droits réservés.": "جميع الحقوق محفوظة.",
})

function translateArabicText(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return value
  const translated = UI_TRANSLATIONS[trimmed] ?? EXTRA_AR_TRANSLATIONS[trimmed] ?? MODULE_AR_TRANSLATIONS[trimmed]
  return translated ? value.replace(trimmed, translated) : value
}

// These maps must survive language changes so French source strings can be restored.
const translationOriginalText = new WeakMap<Text, string>()
const translationAppliedText = new WeakMap<Text, string>()
const translationOriginalAttributes = new WeakMap<Element, Map<string, string>>()
const translationAppliedAttributes = new WeakMap<Element, Map<string, string>>()

const STOCK_LOCATIONS = {
  boutique: '5f2ccda1-58c1-4282-997b-309698834ad7',
  reserve: 'd67f391c-a873-4b56-a8db-0e709117eae6'
} as const

const AUDIENCE_LABELS: Record<string, string> = { women: 'Femme', men: 'Homme', unisex: 'Mixte', children: 'Enfant' }

// v2: the old key always stored "beige" by default although the interface was green.
const ACCENT_KEY = 'stylepro-accent-v2'

const APP_MODULE_FOR_VIEW: Record<string, string> = {
  dashboard: 'dashboard', catalogue: 'catalogue', atelier: 'atelier', livraisons: 'deliveries',
  stock: 'stock', sales: 'sales', webOrders: 'web_orders', returns: 'returns', customers: 'clients',
  statistics: 'dashboard', labels: 'labels', promotions: 'promotions', expenses: 'expenses', financial: 'expenses', purchases: 'purchases', settings: 'settings',
}

export default function App() {
  const [language, setLanguage] = useState<AppLanguage>(() => (localStorage.getItem('stylepro-language') as AppLanguage) || 'fr')
  const [printSize, setPrintSize] = useState<'system' | '80mm'>(() => localStorage.getItem('stylepro-print-size') === '80mm' ? '80mm' : 'system')
  useEffect(() => {
    localStorage.setItem('stylepro-print-size', printSize)
    document.documentElement.dataset.printSize = printSize
  }, [printSize])
  useEffect(() => {
    localStorage.setItem('stylepro-language', language)
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
    document.documentElement.dataset.language = language

    // Keep the original French strings so changing back from Arabic restores
    // the interface instead of trying to translate already-translated text.
    const originalText = translationOriginalText
    const appliedText = translationAppliedText
    const originalAttributes = translationOriginalAttributes
    const appliedAttributes = translationAppliedAttributes
    const attributes = ['placeholder', 'title', 'aria-label']

    const translateNode = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const textNode = node as Text
        const current = textNode.nodeValue ?? ''
        const lastApplied = appliedText.get(textNode)
        if (lastApplied === undefined || current !== lastApplied) originalText.set(textNode, current)
        const original = originalText.get(textNode) ?? current
        const next = language === 'ar' ? translateArabicText(original) : original
        if (current !== next) {
          appliedText.set(textNode, next)
          textNode.nodeValue = next
        } else {
          appliedText.set(textNode, next)
        }
        return
      }

      if (node instanceof Element) {
        let originals = originalAttributes.get(node)
        let applied = appliedAttributes.get(node)
        if (!originals) {
          originals = new Map<string, string>()
          originalAttributes.set(node, originals)
        }
        if (!applied) {
          applied = new Map<string, string>()
          appliedAttributes.set(node, applied)
        }
        for (const attr of attributes) {
          const current = node.getAttribute(attr)
          if (current === null) continue
          const lastApplied = applied.get(attr)
          if (lastApplied === undefined || current !== lastApplied) originals.set(attr, current)
          const original = originals.get(attr) ?? current
          const next = language === 'ar' ? translateArabicText(original) : original
          if (current !== next) node.setAttribute(attr, next)
          applied.set(attr, next)
        }
      }
    }

    const translateTree = (root: Node) => {
      translateNode(root)
      root.childNodes.forEach(translateTree)
    }

    translateTree(document.body)
    const observer = new MutationObserver(records => {
      records.forEach(record => {
        if (record.type === 'characterData') translateNode(record.target)
        record.addedNodes.forEach(translateTree)
        if (record.type === 'attributes') translateNode(record.target)
      })
    })
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: attributes,
    })
    return () => observer.disconnect()
  }, [language])
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'forgot' | 'reset'>('login')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [storeName, setStoreName] = useState('')
  const [stores, setStores] = useState<StoreRow[]>([])
  const [storeId, setStoreId] = useState('')
  const [landingSettings, setLandingSettings] = useState<{ landing_enabled: boolean; landing_button_visible: boolean; [key: string]: unknown }>({ landing_enabled: true, landing_button_visible: false })
  const [landingSettingsLoaded, setLandingSettingsLoaded] = useState(false)
  const [landingSettingsSaving, setLandingSettingsSaving] = useState(false)
  useEffect(() => {
    if (storeId) localStorage.setItem('stylepro-active-store-id', storeId)
    else localStorage.removeItem('stylepro-active-store-id')
  }, [storeId])
  useEffect(() => {
    let active = true
    if (!storeId) return () => { active = false }
    void supabase.from('store_print_profiles')
      .select('store_id,logo_path,logo_url,phone,address,whatsapp')
      .eq('store_id', storeId).maybeSingle()
      .then(({ data, error }) => {
        if (active && !error && data) localStorage.setItem('stylepro-store-print-profile:' + storeId, JSON.stringify(data))
      })
    return () => { active = false }
  }, [storeId])
  useEffect(() => {
    let active = true
    if (!storeId) {
      setLandingSettings({ landing_enabled: true, landing_button_visible: false })
      setLandingSettingsLoaded(false)
      return () => { active = false }
    }
    void supabase.from('store_settings').select('settings').eq('store_id', storeId).maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          console.warn('Impossible de charger les paramètres Landing Page.', error)
          setLandingSettings({ landing_enabled: true, landing_button_visible: false })
        } else {
          const saved = (data?.settings && typeof data.settings === 'object' ? data.settings : {}) as Record<string, unknown>
          setLandingSettings({ ...saved, landing_enabled: saved.landing_enabled !== false, landing_button_visible: saved.landing_button_visible === true })
        }
        setLandingSettingsLoaded(true)
      })
    return () => { active = false }
  }, [storeId])

  async function saveLandingSettings() {
    if (!storeId || !(currentRole === 'admin' || isGlobalAdmin)) return
    setLandingSettingsSaving(true)
    setError('')
    setMessage('')
    try {
      const { data: existing, error: readError } = await supabase.from('store_settings').select('settings').eq('store_id', storeId).maybeSingle()
      if (readError) throw readError
      const merged = {
        ...(existing?.settings && typeof existing.settings === 'object' ? existing.settings as Record<string, unknown> : {}),
        landing_enabled: landingSettings.landing_enabled,
        landing_button_visible: landingSettings.landing_button_visible,
      }
      const { error: saveError } = await supabase.from('store_settings').upsert({ store_id: storeId, settings: merged }, { onConflict: 'store_id' })
      if (saveError) throw saveError
      setLandingSettings(merged)
      setMessage('Les paramètres de la Landing Page ont été enregistrés.')
    } catch (cause) {
      setError(cause instanceof Error ? 'Paramètres Landing Page : ' + cause.message : 'Impossible d’enregistrer les paramètres Landing Page.')
    } finally {
      setLandingSettingsSaving(false)
    }
  }

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [currentView, setCurrentView] = useState<
  | 'dashboard'
  | 'mobileBoutique'
  | 'catalogue'
  | 'atelier'  
  | 'livraisons'
  | 'stock'
  | 'sales'
  | 'webOrders'
  | 'returns'
  | 'customers'
  | 'statistics'
  | 'labels'
  | 'promotions'
  | 'expenses'
  | 'financial'
  | 'purchases'
  | 'settings'
>('dashboard')
  const [currentRole, setCurrentRole] = useState<string | null>(null)
  const [webOrderNotifications, setWebOrderNotifications] = useState<Array<{id:string;order_number:number;customer_name:string;subtotal:number;currency:string;created_at:string}>>([])
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [isGlobalAdmin, setIsGlobalAdmin] = useState(false)
  const [modulePermissions, setModulePermissions] = useState<Record<string, { can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean }>>({})
  const hasModuleView = useCallback((moduleKey: string) => currentRole === 'admin' || modulePermissions[moduleKey]?.can_view === true, [currentRole, modulePermissions])
  useEffect(() => {
    let cancelled = false
    async function loadAccess() {
      if (!user || !storeId) {
        setCurrentRole(null)
        setIsGlobalAdmin(false)
        setModulePermissions({})
        return
      }
      const { data: permissionResult, error: permissionError } = await supabase.functions.invoke('manage-users', {
        body: { action: 'my_permissions', store_id: storeId },
      })
      if (cancelled) return
      if (permissionError || permissionResult?.error || !permissionResult?.role) {
        setCurrentRole(null)
        setIsGlobalAdmin(false)
        setModulePermissions({})
        return
      }
      setCurrentRole(permissionResult.role)
      setIsGlobalAdmin(permissionResult.is_global_admin === true)
      if (permissionResult.is_global_admin === true || permissionResult.role === 'admin') {
        setModulePermissions({})
        return
      }
      const next: Record<string, { can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean }> = {}
      for (const grant of permissionResult?.permissions || []) next[grant.module_key] = {
        can_view: grant.can_view === true, can_add: grant.can_add === true,
        can_edit: grant.can_edit === true, can_delete: grant.can_delete === true,
      }
      setModulePermissions(next)
    }
    void loadAccess()
    return () => { cancelled = true }
  }, [user, storeId])
  useEffect(() => {
    let active = true
    if (!user || !storeId || !['admin', 'manager'].includes(currentRole || '')) {
      // Defer the reset so React does not receive a synchronous state update during effect setup.
      void Promise.resolve().then(() => {
        if (active) setWebOrderNotifications([])
      })
      return () => { active = false }
    }
    const loadWebOrderNotifications = async () => {
      const { data, error } = await supabase.rpc('get_web_orders', { p_store_id: storeId })
      if (!active || error) return
      const pending = ((data ?? []) as Array<{id:string;order_number:number;customer_name:string;subtotal:number;currency:string;created_at:string;status:string}>)
        .filter(order => order.status === 'pending')
        .sort((a,b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 8)
      setWebOrderNotifications(pending)
    }
    void loadWebOrderNotifications()
    const timer = window.setInterval(() => void loadWebOrderNotifications(), 30000)
    return () => { active = false; window.clearInterval(timer) }
  }, [user, storeId, currentRole])

  useEffect(() => {
    if (!currentRole) return
    const moduleKey = APP_MODULE_FOR_VIEW[currentView]
    const canOpenSettings = currentView === 'settings' && (hasModuleView('settings') || hasModuleView('users'))
    if (moduleKey && !hasModuleView(moduleKey) && !canOpenSettings) {
      const firstAllowed = [
        ['dashboard', 'dashboard'], ['catalogue', 'catalogue'], ['sales', 'sales'], ['web_orders', 'webOrders'], ['stock', 'stock'],
        ['returns', 'returns'], ['clients', 'customers'], ['expenses', 'expenses'], ['purchases', 'purchases'], ['atelier', 'atelier'],
        ['deliveries', 'livraisons'], ['promotions', 'promotions'], ['labels', 'labels'], ['users', 'settings'], ['settings', 'settings'],
      ].find(([key]) => hasModuleView(key))
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Keep the selected screen within the user's server-authorized modules.
      if (firstAllowed) setCurrentView(firstAllowed[1] as typeof currentView)
    }
  }, [currentRole, modulePermissions, currentView, hasModuleView])
  const [promotions, setPromotions] = useState<PromotionRow[]>([])
  const [promotionProductIdsByPromotion, setPromotionProductIdsByPromotion] = useState<Record<string, string[]>>({})
  const [promotionLoading, setPromotionLoading] = useState(false)
  const [promotionSaving, setPromotionSaving] = useState(false)
  const [promotionEditingId, setPromotionEditingId] = useState<string | null>(null)
  const [promotionName, setPromotionName] = useState('')
  const [promotionDescription, setPromotionDescription] = useState('')
  const [promotionType, setPromotionType] = useState<'amount' | 'percent'>('percent')
  const [promotionValue, setPromotionValue] = useState('10')
  const [promotionStart, setPromotionStart] = useState('')
  const [promotionEnd, setPromotionEnd] = useState('')
  const [promotionActive, setPromotionActive] = useState(false)
  const [promotionProductIds, setPromotionProductIds] = useState<string[]>([])
  const [promotionSearch, setPromotionSearch] = useState('')
  const [stockLocation, setStockLocation] = useState<'boutique' | 'reserve'>('boutique')
  const [labelVariants, setLabelVariants] = useState<POSVariant[]>([])
  const [labelSearch, setLabelSearch] = useState('')
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([])
  const [labelLoading, setLabelLoading] = useState(false)
  const [labelError, setLabelError] = useState('')
  const [labelImages, setLabelImages] = useState<Record<string, string>>({})
  const [labelBarcodeImages, setLabelBarcodeImages] = useState<Record<string, string>>({})
  const [labelCodeType, setLabelCodeType] = useState<LabelSettings['labelCodeType']>(() => loadLabelSettings().labelCodeType ?? 'both')

  const [labelPaperSize, setLabelPaperSize] = useState<LabelSettings['labelPaperSize']>(() => loadLabelSettings().labelPaperSize ?? 'A4')
  const [labelColumns, setLabelColumns] = useState(() => loadLabelSettings().labelColumns ?? 3)
  const [labelCopies, setLabelCopies] = useState(() => loadLabelSettings().labelCopies ?? 1)
  const [labelCopiesByVariant, setLabelCopiesByVariant] = useState<Record<string, number>>(() => loadLabelSettings().labelCopiesByVariant ?? {})
  const [showLabelName, setShowLabelName] = useState(() => loadLabelSettings().showLabelName ?? true)
  const [showLabelSku, setShowLabelSku] = useState(() => loadLabelSettings().showLabelSku ?? true)
  const [showLabelPrice, setShowLabelPrice] = useState(() => loadLabelSettings().showLabelPrice ?? true)
  const [showLabelColor, setShowLabelColor] = useState(() => loadLabelSettings().showLabelColor ?? true)
  const [showLabelSize, setShowLabelSize] = useState(() => loadLabelSettings().showLabelSize ?? true)

  const [posVariants, setPosVariants] = useState<POSVariant[]>([])
  const [posCustomers, setPosCustomers] = useState<POSCustomer[]>([])
  const [posStocks, setPosStocks] = useState<Record<string, number>>({})
  const [stockByLocation, setStockByLocation] = useState<
  Record<string, { boutique: number; reserve: number }>
>({})
  const [movementVariant, setMovementVariant] = useState('')
  const [movementType, setMovementType] = useState<'in' | 'out' | 'adjustment'>('in')
  const [movementQty, setMovementQty] = useState('1')
  const [movementCost, setMovementCost] = useState('')
  const [movementReason, setMovementReason] = useState('')
  const [movementBusy, setMovementBusy] = useState(false)
  const [transferVariant, setTransferVariant] = useState('')
  const [transferFrom, setTransferFrom] = useState<'boutique' | 'reserve'>('reserve')
  const [transferTo, setTransferTo] = useState<'boutique' | 'reserve'>('boutique')
  const [transferQty, setTransferQty] = useState('1')
  const [transferReason, setTransferReason] = useState('')
  const [transferBusy, setTransferBusy] = useState(false)
  const [movementHistory, setMovementHistory] = useState<StockMovementHistoryRow[]>([])
  const [historyExpanded, setHistoryExpanded] = useState(false)
  const [stockSearch, setStockSearch] = useState('')
  const [stockFilter, setStockFilter] = useState<
  'all' | 'low' | 'out' | 'available'
>('all')
  const [posCart, setPosCart] = useState<POSCartItem[]>([])
  const [activeCashSessionId, setActiveCashSessionId] = useState<string | null>(null)
  const [posSearch, setPosSearch] = useState('')
  const [posCategoryFilter, setPosCategoryFilter] = useState('')
  const [posBrandFilter, setPosBrandFilter] = useState('')
  const [posSizeFilter, setPosSizeFilter] = useState('')
  const [posColorFilter, setPosColorFilter] = useState('')
  const [posPaymentMethod, setPosPaymentMethod] = useState<'cash' | 'card' | 'mixed'>('cash')
  const [posCashReceived, setPosCashReceived] = useState('')
  const [posCardAmount, setPosCardAmount] = useState('')
  const getPOSApplicablePromotion = (i: POSCartItem): PromotionRow | null => {
    const variant = posVariants.find(v => v.id === i.variant_id)
    if (!variant) return null

    const now = Date.now()
    const eligible = promotions.filter(p => {
      const linkedProducts = promotionProductIdsByPromotion[p.id] ?? []
      return p.is_active
        && linkedProducts.includes(variant.product_id)
        && new Date(p.start_at).getTime() <= now
        && new Date(p.end_at).getTime() >= now
    })

    return eligible
      .map(p => {
        const raw = Number(p.discount_value) || 0
        const amount = p.discount_type === 'percent'
          ? i.unit_price * Math.min(100, Math.max(0, raw)) / 100
          : Math.min(i.unit_price, Math.max(0, raw))
        return { promotion: p, discount: Math.round(amount * 100) / 100 }
      })
      .sort((a, b) => b.discount - a.discount)[0]?.promotion ?? null
  }

  const getPOSUnitDiscount = (i: POSCartItem) => {
    const promotion = getPOSApplicablePromotion(i)
    if (promotion) {
      const value = Math.max(0, Number(promotion.discount_value) || 0)
      const discount = promotion.discount_type === 'percent'
        ? i.unit_price * Math.min(100, value) / 100
        : Math.min(i.unit_price, value)
      return Math.round(discount * 100) / 100
    }

    const value = Math.max(0, Number(i.discount_value) || 0)
    const discount = i.discount_type === 'percent'
      ? i.unit_price * Math.min(100, value) / 100
      : Math.min(i.unit_price, value)
    return Math.round(discount * 100) / 100
  }
  const getPOSLineDiscount = (i: POSCartItem) =>
    Math.round(getPOSUnitDiscount(i) * i.quantity * 100) / 100
  const getPOSLineTotal = (i: POSCartItem) =>
    Math.max(0, i.unit_price * i.quantity - getPOSLineDiscount(i))
  const posSubtotal = posCart.reduce((n, i) => n + i.unit_price * i.quantity, 0)
  const posDiscountTotal = posCart.reduce((n, i) => n + getPOSLineDiscount(i), 0)
  const posPaymentTotal = Math.max(0, Math.round((posSubtotal - posDiscountTotal) * 100) / 100)
  const posCashValue = Math.max(0, Number(posCashReceived) || 0)
  const posCardValue = Math.max(0, Number(posCardAmount) || 0)
  const posPaidValue = posPaymentMethod === 'cash'
    ? posCashValue
    : posPaymentMethod === 'card'
      ? posPaymentTotal
      : posCashValue + posCardValue
  const posChangeValue = posPaymentMethod === 'cash'
    ? Math.max(0, posCashValue - posPaymentTotal)
    : Math.max(0, posPaidValue - posPaymentTotal)
  const posRemainingValue = Math.max(0, posPaymentTotal - posPaidValue)
  const [posCustomerId, setPosCustomerId] = useState('')
  const [posBusy, setPosBusy] = useState(false)
  const [lastReceipt, setLastReceipt] = useState<{sale_number: number; total: number} | null>(null)
  const [salesHistory, setSalesHistory] = useState<{id: string; sale_number: number; total: number; status: string; created_at: string; currency: string; customer_id: string | null}[]>([])
  const [salesHistoryLoading, setSalesHistoryLoading] = useState(false)
  const [salesHistoryVisible, setSalesHistoryVisible] = useState(false)
  const [salesHistorySearch, setSalesHistorySearch] = useState('')
  const [salesHistoryFrom, setSalesHistoryFrom] = useState('')
  const [salesHistoryTo, setSalesHistoryTo] = useState('')
  const [salesHistoryStatus, setSalesHistoryStatus] = useState('all')
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerSales, setCustomerSales] = useState<{customer_id: string; total: number; returned_total: number; created_at: string}[]>([])
  const [customerSalesLoading, setCustomerSalesLoading] = useState(false)

  const [receiptLoading, setReceiptLoading] = useState(false)

  async function openInvoicePreview(saleId?: string, saleNumber?: number) {
    if (!storeId) return
    const previewWindow = window.open('', '_blank')
    if (!previewWindow) {
      setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du bon de vente.')
      return
    }
    setReceiptLoading(true)
    setError('')
    try {
      let saleQuery = supabase
        .from('sales')
        .select('id,sale_number,total,status,created_at,currency,customer_id')
        .eq('store_id', storeId)

      saleQuery = saleId
        ? saleQuery.eq('id', saleId)
        : saleQuery.eq('sale_number', saleNumber ?? 0)

      const { data: sale, error: saleError } = await saleQuery.maybeSingle()
      if (saleError) throw saleError
      if (!sale) throw new Error('Facture introuvable.')

      const { data: items, error: itemsError } = await supabase
        .from('sale_items')
        .select('variant_id,quantity,unit_price,discount')
        .eq('store_id', storeId)
        .eq('sale_id', sale.id)

      if (itemsError) throw itemsError
      if (!items?.length) throw new Error('Aucun article trouvé sur cette facture.')

      const { data: paymentRows, error: paymentsError } = await supabase
        .from('payments')
        .select('amount,method,status')
        .eq('store_id', storeId)
        .eq('sale_id', sale.id)
      if (paymentsError) throw paymentsError

      let customerName = 'Client de passage'
      let customerPhone = ''
      if (sale.customer_id) {
        const { data: customer } = await supabase
          .from('customers')
          .select('full_name,phone')
          .eq('store_id', storeId)
          .eq('id', sale.customer_id)
          .maybeSingle()
        if (customer) {
          customerName = customer.full_name || customerName
          customerPhone = customer.phone || ''
        }
      }

      const variantIds = [...new Set(items.map(item => item.variant_id))]
      const { data: variants, error: variantsError } = await supabase
        .from('product_variants')
        .select('id,product_id,sku,size,color')
        .eq('store_id', storeId)
        .in('id', variantIds)

      if (variantsError) throw variantsError

      const variantRows = variants ?? []
      const productIds = [...new Set(variantRows.map(v => v.product_id))]
      const { data: products, error: productsError } = await supabase
        .from('products')
        .select('id,name')
        .eq('store_id', storeId)
        .in('id', productIds)

      if (productsError) throw productsError

      const variantMap = new Map(variantRows.map(v => [v.id, v]))
      const productMap = new Map((products ?? []).map(p => [p.id, p]))
      const receipt = {
        sale_number: Number(sale.sale_number),
        created_at: sale.created_at,
        total: Number(sale.total),
        currency: sale.currency || 'DZD',
        status: sale.status,
        customer_name: customerName,
        customer_phone: customerPhone,
        subtotal: items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unit_price), 0),
        discount_total: items.reduce((sum, item) => sum + Number(item.discount || 0), 0),
        payments: (paymentRows ?? []).map(payment => ({
          method: String(payment.method || 'other'),
          amount: Number(payment.amount || 0),
          status: String(payment.status || 'unknown'),
        })),
        items: items.map(item => {
          const variant = variantMap.get(item.variant_id)
          const product = variant ? productMap.get(variant.product_id) : null
          return {
            name: product?.name || 'Article',
            sku: variant?.sku || '',
            size: variant?.size || '',
            color: variant?.color || '',
            quantity: Number(item.quantity),
            unit_price: Number(item.unit_price),
            discount: Number(item.discount || 0),
          }
        })
      }
      const thermal = printSize === '80mm'
      const rows = receipt.items.map(item => {
        const details = [item.size, item.color].filter(Boolean).join(' / ')
        const lineTotal = item.quantity * item.unit_price - item.discount
        return thermal
          ? `<tr><td><strong>${escapePrintHtml(item.name)}</strong><br><small>Réf. : ${escapePrintHtml(item.sku || '—')} · ${escapePrintHtml(details || 'Standard')}</small><br><small>PU : ${escapePrintHtml(item.unit_price.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2}))}${item.discount > 0 ? ' · Remise : ' + escapePrintHtml(item.discount.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2})) : ''}</small></td><td style="text-align:center">${item.quantity}</td><td style="text-align:right">${escapePrintHtml(lineTotal.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2}))}</td></tr>`
          : `<tr><td><strong>${escapePrintHtml(item.name)}</strong><br><small>${escapePrintHtml(item.sku || '—')} · ${escapePrintHtml(details || 'Standard')}</small></td><td>${item.quantity}</td><td>${escapePrintHtml(item.unit_price.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2}))} ${escapePrintHtml(receipt.currency)}</td><td>${escapePrintHtml(item.discount.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2}))} ${escapePrintHtml(receipt.currency)}</td><td>${escapePrintHtml(lineTotal.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2}))} ${escapePrintHtml(receipt.currency)}</td></tr>`
      }).join('')
      const table = thermal
        ? `<table><thead><tr><th>Article</th><th>Qté</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>`
        : `<table><thead><tr><th>Article / variante</th><th>Qté</th><th>Prix unitaire</th><th>Remise</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>`
      const payments = receipt.payments.map(payment => {
        const method = payment.method === 'cash' ? 'Espèces' : payment.method === 'card' ? 'Carte bancaire' : payment.method === 'transfer' ? 'Virement' : payment.method === 'mixed' ? 'Paiement mixte' : payment.method
        return `<div class="summary-card"><span>${escapePrintHtml(method)}</span><strong>${escapePrintHtml(payment.amount.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2}))} ${escapePrintHtml(receipt.currency)}</strong></div>`
      }).join('')
      const content = `<div class="summary-grid">
        <div class="summary-card"><span>Facture de vente</span><strong>#${receipt.sale_number}</strong></div>
        <div class="summary-card"><span>Statut</span><strong>${escapePrintHtml(receipt.status)}</strong></div>
      </div>
      <p><strong>Date :</strong> ${escapePrintHtml(new Date(receipt.created_at).toLocaleString('fr-DZ'))}</p>
      <p><strong>Client :</strong> ${escapePrintHtml(receipt.customer_name)}${receipt.customer_phone ? ' · ' + escapePrintHtml(receipt.customer_phone) : ''}</p>
      ${table}
      <table><tbody>
        <tr><td>Sous-total</td><td style="text-align:right;font-weight:700">${escapePrintHtml(receipt.subtotal.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2}))} ${escapePrintHtml(receipt.currency)}</td></tr>
        <tr><td>Remises</td><td style="text-align:right;font-weight:700">- ${escapePrintHtml(receipt.discount_total.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2}))} ${escapePrintHtml(receipt.currency)}</td></tr>
        <tr><td><strong>Net à payer</strong></td><td style="text-align:right;font-size:16px;font-weight:800">${escapePrintHtml(receipt.total.toLocaleString('fr-DZ', {minimumFractionDigits:2,maximumFractionDigits:2}))} ${escapePrintHtml(receipt.currency)}</td></tr>
      </tbody></table>
      <h3>Règlement</h3>
      ${payments ? '<div class="summary-grid">' + payments + '</div>' : '<p>Aucun détail de paiement disponible.</p>'}
      <p style="text-align:center;margin-top:24px"><strong>Merci pour votre achat !</strong></p>
      ${thermal ? '' : '<p style="margin-top:28px"><strong>Signature :</strong> ____________________________________</p>'}`
      const opened = openPrintPreview({
        title: 'Bon de vente',
        storeName: stores.find(store => store.id === storeId)?.name || 'StylePro Manager',
        subtitle: `Facture #${receipt.sale_number} · ${new Date(receipt.created_at).toLocaleString('fr-DZ')} · ${receipt.currency}`,
        content,
        format: thermal ? 'thermal' : 'auto',
        popup: previewWindow,
      })
      if (!opened) setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du bon de vente.')
    } catch (e) {
      if (!previewWindow.closed) previewWindow.close()
      setError(e instanceof Error ? e.message : 'Impossible de charger la facture.')
    } finally {
      setReceiptLoading(false)
    }
  }


  const [returnSearch, setReturnSearch] = useState('')
  const [returnSale, setReturnSale] = useState<ReturnSale | null>(null)
  const [returnLines, setReturnLines] = useState<ReturnLine[]>([])
  const [returnReason, setReturnReason] = useState('Retour produit')
  const [returnRefundMethod, setReturnRefundMethod] = useState<'cash' | 'card' | 'transfer' | 'other'>('cash')
  const [returnMode, setReturnMode] = useState<'refund' | 'exchange'>('refund')
  const [returnHistory, setReturnHistory] = useState<ReturnHistoryRow[]>([])
  const [returnHistoryLoading, setReturnHistoryLoading] = useState(false)
  const [returnHistorySearch, setReturnHistorySearch] = useState('')
  const [pendingExchange, setPendingExchange] = useState<{returnId: string; saleNumber: number; refundTotal: number; currency: string} | null>(null)
  const [returnLoading, setReturnLoading] = useState(false)
  const [returnBusy, setReturnBusy] = useState(false)
  const [products, setProducts] = useState<ProductRow[]>([])

  const stockSummary = posVariants.reduce(
  (summary, variant) => {
    const quantity = posStocks[variant.id] ?? 0
    const minimum = Number(variant.min_stock ?? 0)
    const cost = Number(variant.purchase_cost ?? 0)

    summary.totalUnits += quantity
    summary.stockValue += quantity * cost

    if (quantity <= 0) {
      summary.outOfStock += 1
    } else if (quantity <= minimum) {
      summary.lowStock += 1
    } else {
      summary.available += 1
    }

    return summary
  },
  {
    totalUnits: 0,
    stockValue: 0,
    lowStock: 0,
    outOfStock: 0,
    available: 0,
  }
)

const filteredStockVariants = posVariants.filter(variant => {
  const productName =
    products.find(product => product.id === variant.product_id)?.name ?? ''

  const searchText = [
    productName,
    variant.sku,
    variant.barcode ?? '',
    variant.size ?? '',
    variant.color ?? '',
  ].join(' ').toLowerCase()

  const quantity = posStocks[variant.id] ?? 0
  const minimum = Number(variant.min_stock ?? 0)

  const matchesSearch = searchText.includes(stockSearch.trim().toLowerCase())

  const matchesFilter =
    stockFilter === 'all' ||
    (stockFilter === 'out' && quantity <= 0) ||
    (stockFilter === 'low' && quantity > 0 && quantity <= minimum) ||
    (stockFilter === 'available' && quantity > minimum)

  return matchesSearch && matchesFilter
})

  type AnalyticsData = {
    sales: { id: string; sale_number: number; total: number; status: string; created_at: string; completed_at: string | null }[]
    expenses: { amount: number; expense_date: string }[]
    returns: { sale_id: string; total: number; created_at: string }[]
    lowStock: { id: string; sku: string; current: number; minimum: number }[]
  }
  const [analytics, setAnalytics] = useState<AnalyticsData>({
    sales: [], expenses: [], returns: [], lowStock: []
  })
  const [analyticsLoading, setAnalyticsLoading] = useState(false)

  const [loading, setLoading] = useState(false)
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine)

  useEffect(() => {
    const markOnline = () => setIsOnline(true)
    const markOffline = () => setIsOnline(false)
    window.addEventListener('online', markOnline)
    window.addEventListener('offline', markOffline)
    return () => {
      window.removeEventListener('online', markOnline)
      window.removeEventListener('offline', markOffline)
    }
  }, [])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try { return localStorage.getItem('stylepro_sound_enabled') !== 'false' } catch { return true }
  })
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
    try { return localStorage.getItem('stylepro_notifications_enabled') === 'true' } catch { return false }
  })

  useEffect(() => {
    try { localStorage.setItem('stylepro_sound_enabled', String(soundEnabled)) } catch { /* storage may be unavailable */ }
  }, [soundEnabled])

  useEffect(() => {
    try { localStorage.setItem('stylepro_notifications_enabled', String(notificationsEnabled)) } catch { /* storage may be unavailable */ }
  }, [notificationsEnabled])

  useEffect(() => {
    if (!message) return
    if (soundEnabled && typeof window !== 'undefined') {
      try {
        const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (AudioContextClass) {
          const context = new AudioContextClass()
          const oscillator = context.createOscillator()
          const gain = context.createGain()
          oscillator.type = 'sine'
          oscillator.frequency.setValueAtTime(880, context.currentTime)
          oscillator.frequency.setValueAtTime(1174.66, context.currentTime + 0.09)
          gain.gain.setValueAtTime(0.0001, context.currentTime)
          gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.015)
          gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.22)
          oscillator.connect(gain)
          gain.connect(context.destination)
          oscillator.start()
          oscillator.stop(context.currentTime + 0.23)
          oscillator.onended = () => { void context.close() }
        }
      } catch { /* sound is optional and must never block a business action */ }
    }
    if (notificationsEnabled && typeof document !== 'undefined' && document.hidden &&
        typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try { new Notification('StylePro Manager', { body: message, tag: 'stylepro-success' }) } catch { /* notifications are optional */ }
    }
  }, [message, soundEnabled, notificationsEnabled])
  useEffect(() => {
    if (!notificationsEnabled || !storeId || !analytics.lowStock.length ||
        typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const signature = analytics.lowStock
      .map(item => `${item.id}:${item.current}:${item.minimum}`)
      .sort()
      .join('|')
    const storageKey = `stylepro_low_stock_notification:${storeId}`
    try {
      if (localStorage.getItem(storageKey) === signature) return
      const examples = analytics.lowStock.slice(0, 3).map(item => item.sku).join(', ')
      const remaining = analytics.lowStock.length > 3 ? ` et ${analytics.lowStock.length - 3} autre(s)` : ''
      new Notification('StylePro · Alerte de stock', {
        body: `${analytics.lowStock.length} référence(s) au seuil minimum ou en rupture : ${examples}${remaining}.`,
        tag: `stylepro-low-stock-${storeId}`,
      })
      localStorage.setItem(storageKey, signature)
    } catch { /* Notifications are optional and must never block business actions. */ }
  }, [analytics.lowStock, notificationsEnabled, storeId])

  const [scannerCode, setScannerCode] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [scannerMessage, setScannerMessage] = useState('')
  const [scannedProductId, setScannedProductId] = useState<string | null>(null)
  const [scannedVariantId, setScannedVariantId] = useState<string | null>(null)
  const [catalogueScanCode, setCatalogueScanCode] = useState('')
  const [mobileSession, setMobileSession] = useState<{
    id: string
    session_token: string
    expires_at: string
  } | null>(null)
  const [mobileQr, setMobileQr] = useState('')
  const [mobileBusy, setMobileBusy] = useState(false)
  const mobileChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const scannerRef = useRef<import('html5-qrcode').Html5Qrcode | null>(null)
  const scannerInputRef = useRef<HTMLInputElement | null>(null)

  // Focus the USB/Bluetooth barcode scanner input whenever the cashier opens POS.
  // Do not steal focus while the camera scanner is active or while the cashier is elsewhere.
  useEffect(() => {
    if (currentView !== 'sales' || cameraOpen) return
    const timer = window.setTimeout(() => scannerInputRef.current?.focus(), 180)
    return () => window.clearTimeout(timer)
  }, [currentView, cameraOpen])
  const scannerBusyRef = useRef(false)
  const lastScannedCodeRef = useRef('')
  const lastScannedAtRef = useRef(0)
  const scannerAudioContextRef = useRef<AudioContext | null>(null)
  const scannerElementId = 'stylepro-pos-camera'
  type ThemeMode = 'light' | 'dark' | 'system'
type AccentName = 'beige' | 'green' | 'blue' | 'burgundy' | 'slate'

const [themeMode, setThemeMode] = useState<ThemeMode>(
  () => (localStorage.getItem('stylepro-theme') as ThemeMode) || 'light'
)
const [systemDark, setSystemDark] = useState(
  () => window.matchMedia('(prefers-color-scheme: dark)').matches
)
const [accent, setAccent] = useState<AccentName>(
  () => (localStorage.getItem(ACCENT_KEY) as AccentName) || 'green'
)

const dark = themeMode === 'dark' || (themeMode === 'system' && systemDark)

const accentColors: Record<AccentName, { primary: string; hover: string }> = {
  beige: { primary: '#8a6a3d', hover: '#6f5430' },
  green: { primary: '#176b50', hover: '#10563f' },
  blue: { primary: '#2f5f9e', hover: '#264d80' },
  burgundy: { primary: '#8c3f55', hover: '#723245' },
  slate: { primary: '#4f5966', hover: '#3d4550' },
}

useEffect(() => {
  localStorage.setItem('stylepro-theme', themeMode)
}, [themeMode])

useEffect(() => {
  localStorage.setItem(ACCENT_KEY, accent)
}, [accent])

useEffect(() => {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const updateSystemTheme = () => setSystemDark(media.matches)
  updateSystemTheme()
  media.addEventListener?.('change', updateSystemTheme)
  return () => media.removeEventListener?.('change', updateSystemTheme)
}, [])
  const [search, setSearch] = useState('')

  
  useEffect(() => {
    const settings: LabelSettings = {
      labelPaperSize,
      labelCodeType,
      labelColumns,
      labelCopies,
      labelCopiesByVariant,
      showLabelName,
      showLabelSku,
      showLabelPrice,
      showLabelColor,
      showLabelSize,
    }

    try {
      localStorage.setItem(LABEL_SETTINGS_KEY, JSON.stringify(settings))
    } catch (error) {
      console.error('Impossible de sauvegarder les paramètres des étiquettes QR.', error)
    }
  }, [
    labelPaperSize,
    labelCodeType,
    labelColumns,
    labelCopies,
    labelCopiesByVariant,
    showLabelName,
    showLabelSku,
    showLabelPrice,
    showLabelColor,
    showLabelSize,
  ])

useEffect(() => {




  return () => {
    const scanner = scannerRef.current
    if (scanner?.isScanning) {
      void scanner.stop().catch(() => {})
    }
  }
}, [])
  
const [categories, setCategories] = useState<CategoryRow[]>([])
const [brands, setBrands] = useState<BrandRow[]>([])


const [showProductForm, setShowProductForm] = useState(false)
const [editingProductId, setEditingProductId] = useState<string | null>(null)
const [savingProduct, setSavingProduct] = useState(false)

const [productName, setProductName] = useState('')
const [productDescription, setProductDescription] = useState('')
const [productImageFiles, setProductImageFiles] = useState<File[]>([])
const [productGalleryUrls, setProductGalleryUrls] = useState<string[]>([])
const [productImageUrl, setProductImageUrl] = useState('')
const [productImageRemove, setProductImageRemove] = useState(false)
const [targetAudience, setTargetAudience] = useState('women')
const [categoryId, setCategoryId] = useState('')
const [brandId, setBrandId] = useState('')

const [variantDrafts, setVariantDrafts] = useState<VariantDraft[]>([
  {
    sku: '',
    barcode: '',
    size: '',
    color: '',
    purchase_cost: '0',
    sale_price: '',
    min_stock: '0',
  },
])

  useEffect(() => {
    let alive = true

    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return
      if (error) setError(error.message)
      setUser(data.session?.user ?? null)
      if (window.location.hash.includes('type=recovery')) setAuthMode('reset')
      setReady(true)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setUser(session?.user ?? null)
        if (event === 'PASSWORD_RECOVERY') setAuthMode('reset')
        if (event === 'SIGNED_IN') {
          setAuthMode('login')
          setPassword('')
          setConfirmPassword('')
        }
        setError('')
        setMessage('')
      }
    )

    return () => {
      alive = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const loadStores = useCallback(async () => {
    if (!user) return

    setLoading(true)
    setError('')

    const { data, error } = await supabase
      .from('stores')
      .select('id,name,currency')
      .order('created_at', { ascending: true })

    if (error) {
      setError(`Chargement des boutiques : ${error.message}`)
      setLoading(false)
      return
    }

    const rows = (data ?? []) as StoreRow[]
    setStores(rows)
    setStoreId(previous =>
      rows.some(row => row.id === previous) ? previous : rows[0]?.id ?? ''
    )
    setLoading(false)
  }, [user])

  const loadProducts = useCallback(async () => {
    if (!storeId) {
      setProducts([])
      return
    }

    setLoading(true)
    setError('')

    const { data, error } = await supabase
      .from('products')
      .select('id,name,target_audience,description,category_id,brand_id,online_visible,active')
      .eq('store_id', storeId)
      .order('name')

    if (error) {
      const local = await cachedRows<ProductRow>('products', storeId).catch(() => [])
      if (local.length) {
        setProducts(local.sort((a, b) => a.name.localeCompare(b.name)))
        setError('Mode hors ligne : catalogue local. ' + error.message)
      } else {
        setError(`Chargement des articles : ${error.message}`)
      }
    } else {
      const rows = (data ?? []) as ProductRow[]
      setProducts(rows)
      await cacheRows('products', storeId, rows).catch(cacheError => {
        console.warn('Cache local produits indisponible', cacheError)
      })
    }

    setLoading(false)
  }, [storeId])


  const loadAnalytics = useCallback(async () => {
    if (!storeId) {
      setAnalytics({ sales: [], expenses: [], returns: [], lowStock: [] })
      return
    }

    setAnalyticsLoading(true)
    try {
      const [salesResult, expensesResult, returnsResult, variantsResult] =
        await Promise.all([
          // created_at is the reliable transaction timestamp; do not make the
          // entire dashboard depend on an optional completed_at column.
          supabase.from('sales')
            .select('id,sale_number,total,status,created_at')
            .eq('store_id', storeId)
            .eq('status', 'completed')
            .order('created_at', { ascending: false })
            .limit(500),
          supabase.from('expenses')
            .select('amount,expense_date')
            .eq('store_id', storeId),
          supabase.from('returns')
            .select('sale_id,total,created_at')
            .eq('store_id', storeId),
          supabase.from('product_variants')
            .select('id,sku,min_stock,active')
            .eq('store_id', storeId)
            .eq('active', true)
        ])

      if (salesResult.error) {
        throw new Error(`Chargement des ventes : ${salesResult.error.message}`)
      }

      const warnings: string[] = []
      if (expensesResult.error) warnings.push(`dépenses: ${expensesResult.error.message}`)
      if (returnsResult.error) warnings.push(`retours: ${returnsResult.error.message}`)
      if (variantsResult.error) warnings.push(`variantes: ${variantsResult.error.message}`)

      const movementRows: Array<{ variant_id: string; quantity_delta: number }> = []
      let movementError: string | null = null
      for (let offset = 0; ; offset += 1000) {
        const page = await supabase.from('stock_movements')
          .select('id,variant_id,quantity_delta')
          .eq('store_id', storeId)
          .order('id', { ascending: true })
          .range(offset, offset + 999)
        if (page.error) {
          movementError = page.error.message
          break
        }
        movementRows.push(...(page.data ?? []))
        if ((page.data ?? []).length < 1000) break
      }
      if (movementError) warnings.push(`mouvements de stock: ${movementError}`)

      const stock: Record<string, number> = {}
      for (const movement of movementRows) {
        stock[movement.variant_id] =
          (stock[movement.variant_id] ?? 0) + Number(movement.quantity_delta ?? 0)
      }

      const lowStock = (variantsResult.error ? [] : (variantsResult.data ?? []))
        .map(v => ({
          id: v.id,
          sku: v.sku || 'Sans référence',
          current: stock[v.id] ?? 0,
          minimum: Number(v.min_stock ?? 0)
        }))
        .filter(v => v.minimum > 0 && v.current <= v.minimum)
        .sort((a, b) => a.current - b.current)

      setAnalytics({
        sales: (salesResult.data ?? []) as AnalyticsData['sales'],
        expenses: (expensesResult.error ? [] : (expensesResult.data ?? [])) as AnalyticsData['expenses'],
        returns: (returnsResult.error ? [] : (returnsResult.data ?? [])) as AnalyticsData['returns'],
        lowStock
      })

      setError(warnings.length
        ? `Tableau de bord partiel — ${warnings.join(' ; ')}`
        : '')
    } catch (e) {
      setError(e instanceof Error ? `Statistiques : ${e.message}` : 'Erreur de chargement des statistiques.')
    } finally {
      setAnalyticsLoading(false)
    }
  }, [storeId])

  useEffect(() => {
    if (user && storeId && (currentView === 'statistics' || currentView === 'dashboard')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Async analytics loader synchronizes the selected view with Supabase.
      void loadAnalytics()
    }
  }, [user, storeId, currentView, loadAnalytics])
  useEffect(() => {
    if (!user || !storeId || currentView !== 'customers') return
    let active = true
    const loadCustomerSales = async () => {
      setCustomerSalesLoading(true)
      try {
        const salesRows: {id: string; customer_id: string; total: number; created_at: string}[] = []
        for (let offset = 0; ; offset += 1000) {
          const page = await supabase.from('sales')
            .select('id,customer_id,total,created_at,status')
            .eq('store_id', storeId)
            .eq('status', 'completed')
            .order('created_at', { ascending: false })
            .range(offset, offset + 999)
          if (page.error) throw page.error
          salesRows.push(...(page.data ?? []).filter(row => Boolean(row.customer_id)).map(row => ({ id: row.id, customer_id: row.customer_id as string, total: Number(row.total || 0), created_at: row.created_at })))
          if ((page.data ?? []).length < 1000) break
        }
        const returnTotals = new Map<string, number>()
        for (let offset = 0; ; offset += 1000) {
          const page = await supabase.from('returns').select('sale_id,total')
            .eq('store_id', storeId).order('created_at', { ascending: true }).range(offset, offset + 999)
          if (page.error) throw page.error
          for (const item of page.data ?? []) returnTotals.set(item.sale_id, (returnTotals.get(item.sale_id) || 0) + Number(item.total || 0))
          if ((page.data ?? []).length < 1000) break
        }
        if (active) setCustomerSales(salesRows.map(sale => ({
          customer_id: sale.customer_id, total: sale.total, created_at: sale.created_at,
          returned_total: returnTotals.get(sale.id) || 0
        })))
      } catch (cause) {
        if (active) {
          setCustomerSales([])
          setError(cause instanceof Error ? `Historique clients : ${cause.message}` : 'Impossible de charger les achats des clients.')
        }
      } finally {
        if (active) setCustomerSalesLoading(false)
      }
    }
    void loadCustomerSales()
    return () => { active = false }
  }, [user, storeId, currentView])


  useEffect(() => {
    if (user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Refresh stores after authentication changes.
      void loadStores()
    }
    else {
      setStores([])
      setStoreId('')
      setProducts([])
    }
  }, [user, loadStores])

  useEffect(() => {
    if (user && storeId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Refresh products when the active store or view changes, including after an Atelier integration.
      void loadProducts()
    }
    else setProducts([])
  }, [user, storeId, currentView, loadProducts])

  
const loadProductOptions = useCallback(async () => {
  if (!storeId) {
    setCategories([])
    setBrands([])
    return
  }

  const [categoryResult, brandResult] = await Promise.all([
    supabase
      .from('categories')
      .select('id,name')
      .eq('store_id', storeId)
      .order('name'),
    supabase
      .from('brands')
      .select('id,name')
      .eq('store_id', storeId)
      .order('name'),
  ])

  if (categoryResult.error) {
    const local = await cachedRows<CategoryRow>('categories', storeId).catch(() => [])
    if (local.length) setCategories(local)
    else setError(`Chargement des catégories : ${categoryResult.error.message}`)
  } else {
    const rows = categoryResult.data ?? []
    setCategories(rows)
    await cacheRows('categories', storeId, rows).catch(console.warn)
  }

  if (brandResult.error) {
    const local = await cachedRows<BrandRow>('brands', storeId).catch(() => [])
    if (local.length) setBrands(local)
    else setError(`Chargement des marques : ${brandResult.error.message}`)
  } else {
    const rows = brandResult.data ?? []
    setBrands(rows)
    await cacheRows('brands', storeId, rows).catch(console.warn)
  }
}, [storeId])

  useEffect(() => {
    if (user && storeId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Load category and brand options for the active store.
      void loadProductOptions()
    } else {
      setCategories([])
      setBrands([])
    }
  }, [user, storeId, loadProductOptions])

  const BOUTIQUE_LOCATION_ID =
  '5f2ccda1-58c1-4282-997b-309698834ad7'

  const RESERVE_LOCATION_ID =
  'd67f391c-a873-4b56-a8db-0e709117eae6'


const loadPOSData = useCallback(async () => {
  if (!storeId) return

  type StockMovementRow = {
    id: string
    variant_id: string
    location_id: string
    quantity_delta: number
  }

  const [vr, cr] = await Promise.all([
    supabase.from('product_variants')
      .select('id,product_id,sku,barcode,qr_token,size,color,purchase_cost,sale_price,min_stock,active')
      .eq('store_id', storeId)
      .eq('active', true)
      .order('sku'),

    supabase.from('customers')
      .select('id,full_name,phone')
      .eq('store_id', storeId)
      .order('full_name')
  ])

  let variants: POSVariant[]
  let customers: POSCustomer[]
  let movementRows: StockMovementRow[] = []
  const online = !vr.error && !cr.error

  if (online) {
    variants = (vr.data ?? []) as POSVariant[]
    customers = (cr.data ?? []) as POSCustomer[]

    try {
      await Promise.all([
        cacheRows('product_variants', storeId, variants),
        cacheRows('customers', storeId, customers)
      ])
    } catch (cacheError) {
      console.warn('Impossible de mettre à jour le cache POS local.', cacheError)
    }

    try {
      for (let offset = 0; ; offset += 1000) {
        const page = await supabase.from('stock_movements')
          .select('id,variant_id,location_id,quantity_delta')
          .eq('store_id', storeId)
          .in('location_id', [BOUTIQUE_LOCATION_ID, RESERVE_LOCATION_ID])
          .order('id', { ascending: true })
          .range(offset, offset + 999)
        if (page.error) throw new Error(page.error.message)
        movementRows.push(...((page.data ?? []) as StockMovementRow[]))
        if ((page.data ?? []).length < 1000) break
      }
      await cacheRows('stock_movements', storeId, movementRows)
    } catch (stockError) {
      console.warn('Chargement du stock en ligne impossible, utilisation du cache local.', stockError)
      movementRows = await cachedRows<StockMovementRow>('stock_movements', storeId)
      if (!movementRows.length) throw new Error('Stock indisponible en ligne et aucun stock local en cache.', { cause: stockError })
    }
  } else {
    const [localVariants, localCustomers, localMovements] = await Promise.all([
      cachedRows<POSVariant>('product_variants', storeId),
      cachedRows<POSCustomer>('customers', storeId),
      cachedRows<StockMovementRow>('stock_movements', storeId)
    ])

    if (vr.error && !localVariants.length) {
      throw new Error(`Variantes : ${vr.error.message}. Aucun cache local disponible.`)
    }
    if (cr.error && !localCustomers.length) {
      throw new Error(`Clients : ${cr.error.message}. Aucun cache local disponible.`)
    }
    if (!localMovements.length) {
      throw new Error('Stock indisponible hors ligne : aucun mouvement enregistré localement.')
    }

    variants = localVariants.filter(v => v.active)
    customers = localCustomers
    movementRows = localMovements.filter(m =>
      m.location_id === BOUTIQUE_LOCATION_ID || m.location_id === RESERVE_LOCATION_ID
    )
    setMessage('Mode hors ligne : données POS chargées depuis le cache local.')
  }

  const activeIds = new Set(
    products.filter(p => p.active).map(p => p.id)
  )

  setPosVariants(variants.filter(v => activeIds.has(v.product_id)))
  setPosCustomers(customers)

  const boutiqueStocks: Record<string, number> = {}
  const reserveStocks: Record<string, number> = {}

  for (const m of movementRows) {
    const quantity = Number(m.quantity_delta)

    if (m.location_id === BOUTIQUE_LOCATION_ID) {
      boutiqueStocks[m.variant_id] =
        (boutiqueStocks[m.variant_id] ?? 0) + quantity
    }

    if (m.location_id === RESERVE_LOCATION_ID) {
      reserveStocks[m.variant_id] =
        (reserveStocks[m.variant_id] ?? 0) + quantity
    }
  }

  const allStocks: Record<
    string,
    { boutique: number; reserve: number }
  > = {}

  for (const variant of variants) {
    allStocks[variant.id] = {
      boutique: boutiqueStocks[variant.id] ?? 0,
      reserve: reserveStocks[variant.id] ?? 0
    }
  }

  setPosStocks(boutiqueStocks)
  setStockByLocation(allStocks)

  setPosCart(cart =>
    cart.map(item => ({
      ...item,
      stock: boutiqueStocks[item.variant_id] ?? 0
    }))
  )
}, [storeId, products])

  useEffect(() => {
  if (
    !user ||
    !storeId ||
    !['sales', 'customers', 'stock', 'promotions', 'catalogue'].includes(currentView)
  ) return

  // eslint-disable-next-line react-hooks/set-state-in-effect -- POS data is fetched when the authenticated store or active POS view changes.
  void loadPOSData().catch(e =>
    setError(e instanceof Error ? e.message : 'Erreur de chargement POS')
  )
}, [user, storeId, currentView, loadPOSData])

  const loadMovementHistory = useCallback(async () => {
  if (!storeId) return

  const { data, error } = await supabase
    .from('stock_movements')
    .select('id,variant_id,location_id,movement_type,quantity_delta,unit_cost,reason,created_at')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) throw new Error(error.message)
  setMovementHistory(data ?? [])
}, [storeId])

useEffect(() => {
  if (user && storeId && currentView === 'stock') {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Refresh the movement history when the stock view becomes active.
    void loadMovementHistory().catch(e =>
      setError(e instanceof Error ? e.message : String(e))
    )
  }
}, [user, storeId, currentView, loadMovementHistory])

async function saveStockMovement(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()

  if (!user || !storeId || !movementVariant) return

  const qty = Number(movementQty)

  const minimumQuantity = movementType === 'adjustment' ? 0 : 1
  if (!Number.isInteger(qty) || qty < minimumQuantity) {
    setError(
      movementType === 'adjustment'
        ? 'La quantité réelle doit être un entier positif ou zéro.'
        : 'La quantité doit être un entier strictement positif.'
    )
    return
  }

  setMovementBusy(true)
  setError('')

  try {
    const locationId = STOCK_LOCATIONS[stockLocation]

    const movements: Array<{ quantity_delta: number }> = []
    for (let offset = 0; ; offset += 1000) {
      const page = await supabase.from('stock_movements')
        .select('id,quantity_delta')
        .eq('store_id', storeId)
        .eq('variant_id', movementVariant)
        .eq('location_id', locationId)
        .order('id', { ascending: true })
        .range(offset, offset + 999)
      if (page.error) throw page.error
      movements.push(...(page.data ?? []))
      if ((page.data ?? []).length < 1000) break
    }

    const current = movements.reduce(
      (total, movement) => total + Number(movement.quantity_delta),
      0
    )

    const delta =
      movementType === 'in' ? qty :
      movementType === 'out' ? -qty :
      qty - current

    if (current + delta < 0) {
      throw new Error('Stock insuffisant dans ce magasin.')
    }

    if (movementType === 'adjustment' && delta === 0) {
      throw new Error('Le stock est déjà correct.')
    }

    const unitCost = movementCost.trim()
      ? Number(movementCost)
      : null

    if (
      unitCost !== null &&
      (!Number.isFinite(unitCost) || unitCost < 0)
    ) {
      throw new Error('Prix d’achat invalide.')
    }

    const { error } = await supabase
      .from('stock_movements')
      .insert({
        store_id: storeId,
        variant_id: movementVariant,
        location_id: locationId,
        movement_type:
          movementType === 'in' ? 'purchase' :
          movementType === 'out' ? 'damage' :
          'adjustment',
        quantity_delta: delta,
        unit_cost: unitCost,
        reason: movementReason || 'Mouvement manuel',
        created_by: user.id
      })

    if (error) throw error

    setMovementQty('1')
    setMovementCost('')
    setMovementReason('')

    await loadPOSData()
    await loadMovementHistory()

  } catch (err) {
    setError(
      err instanceof Error
        ? `Erreur de mouvement : ${err.message}`
        : 'Erreur de mouvement.'
    )
  } finally {
    setMovementBusy(false)
  }
}

async function saveStockTransfer(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()

  if (!user || !storeId || !transferVariant) {
    setError('Veuillez sélectionner un article.')
    return
  }

  const qty = Number(transferQty)

  if (!Number.isInteger(qty) || qty <= 0) {
    setError('La quantité doit être un entier positif.')
    return
  }

  if (transferFrom === transferTo) {
    setError('Les emplacements doivent être différents.')
    return
  }

  const sourceLocationId = STOCK_LOCATIONS[transferFrom]
  const destinationLocationId = STOCK_LOCATIONS[transferTo]

  const availableStock =
    stockByLocation[transferVariant]?.[transferFrom] ?? 0

  if (qty > availableStock) {
    setError(
      `Stock insuffisant. Disponible : ${availableStock}`
    )
    return
  }

  setTransferBusy(true)
  setError('')
  setMessage('')

  try {
    const transferPayload = {
      variant_id: transferVariant,
      from_location_id: sourceLocationId,
      to_location_id: destinationLocationId,
      quantity: qty,
      reason: transferReason.trim() || 'Transfert interne'
    }
    if (!navigator.onLine) {
      const key = crypto.randomUUID()
      await enqueueSyncOperation({
        idempotency_key: key, dedupe_key: `stock-transfer:${operationFingerprint(transferPayload)}`,
        store_id: storeId, table_name: 'stock_movements', record_id: key,
        operation: 'upsert', payload: transferPayload,
      })
      setMessage('Transfert sauvegardé localement. Il sera exécuté à la reconnexion.')
    } else {
      const transferKey = getStableIdempotencyKey(`stock-transfer:${storeId}`, transferPayload)
      const { error: transferError } = await supabase.rpc('transfer_stock_idempotent', {
        p_store_id: storeId, p_variant_id: transferVariant,
        p_from_location_id: sourceLocationId, p_to_location_id: destinationLocationId,
        p_quantity: qty, p_reason: transferPayload.reason, p_idempotency_key: transferKey
      })
      if (transferError) throw transferError
      localStorage.removeItem(`stylepro:idempotency:stock-transfer:${storeId}:${operationFingerprint(transferPayload)}`)
    }

    setTransferQty('1')
    setTransferReason('')
    setTransferVariant('')

    await Promise.all([
      loadPOSData(),
      loadMovementHistory()
    ])

    setMessage('Transfert de stock effectué avec succès.')
  } catch (err) {
    setError(
      err instanceof Error
        ? `Erreur de transfert : ${err.message}`
        : 'Impossible d’effectuer le transfert.'
    )
  } finally {
    setTransferBusy(false)
  }
}

function exportMovementHistoryCSV() {
  const rows = movementHistory.map(m => {
    const variant = posVariants.find(v => v.id === m.variant_id)
    const product = products.find(p => p.id === variant?.product_id)
    return [
      new Date(m.created_at).toLocaleString('fr-DZ'),
      product?.name || variant?.sku || 'Article inconnu',
      variant?.sku || '',
      m.movement_type,
      Number(m.quantity_delta),
      m.reason || ''
    ]
  })
  const cell = (value: unknown) => {
    const text = String(value ?? '')
    const safe = /^[=+@-]/.test(text) ? "'" + text : text
    return '"' + safe.replace(/"/g, '""') + '"'
  }
  const movementStore = stores.find(item => item.id === storeId)
  const csv = '\uFEFF' + [
    ['Boutique', movementStore?.name || 'StylePro Manager'],
    ['Rapport', 'Historique des mouvements de stock'],
    ['Généré le', new Date().toLocaleString('fr-DZ')],
    ['Nombre de mouvements', rows.length],
    [],
    ['Date', 'Article', 'SKU', 'Type', 'Variation', 'Motif'],
    ...rows
  ].map(row => row.map(cell).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `stylepro-mouvements-stock-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

function exportMovementHistoryPDF() {
  const rows = movementHistory.map(m => {
    const variant = posVariants.find(v => v.id === m.variant_id)
    const product = products.find(p => p.id === variant?.product_id)
    return {
      date: new Date(m.created_at).toLocaleString('fr-DZ'),
      article: product?.name || variant?.sku || 'Article inconnu',
      sku: variant?.sku || '',
      type: m.movement_type,
      quantity: `${Number(m.quantity_delta) > 0 ? '+' : ''}${m.quantity_delta}`,
      reason: m.reason || '—'
    }
  })
  const rowsHtml = rows.map(row => `<tr><td>${escapePrintHtml(row.date)}</td><td>${escapePrintHtml(row.article)}</td><td>${escapePrintHtml(row.sku)}</td><td>${escapePrintHtml(row.type)}</td><td>${escapePrintHtml(row.quantity)}</td><td>${escapePrintHtml(row.reason)}</td></tr>`).join('')
  const content = `<div class="summary-grid">
    <div class="summary-card"><span>Nombre de mouvements</span><strong>${rows.length}</strong></div>
    <div class="summary-card"><span>Articles concernés</span><strong>${new Set(rows.map(row => row.sku || row.article)).size}</strong></div>
  </div>
  <table><thead><tr><th>Date</th><th>Article</th><th>SKU</th><th>Type</th><th>Variation</th><th>Motif</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="6">Aucun mouvement enregistré.</td></tr>'}</tbody></table>
  <p>Rapport établi à partir de l’historique des mouvements chargé pour cette boutique.</p>`
  const store = stores.find(item => item.id === storeId)
  const opened = openPrintPreview({
    title: 'Rapport des mouvements de stock',
    storeName: store?.name || 'StylePro Manager',
    subtitle: `${rows.length} mouvement(s) · Devise boutique : ${store?.currency || 'DZD'}`,
    content,
    format: 'a4',
  })
  if (!opened) setError('Autorisez les fenêtres pop-up pour afficher l’aperçu du rapport.')
}

function playPOSScanSound() {
  try {
    const AudioContextClass = window.AudioContext
    if (!AudioContextClass) return

    const context = scannerAudioContextRef.current ?? new AudioContextClass()
    scannerAudioContextRef.current = context
    if (context.state === 'suspended') void context.resume()

    const now = context.currentTime
    const notes = [880, 1175]
    notes.forEach((frequency, index) => {
      const startAt = now + index * 0.105
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(frequency, startAt)
      gain.gain.setValueAtTime(0.0001, startAt)
      gain.gain.exponentialRampToValueAtTime(0.32, startAt + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.095)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(startAt)
      oscillator.stop(startAt + 0.1)
    })
  } catch {
    // Le son est facultatif : il ne doit jamais bloquer l'ajout au panier.
  }
}

function handleScannedCode(rawCode: string) {
  const code = rawCode.trim()
  if (!code || scannerBusyRef.current) return

  // Évite d'ajouter plusieurs fois le même article tant que son code reste devant l'objectif.
  const now = Date.now()
  if (code === lastScannedCodeRef.current && now - lastScannedAtRef.current < 1800) return
  lastScannedCodeRef.current = code
  lastScannedAtRef.current = now

  scannerBusyRef.current = true
  setScannerMessage('')

  try {
    const normalized = code.toLowerCase()

    const variant = posVariants.find(v =>
      v.active &&
      (
        v.sku.trim().toLowerCase() === normalized ||
(v.barcode ?? '').trim().toLowerCase() === normalized ||
(v.qr_token ?? '').trim().toLowerCase() === normalized
      )
    )

    if (!variant) {
      setScannerMessage(`Code introuvable : ${code}`)
      setError('')
      return
    }

    const product = products.find(
      p => p.id === variant.product_id && p.active
    )

    if (!product) {
      setScannerMessage('Produit inactif ou introuvable.')
      return
    }

    const stock = posStocks[variant.id] ?? 0
    const existing = posCart.find(i => i.variant_id === variant.id)
    const currentQuantity = existing?.quantity ?? 0

    if (stock <= currentQuantity) {
      setScannerMessage(`Stock insuffisant : ${product.name}`)
      return
    }

    const added = addPOSItem(variant)

if (added) {
  playPOSScanSound()
  setScannerMessage(`Article ajouté : ${product.name}`)
  setPosSearch('')
} else {
  setScannerMessage(`Ajout impossible : ${product.name}`)
}
  } finally {
    window.setTimeout(() => {
      scannerBusyRef.current = false
    }, 700)
  }
}

async function findProductByScannedCode(rawCode: string) {
  const code = rawCode.trim()
  if (!code || !storeId) return

  setScannerMessage('Recherche de l’article…')
  setScannedProductId(null)
  setScannedVariantId(null)

  try {
    // Refresh the POS cache if the scanner is opened before the sales module.
    if (posVariants.length === 0) await loadPOSData()

    const localVariant = posVariants.find(v =>
      v.active && (
        v.sku.trim().toLowerCase() === code.toLowerCase() ||
        (v.barcode ?? '').trim().toLowerCase() === code.toLowerCase() ||
        (v.qr_token ?? '').trim().toLowerCase() === code.toLowerCase()
      )
    )

    const fields = 'id,product_id,sku,barcode,qr_token,size,color,purchase_cost,sale_price,min_stock,active'
    const remoteMatches = localVariant ? [] : await Promise.all([
      supabase.from('product_variants').select(fields).eq('store_id', storeId).eq('active', true).eq('sku', code).maybeSingle(),
      supabase.from('product_variants').select(fields).eq('store_id', storeId).eq('active', true).eq('barcode', code).maybeSingle(),
      supabase.from('product_variants').select(fields).eq('store_id', storeId).eq('active', true).eq('qr_token', code).maybeSingle(),
    ])
    const variant = (localVariant ?? remoteMatches.map(result => result.data).find(Boolean)) as POSVariant | undefined

    if (!variant) {
      setScannerMessage(`Code introuvable : ${rawCode}`)
      return
    }

    let product = products.find(p => p.id === variant.product_id && p.active)
    if (!product) {
      const result = await supabase.from('products')
        .select('id,name,target_audience,description,category_id,brand_id,active')
        .eq('store_id', storeId)
        .eq('id', variant.product_id)
        .eq('active', true)
        .maybeSingle()
      if (result.error) throw result.error
      product = result.data as ProductRow | null ?? undefined
    }

    if (!product) {
      setScannerMessage('Produit inactif ou introuvable.')
      return
    }

    setPosVariants(current => current.some(item => item.id === variant.id) ? current : [...current, variant])
    setProducts(current => current.some(item => item.id === product!.id) ? current : [...current, product!])
    setScannedProductId(product.id)
    setScannedVariantId(variant.id)
    setScannerMessage(`Produit trouvé : ${product.name}`)
    setCatalogueScanCode('')
    setCurrentView('catalogue')
    void loadPOSData().catch(() => {})
  } catch (error) {
    setScannerMessage(error instanceof Error ? error.message : 'Recherche du code impossible.')
  }
}  

async function startPOSCamera() {
  if (scannerRef.current?.isScanning) return

  try {
    // Déverrouiller l'audio pendant le clic utilisateur pour autoriser le bip sur mobile.
    try {
      const AudioContextClass = window.AudioContext
      if (AudioContextClass) {
        const context = scannerAudioContextRef.current ?? new AudioContextClass()
        scannerAudioContextRef.current = context
        if (context.state === 'suspended') await context.resume()
      }
    } catch { /* Le scanner reste utilisable même si l'audio est bloqué. */ }

    setScannerMessage('')
    setError('')
    // Le conteneur doit être visible AVANT le démarrage : sinon certains téléphones
    // n'initialisent pas correctement le flux vidéo et la zone de lecture.
    setCameraOpen(true)
    await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()))

    const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode')
    const scanner = new Html5Qrcode(scannerElementId, {
      verbose: false,
      formatsToSupport: [
        Html5QrcodeSupportedFormats.QR_CODE,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.ITF,
      ],
    })
    scannerRef.current = scanner

    await scanner.start(
      { facingMode: 'environment' },
      {
        fps: 12,
        qrbox: (viewfinderWidth, viewfinderHeight) => {
          const size = Math.max(180, Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.78))
          return { width: size, height: size }
        },
        aspectRatio: 1,
      },
      decodedText => handleScannedCode(decodedText),
      () => {}
    )
  } catch (e) {
    const scanner = scannerRef.current
    if (scanner) {
      try { if (scanner.isScanning) await scanner.stop() } catch { /* ignore camera cleanup errors */ }
      try { scanner.clear() } catch { /* ignore camera cleanup errors */ }
    }
    scannerRef.current = null
    setCameraOpen(false)
    setScannerMessage(
      e instanceof Error
        ? `Impossible d'ouvrir la caméra : ${e.message}`
        : 'Impossible d’ouvrir la caméra.'
    )
  }
}

async function stopPOSCamera() {
  const scanner = scannerRef.current

  if (scanner) {
    try {
      if (scanner.isScanning) {
        await scanner.stop()
      }
      scanner.clear()
    } catch {
      // La caméra peut déjà être arrêtée.
    }
  }

  scannerRef.current = null
  setCameraOpen(false)
}

  function addPOSItem(v: POSVariant): boolean {
  const product = products.find(
    p => p.id === v.product_id && p.active
  )

  if (!product) {
    setError('Produit introuvable ou inactif.')
    return false
  }

  const stock = posStocks[v.id] ?? 0

  if (stock <= 0) {
    setError(`Stock nul pour ${product.name}.`)
    return false
  }

  const existing = posCart.find(i => i.variant_id === v.id)

  if (existing && existing.quantity >= stock) {
    setError('Stock insuffisant pour cette quantité.')
    return false
  }

  setError('')
  setLastReceipt(null)

  setPosCart(cart => {
    const old = cart.find(i => i.variant_id === v.id)

    if (old) {
      return cart.map(i =>
        i.variant_id === v.id
          ? { ...i, quantity: Math.min(i.quantity + 1, stock), stock }
          : i
      )
    }

    return [...cart, {
      variant_id: v.id,
      name: product.name,
      sku: v.sku,
      unit_price: Number(v.sale_price),
      quantity: 1,
      stock,
      size: v.size,
      color: v.color,
      discount_type: 'amount' as const,
      discount_value: 0
    }]
  })

  return true
}


  async function searchReturnSale() {
    if (!storeId) return
    const number = Number(returnSearch.trim())
    if (!returnSearch.trim() || !Number.isSafeInteger(number) || number <= 0) {
      setError('Saisissez un numéro de facture valide.')
      return
    }

    setReturnLoading(true)
    setError('')
    setMessage('')
    setReturnSale(null)
    setReturnLines([])

    try {
      const { data: sale, error: saleError } = await supabase
        .from('sales')
        .select('id,sale_number,total,status,created_at,currency')
        .eq('store_id', storeId)
        .eq('sale_number', number)
        .maybeSingle()

      if (saleError) throw saleError
      if (!sale) throw new Error('Facture introuvable dans cette boutique.')
      if (sale.status !== 'completed') {
        throw new Error('Cette facture n’est pas éligible à un retour.')
      }

      const { data: saleItems, error: itemsError } = await supabase
        .from('sale_items')
        .select('id,variant_id,quantity,unit_price,discount')
        .eq('store_id', storeId)
        .eq('sale_id', sale.id)

      if (itemsError) throw itemsError
      if (!saleItems?.length) throw new Error('Aucun article trouvé sur cette facture.')

      const saleItemIds = saleItems.map(item => item.id)
      const variantIds = [...new Set(saleItems.map(item => item.variant_id))]

      const [variantsResult, returnsResult] = await Promise.all([
        supabase.from('product_variants')
          .select('id,product_id,sku,size,color')
          .eq('store_id', storeId)
          .in('id', variantIds),
        supabase.from('return_items')
          .select('sale_item_id,quantity,return_id')
          .eq('store_id', storeId)
          .in('sale_item_id', saleItemIds)
      ])

      if (variantsResult.error) throw variantsResult.error
      if (returnsResult.error) throw returnsResult.error

      const variantRows = variantsResult.data ?? []
      const productIds = [...new Set(variantRows.map(v => v.product_id))]
      const { data: productRows, error: productsError } = await supabase
        .from('products')
        .select('id,name')
        .eq('store_id', storeId)
        .in('id', productIds)

      if (productsError) throw productsError

      const returnedByItem: Record<string, number> = {}
      for (const item of returnsResult.data ?? []) {
        returnedByItem[item.sale_item_id] =
          (returnedByItem[item.sale_item_id] ?? 0) + Number(item.quantity)
      }

      const variantsById = new Map(variantRows.map(v => [v.id, v]))
      const productsById = new Map((productRows ?? []).map(p => [p.id, p]))

      const lines: ReturnLine[] = saleItems.map(item => {
        const variant = variantsById.get(item.variant_id)
        const product = variant ? productsById.get(variant.product_id) : undefined
        const sold = Number(item.quantity)
        const already = returnedByItem[item.id] ?? 0
        const remaining = Math.max(0, sold - already)

        return {
          sale_item_id: item.id,
          variant_id: item.variant_id,
          name: product?.name ?? 'Article supprimé ou introuvable',
          sku: variant?.sku ?? '—',
          size: variant?.size ?? null,
          color: variant?.color ?? null,
          sold_quantity: sold,
          already_returned: already,
          unit_price: Number(item.unit_price) - (Number(item.discount ?? 0) / Math.max(1, Number(item.quantity))),
          remaining,
          quantity: 0,
          restock: true
        }
      })

      setReturnSale(sale as ReturnSale)
      setReturnLines(lines)
      setMessage(`Facture #${sale.sale_number} chargée.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de rechercher cette facture.')
    } finally {
      setReturnLoading(false)
    }
  }

  async function submitReturn() {
    if (!storeId || !returnSale) return
    if (returnBusy) return
    if (returnSale.status !== 'completed') {
      setError('Cette facture ne peut plus recevoir de retour.')
      return
    }

    for (const line of returnLines) {
      if (!Number.isSafeInteger(line.quantity) || line.quantity < 0) {
        setError('Les quantités de retour doivent être des entiers positifs ou zéro.')
        return
      }
      if (line.quantity > line.remaining) {
        setError('La quantité demandée dépasse la quantité encore retournable.')
        return
      }
    }

    const selected = returnLines.filter(line => line.quantity > 0)
    if (!selected.length) {
      setError('Sélectionnez au moins un article et une quantité.')
      return
    }

    setReturnBusy(true)
    setError('')
    setMessage('')

    try {
      const items = selected.map(line => ({
        sale_item_id: line.sale_item_id,
        quantity: line.quantity,
        restock: line.restock
      }))
      const reasonBase = returnReason.trim() || 'Retour produit'
      const reason = returnMode === 'exchange' ? `Échange — ${reasonBase}` : reasonBase
      // The refund method is part of the client idempotency scope so changing
      // the selected payment channel cannot reuse a key from another request.
      const requestPayload = { sale_id: returnSale.id, items, reason, refund_method: returnRefundMethod }

      if (!navigator.onLine) {
        const key = crypto.randomUUID()
        await enqueueSyncOperation({
          idempotency_key: key,
          store_id: storeId,
          table_name: 'returns',
          record_id: key,
          operation: 'upsert',
          payload: requestPayload,
        })
        setMessage(returnMode === 'exchange' ? 'Retour d’échange mis en attente. Attendez sa synchronisation avant de créer la vente de remplacement.' : 'Retour enregistré localement. Il sera traité automatiquement au retour de la connexion.')
      } else {
        const key = getStableIdempotencyKey(`pos-return:${storeId}`, requestPayload)
        const { data, error: rpcError } = await supabase.rpc('create_pos_return_paid_idempotent', {
          p_store_id: storeId, p_sale_id: returnSale.id, p_reason: reason,
          p_items: items, p_idempotency_key: key, p_refund_method: returnRefundMethod,
        })
        if (rpcError) throw rpcError
        const result = Array.isArray(data) ? data[0] : data
        if (!result?.return_id) throw new Error('Le retour n’a pas retourné de référence.')
        const refundTotal = Number(result.refund_total)
        setMessage(`${returnMode === 'exchange' ? 'Retour d’échange enregistré' : 'Retour enregistré'} — ${refundTotal.toLocaleString('fr-DZ', {
          minimumFractionDigits: 2, maximumFractionDigits: 2
        })} ${returnSale.currency || 'DZD'}`)
        if (returnMode === 'exchange') {
          setPendingExchange({ returnId: result.return_id, saleNumber: returnSale.sale_number, refundTotal, currency: returnSale.currency || 'DZD' })
        }
        await loadPOSData()
        await loadReturnHistory()
      }
      setReturnSale(null)
      setReturnLines([])
      setReturnSearch('')
      setReturnReason('Retour produit')
      setReturnRefundMethod('cash')
      setReturnMode('refund')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Échec de l’enregistrement du retour.')
    } finally {
      setReturnBusy(false)
    }
  }

  const loadReturnHistory = useCallback(async () => {
    if (!storeId) return
    setReturnHistoryLoading(true)
    try {
      const { data: returnRows, error: returnsError } = await supabase
        .from('returns')
        .select('id,sale_id,reason,total,refund_method,created_at')
        .eq('store_id', storeId)
        .order('created_at', { ascending: false })
        .limit(200)
      if (returnsError) throw returnsError
      const rows = returnRows ?? []
      if (!rows.length) {
        setReturnHistory([])
        return
      }
      const returnIds = rows.map(row => row.id)
      const saleIds = [...new Set(rows.map(row => row.sale_id))]
      const [salesResult, itemsResult] = await Promise.all([
        supabase.from('sales').select('id,sale_number,currency').eq('store_id', storeId).in('id', saleIds),
        supabase.from('return_items').select('return_id,quantity,restock').eq('store_id', storeId).in('return_id', returnIds),
      ])
      if (salesResult.error) throw salesResult.error
      if (itemsResult.error) throw itemsResult.error
      const salesById = new Map((salesResult.data ?? []).map(row => [row.id, row]))
      const itemsByReturn: Record<string, {count: number; quantity: number; restocked: number}> = {}
      for (const item of itemsResult.data ?? []) {
        const entry = itemsByReturn[item.return_id] ?? {count: 0, quantity: 0, restocked: 0}
        entry.count += 1
        entry.quantity += Number(item.quantity)
        if (item.restock) entry.restocked += Number(item.quantity)
        itemsByReturn[item.return_id] = entry
      }
      setReturnHistory(rows.map(row => {
        const sale = salesById.get(row.sale_id)
        const stats = itemsByReturn[row.id] ?? {count: 0, quantity: 0, restocked: 0}
        return {
          id: row.id, sale_id: row.sale_id, sale_number: Number(sale?.sale_number ?? 0),
          reason: row.reason, total: Number(row.total), refund_method: row.refund_method,
          created_at: row.created_at, item_count: stats.count, quantity: stats.quantity,
          restocked_quantity: stats.restocked, currency: sale?.currency || 'DZD',
        }
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de charger l’historique des retours.')
    } finally {
      setReturnHistoryLoading(false)
    }
  }, [storeId])

  useEffect(() => {
    if (currentView !== 'returns' || !storeId) return
    const timer = window.setTimeout(() => { void loadReturnHistory() }, 0)
    return () => window.clearTimeout(timer)
  }, [currentView, storeId, loadReturnHistory])

  const filteredReturnHistory = returnHistory.filter(row =>
    `#${row.sale_number} ${row.reason} ${row.refund_method}`.toLowerCase().includes(returnHistorySearch.trim().toLowerCase())
  )

  function exportReturnHistory() {
    const quote = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"'
    const rows = [
      ['Date', 'Facture', 'Motif', 'Mode', 'Articles', 'Quantité', 'Remis en stock', 'Montant', 'Devise'],
      ...filteredReturnHistory.map(row => [row.created_at, row.sale_number, row.reason, row.refund_method, row.item_count, row.quantity, row.restocked_quantity, row.total, row.currency]),
    ]
    const blob = new Blob(['\uFEFF' + rows.map(row => row.map(quote).join(';')).join('\r\n')], {type: 'text/csv;charset=utf-8'})
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'stylepro-historique-retours.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  async function printReturnReceipt(row: ReturnHistoryRow) {
    try {
      const { data: returnItems, error: itemError } = await supabase
        .from('return_items').select('sale_item_id,quantity,unit_refund,restock')
        .eq('store_id', storeId).eq('return_id', row.id)
      if (itemError) throw itemError
      const saleItemIds = (returnItems ?? []).map(item => item.sale_item_id)
      const { data: saleItems, error: saleItemError } = saleItemIds.length
        ? await supabase.from('sale_items').select('id,variant_id,unit_price,quantity,discount').eq('store_id', storeId).in('id', saleItemIds)
        : {data: [], error: null}
      if (saleItemError) throw saleItemError
      const variantIds = [...new Set((saleItems ?? []).map(item => item.variant_id))]
      const { data: variants, error: variantError } = variantIds.length
        ? await supabase.from('product_variants').select('id,product_id,sku,size,color').eq('store_id', storeId).in('id', variantIds)
        : {data: [], error: null}
      if (variantError) throw variantError
      const productIds = [...new Set((variants ?? []).map(item => item.product_id))]
      const { data: productRows, error: productError } = productIds.length
        ? await supabase.from('products').select('id,name').eq('store_id', storeId).in('id', productIds)
        : {data: [], error: null}
      if (productError) throw productError
      const variantsById = new Map((variants ?? []).map(item => [item.id, item]))
      const productsById = new Map((productRows ?? []).map(item => [item.id, item]))
      const saleItemsById = new Map((saleItems ?? []).map(item => [item.id, item]))
      const lines = (returnItems ?? []).map(item => {
        const saleItem = saleItemsById.get(item.sale_item_id)
        const variant = saleItem ? variantsById.get(saleItem.variant_id) : undefined
        const product = variant ? productsById.get(variant.product_id) : undefined
        return `<tr><td>${escapePrintHtml(product?.name || 'Article')}</td><td>${escapePrintHtml(variant?.sku || '—')}</td><td>${escapePrintHtml([variant?.size, variant?.color].filter(Boolean).join(' · ') || '—')}</td><td>${Number(item.quantity)}</td><td>${escapePrintHtml(Number(item.unit_refund).toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' ' + row.currency)}</td><td>${item.restock ? 'Oui' : 'Non'}</td></tr>`
      }).join('')
      const content = `<div class="summary-grid"><div class="summary-card"><span>Facture d’origine</span><strong>#${row.sale_number}</strong></div><div class="summary-card"><span>Montant remboursé</span><strong>${escapePrintHtml(row.total.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' ' + row.currency)}</strong></div><div class="summary-card"><span>Mode</span><strong>${escapePrintHtml(row.refund_method)}</strong></div></div><p><strong>Motif :</strong> ${escapePrintHtml(row.reason)}</p><p><strong>Date :</strong> ${escapePrintHtml(new Date(row.created_at).toLocaleString('fr-DZ'))}</p><table><thead><tr><th>Article</th><th>SKU</th><th>Variante</th><th>Qté</th><th>Prix remboursé</th><th>Remis en stock</th></tr></thead><tbody>${lines}</tbody></table>`
      openPrintPreview({title: 'Reçu de retour', storeName: stores.find(store => store.id === storeId)?.name || 'StylePro Manager', subtitle: `Retour facture #${row.sale_number} · ${row.currency}`, content, format: 'a4'})
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible de préparer le reçu de retour.')
    }
  }

  async function loadSalesHistory() {
    if (!storeId) return
    setSalesHistoryLoading(true)
    setError('')
    try {
      let query = supabase
        .from('sales')
        .select('id,sale_number,total,status,created_at,currency,customer_id')
        .eq('store_id', storeId)
        .order('created_at', { ascending: false })
        .limit(250)

      const searchTerm = salesHistorySearch.trim()
      if (salesHistoryFrom && salesHistoryTo && salesHistoryFrom > salesHistoryTo) throw new Error('La date de début doit précéder la date de fin.')
      if (searchTerm && /^[0-9]+$/.test(searchTerm)) query = query.eq('sale_number', Number(searchTerm))
      if (salesHistoryFrom) query = query.gte('created_at', new Date(`${salesHistoryFrom}T00:00:00`).toISOString())
      if (salesHistoryTo) query = query.lt('created_at', new Date(new Date(`${salesHistoryTo}T00:00:00`).getTime() + 86400000).toISOString())
      if (salesHistoryStatus !== 'all') query = query.eq('status', salesHistoryStatus)

      const { data, error } = await query
      if (error) throw error
      const customerById = new Map(posCustomers.map(customer => [customer.id, `${customer.full_name} ${customer.phone || ''}`.toLowerCase()]))
      const rows = (data ?? []) as typeof salesHistory
      setSalesHistory(searchTerm && !/^[0-9]+$/.test(searchTerm)
        ? rows.filter(sale => (customerById.get(sale.customer_id || '') || '').includes(searchTerm.toLowerCase()))
        : rows)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger les factures.')
    } finally {
      setSalesHistoryLoading(false)
    }
  }

  async function finishPOS() {
    if (!storeId || posCart.length === 0) { setError('Le panier est vide.'); return }
    if (!activeCashSessionId) {
      setError(navigator.onLine
        ? 'Ouvrez votre caisse et saisissez le fond de départ avant de valider une vente.'
        : 'Ouvrez la caisse avant de passer hors ligne. Une session active est nécessaire pour enregistrer et synchroniser les paiements.')
      return
    }
    if (posCart.some(item => !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > item.stock)) {
      setError('Vérifiez les quantités : elles doivent être entières et ne pas dépasser le stock disponible.')
      return
    }
    if (posPaymentMethod === 'cash' && posCashValue < posPaymentTotal) {
      setError('Le montant reçu en espèces est insuffisant pour valider la vente.')
      return
    }
    if (posPaymentMethod === 'mixed' && (
      Math.round(posPaidValue * 100) !== Math.round(posPaymentTotal * 100)
      || posCashValue <= 0
      || posCardValue <= 0
    )) {
      setError('Le paiement mixte doit correspondre exactement au total, avec des montants positifs en espèces et par carte.')
      return
    }
    setPosBusy(true)
    setError('')
    setMessage('')
    try {
      const items = posCart.map(i => ({
        variant_id: i.variant_id,
        quantity: i.quantity,
        discount: getPOSLineDiscount(i)
      }))
      const customerId = posCustomerId || null
      const requestPayload = { items, customer_id: customerId }

      if (!navigator.onLine) {
        const key = crypto.randomUUID()
        await enqueueSyncOperation({
          idempotency_key: key,
          store_id: storeId,
          table_name: 'sales',
          record_id: key,
          operation: 'upsert',
          payload: { ...requestPayload, payment_method: posPaymentMethod, cash_amount: posPaymentMethod === 'cash' ? posPaymentTotal : posCashValue, card_amount: posPaymentMethod === 'card' ? posPaymentTotal : posCardValue, cash_session_id: activeCashSessionId },
        })
        setMessage('Vente enregistrée localement. Elle sera envoyée automatiquement au retour de la connexion.')
      } else {
        const key = getStableIdempotencyKey(`pos-sale:${storeId}`, requestPayload)
        const { data, error } = await supabase.rpc('create_pos_sale_paid_idempotent', {
          p_store_id: storeId,
          p_items: items,
          p_customer_id: customerId,
          p_idempotency_key: key,
          p_cash_session_id: activeCashSessionId,
          p_payment_method: posPaymentMethod,
          p_cash_amount: posPaymentMethod === 'cash' ? posPaymentTotal : posCashValue,
          p_card_amount: posPaymentMethod === 'card' ? posPaymentTotal : posCardValue,
        })
        if (error) throw error
        const row = Array.isArray(data) ? data[0] : data
        if (!row || row.sale_number == null) throw new Error('La vente n’a pas retourné de numéro de reçu.')
        localStorage.removeItem(`stylepro:idempotency:pos-sale:${storeId}:${operationFingerprint(requestPayload)}`)
        setLastReceipt({sale_number: Number(row.sale_number), total: Number(row.total)})
        setMessage(`Vente #${row.sale_number} enregistrée avec succès.`)
        await Promise.all([loadPOSData(), loadProducts()])
      }
      setPosCart([])
      setPosCustomerId('')
      setPosCashReceived('')
      setPosCardAmount('')
      setPosPaymentMethod('cash')
    } catch (e) {
      const message = e && typeof e === 'object' && 'message' in e && typeof e.message === 'string'
        ? e.message
        : e instanceof Error ? e.message : 'Échec de la vente.'
      setError(message)
    } finally {
      setPosBusy(false)
    }
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setLoading(true)

    try {
      if (authMode === 'forgot') {
        const email = login.trim()
        if (!email || !email.includes('@')) {
          throw new Error('Saisissez une adresse e-mail valide.')
        }
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        })
        if (error) throw error
        setMessage('Si cette adresse est associée à un compte, un lien de réinitialisation sera envoyé.')
      } else if (authMode === 'reset') {
        if (password.length < 8) throw new Error('Le nouveau mot de passe doit contenir au moins 8 caractères.')
        if (password !== confirmPassword) throw new Error('Les deux mots de passe ne correspondent pas.')
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        setPassword('')
        setConfirmPassword('')
        setAuthMode('login')
        setMessage('Mot de passe modifié avec succès. Vous pouvez vous connecter.')
        window.history.replaceState(null, '', window.location.pathname)
      } else {
        const identifier = login.trim()
        const email = identifier.toLowerCase() === 'admin'
          ? ADMIN_EMAIL?.trim()
          : identifier

        if (!email) {
          throw new Error('Configurez VITE_ADMIN_EMAIL dans .env.local ou utilisez votre adresse e-mail.')
        }

        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (error) throw error
        setMessage('Connexion réussie.')
        setPassword('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue.')
    } finally {
      setLoading(false)
    }
  }

  async function createStore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!storeName.trim()) return

    setLoading(true)
    setError('')
    setMessage('')

    try {
      const { data, error } = await supabase.rpc('create_store', {
        p_name: storeName.trim(),
        p_currency: 'DZD',
      })

      if (error) throw error

      const createdId = data as string
      setStoreName('')
      await loadStores()
      setStoreId(createdId)
      setMessage('Boutique créée avec succès.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.')
    } finally {
      setLoading(false)
    }
  }

  
function addVariantDraft() {
  setVariantDrafts(current => [
    ...current,
    {
      sku: '',
      barcode: '',
      size: '',
      color: '',
      purchase_cost: '0',
      sale_price: '',
      min_stock: '0',
    },
  ])
}

function duplicateVariantDraft(index: number) {
  setVariantDrafts(current => {
    const source = current[index]
    if (!source) return current

    const copy: VariantDraft = {
      ...source,
      sku: '',
      barcode: '',
    }

    return [...current, copy]
  })
}

function updateVariantDraft(
  index: number,
  field: keyof VariantDraft,
  value: string
) {
  setVariantDrafts(current =>
    current.map((variant, i) =>
      i === index ? { ...variant, [field]: value } : variant
    )
  )
}

function resetProductForm() {
  setEditingProductId(null)
  setProductName('')
  setProductDescription('')
  setProductImageFiles([])
  setProductGalleryUrls([])
  setProductImageUrl('')
  setProductImageRemove(false)
  setTargetAudience('women')
  setCategoryId('')
  setBrandId('')
  setVariantDrafts([{
    sku: '',
    barcode: '',
    size: '',
    color: '',
    purchase_cost: '0',
    sale_price: '',
    min_stock: '0',
  }])
  setShowProductForm(false)
}


async function openProductEditor(productId: string, duplicate = false) {
  if (!storeId) return

  setError('')
  setMessage('')
  setLoading(true)

  try {
    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id,name,description,target_audience,category_id,brand_id,image_url,active')
      .eq('id', productId)
      .eq('store_id', storeId)
      .single()

    if (productError) throw productError

    const { data: variants, error: variantsError } = await supabase
      .from('product_variants')
      .select('id,sku,barcode,size,color,purchase_cost,sale_price,min_stock,active')
      .eq('product_id', productId)
      .eq('store_id', storeId)
      .order('sku')

    if (variantsError) throw variantsError

    setProductName(product.name ?? '')
    setProductDescription(product.description ?? '')
    setProductImageFiles([])
    const { data: galleryFiles } = await supabase.storage.from('product-images').list(`${storeId}/${product.id}`, { limit: 30, sortBy: { column: 'name', order: 'asc' } })
    const galleryUrls = (galleryFiles ?? []).filter(file => file.name && !file.name.startsWith('.')).map(file => supabase.storage.from('product-images').getPublicUrl(`${storeId}/${product.id}/${file.name}`).data.publicUrl)
    setProductGalleryUrls(duplicate ? [] : [...new Set([...(product.image_url ? [product.image_url] : []), ...galleryUrls])])
    setProductImageUrl(duplicate ? '' : (product.image_url ?? ''))
    setProductImageRemove(false)
    setTargetAudience(product.target_audience ?? 'women')
    setCategoryId(product.category_id ?? '')
    setBrandId(product.brand_id ?? '')

    setVariantDrafts((variants ?? []).map(variant => ({
      ...(duplicate ? {} : { id: variant.id }),
      sku: duplicate ? '' : (variant.sku ?? ''),
      barcode: duplicate ? '' : (variant.barcode ?? ''),
      size: variant.size ?? '',
      color: variant.color ?? '',
      purchase_cost: String(variant.purchase_cost ?? 0),
      sale_price: String(variant.sale_price ?? ''),
      min_stock: String(variant.min_stock ?? 0),
    })))

    setEditingProductId(duplicate ? null : product.id)
    if (duplicate) {
      setProductName(`${product.name} - Copie`)
    }
    setShowProductForm(true)
    setMessage(duplicate
      ? 'Copie préparée : vérifiez les SKU et codes-barres avant l’enregistrement.'
      : 'Produit chargé. Modifiez les champs puis enregistrez.')
  } catch (err) {
    setError(err instanceof Error ? err.message : 'Impossible de charger le produit.')
  } finally {
    setLoading(false)
  }
}


async function toggleOnlineVisibility(product: ProductRow) {
  if (!storeId || !user || !product.active) return
  const nextVisible = !product.online_visible
  setError('')
  setMessage('')
  try {
    const { data: updated, error: updateError } = await supabase
      .from('products')
      .update({ online_visible: nextVisible })
      .eq('id', product.id)
      .eq('store_id', storeId)
      .select('id,online_visible')
      .single()
    if (updateError) throw updateError
    setProducts(current => current.map(item =>
      item.id === product.id ? { ...item, online_visible: updated.online_visible } : item
    ))
    setMessage(nextVisible
      ? `« ${product.name} » ajouté à la Landing Page.`
      : `« ${product.name} » retiré de la Landing Page. Il reste dans le catalogue et le stock.`)
  } catch (err) {
    setError(err instanceof Error ? `Mise à jour boutique en ligne : ${err.message}` : 'Impossible de modifier la visibilité en ligne.')
  }
}

async function archiveProduct(product: ProductRow) {
  if (!storeId || !user || !product.active) return

  const confirmed = window.confirm(
    `Archiver le produit « ${product.name} » ?\n\n` +
    "Le produit sera désactivé avec ses variantes. " +
    "L'historique des ventes et du stock sera conservé."
  )

  if (!confirmed) return

  setLoading(true)
  setError("")
  setMessage("")

  try {
    const { error: archiveError } = await supabase.rpc(
      "archive_product",
      {
        p_product_id: product.id,
        p_store_id: storeId,
      }
    )

    if (archiveError) {
      throw new Error(archiveError.message)
    }

    await loadProducts()
    setMessage(`Le produit « ${product.name} » a été archivé.`)
  } catch (err) {
    setError(
      err instanceof Error
        ? `Échec de l'archivage : ${err.message}`
        : "Impossible d'archiver le produit."
    )
  } finally {
    setLoading(false)
  }
}

async function restoreProduct(product: ProductRow) {
  if (!storeId || !user || product.active) return

  const confirmed = window.confirm(
    `Restaurer le produit « ${product.name} » ?\n\n` +
    "Le produit et ses variantes seront réactivés."
  )

  if (!confirmed) return

  setLoading(true)
  setError("")
  setMessage("")

  try {
    const { error: restoreError } = await supabase.rpc(
      "restore_product",
      {
        p_product_id: product.id,
        p_store_id: storeId,
      }
    )

    if (restoreError) throw restoreError

    await loadProducts()
    setMessage(`Le produit « ${product.name} » a été restauré.`)
  } catch (err) {
    setError(
      err instanceof Error
        ? `Échec de la restauration : ${err.message}`
        : "Impossible de restaurer le produit."
    )
  } finally {
    setLoading(false)
  }
}

async function saveProduct(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()

  if (!user || !storeId) {
    setError('Connectez-vous et sélectionnez une boutique.')
    return
  }

  if (!productName.trim() || variantDrafts.length === 0) {
    setError('Le nom du produit et au moins une variante sont obligatoires.')
    return
  }

  const seenSkus = new Set<string>()
  const seenBarcodes = new Set<string>()

  for (const variant of variantDrafts) {
    const sku = variant.sku.trim()
    const barcode = variant.barcode.trim()
    const cost = Number(variant.purchase_cost)
    const price = Number(variant.sale_price)
    const minStock = Number(variant.min_stock)

    if (!sku || !variant.sale_price.trim()) {
      setError('Chaque variante doit avoir un SKU et un prix de vente.')
      return
    }

    if (
      !Number.isFinite(cost) || cost < 0 ||
      !Number.isFinite(price) || price < 0 ||
      !Number.isInteger(minStock) || minStock < 0
    ) {
      setError('Vérifiez les prix et le seuil de stock de chaque variante.')
      return
    }

    if (seenSkus.has(sku)) {
      setError(`Le SKU ${sku} est répété dans le formulaire.`)
      return
    }
    seenSkus.add(sku)

    if (barcode && seenBarcodes.has(barcode)) {
      setError(`Le code-barres ${barcode} est répété dans le formulaire.`)
      return
    }
    if (barcode) seenBarcodes.add(barcode)
  }

  setSavingProduct(true)
  setError('')
  setMessage('')


  try {
    const wasEditing = Boolean(editingProductId)
    let savedProductId: string

    const productPayload = {
      store_id: storeId,
      name: productName.trim(),
      description: productDescription.trim() || null,
      target_audience: targetAudience,
      category_id: categoryId || null,
      brand_id: brandId || null,
    }

    if (editingProductId) {
      const { data: updatedProduct, error: productError } = await supabase
        .from('products')
        .update(productPayload)
        .eq('id', editingProductId)
        .eq('store_id', storeId)
        .select('id')
        .single()

      if (productError) throw productError
      if (!updatedProduct) {
        throw new Error("Produit introuvable ou modification non autorisée.")
      }

      savedProductId = updatedProduct.id
    } else {
      const { data: newProduct, error: productError } = await supabase
        .from('products')
        .insert({ ...productPayload, active: true })
        .select('id')
        .single()

      if (productError) throw productError
      if (!newProduct) {
        throw new Error("La création du produit a échoué.")
      }

      savedProductId = newProduct.id
    }

    if (productImageFiles.length) {
      const uploadedUrls: string[] = []
      for (const imageFile of productImageFiles) {
        if (!imageFile.type.startsWith('image/')) throw new Error('Tous les fichiers doivent être des images.')
        if (imageFile.size > 5 * 1024 * 1024) throw new Error('Chaque photo ne doit pas dépasser 5 Mo.')
        const extension = imageFile.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
        const objectPath = `${storeId}/${savedProductId}/${crypto.randomUUID()}.${extension}`
        const { error: uploadError } = await supabase.storage.from('product-images').upload(objectPath, imageFile, {
          cacheControl: '3600', contentType: imageFile.type, upsert: false,
        })
        if (uploadError) throw uploadError
        uploadedUrls.push(supabase.storage.from('product-images').getPublicUrl(objectPath).data.publicUrl)
      }
      if (!productImageUrl && uploadedUrls[0]) {
        const { error: imageUpdateError } = await supabase.from('products').update({ image_url: uploadedUrls[0] }).eq('id', savedProductId).eq('store_id', storeId)
        if (imageUpdateError) throw imageUpdateError
      }
    } else if (productImageRemove) {
      const { error: imageRemoveError } = await supabase.from('products').update({ image_url: null }).eq('id', savedProductId).eq('store_id', storeId)
      if (imageRemoveError) throw imageRemoveError
    }

    const variantPayload = (variant: VariantDraft) => ({
      store_id: storeId,
      product_id: savedProductId,
      sku: variant.sku.trim(),
      barcode: variant.barcode.trim() || makeInternalBarcode(variant.sku),
      size: variant.size.trim() || null,
      color: variant.color.trim() || null,
      purchase_cost: Number(variant.purchase_cost),
      sale_price: Number(variant.sale_price),
      min_stock: Number(variant.min_stock),
    })

    if (wasEditing) {
      // Mettre à jour les variantes existantes sans changer leurs IDs.
      for (const variant of variantDrafts.filter(v => v.id)) {
        const { data: updatedVariant, error: updateError } = await supabase
          .from('product_variants')
          .update(variantPayload(variant))
          .eq('id', variant.id!)
          .eq('store_id', storeId)
          .eq('product_id', savedProductId)
          .select('id')
          .maybeSingle()

        if (updateError) throw updateError
        if (!updatedVariant) {
          throw new Error(
            `Variante ${variant.sku} introuvable ou modification non autorisée.`
          )
        }
      }
    }

    // En mode création/duplication, toutes les variantes sont nouvelles.
    // En mode édition, seules les variantes sans ID sont insérées.
    const variantsToInsert = wasEditing
      ? variantDrafts.filter(v => !v.id)
      : variantDrafts

    if (variantsToInsert.length > 0) {
      const { error: variantError } = await supabase
        .from('product_variants')
        .insert(
          variantsToInsert.map(variant => ({
            ...variantPayload(variant),
            active: true,
          }))
        )

      if (variantError) {
        if (!wasEditing) {
          // Nettoyage du produit créé si l'insertion des variantes échoue.
          const { error: cleanupError } = await supabase
            .from('products')
            .delete()
            .eq('id', savedProductId)
            .eq('store_id', storeId)

          if (cleanupError) {
            throw new Error(
              `Variantes non enregistrées : ${variantError.message}. ` +
              `Nettoyage échoué : ${cleanupError.message}. ` +
              `Vérifiez le produit ${savedProductId}.`
            )
          }
        }

        throw variantError
      }
    }


    resetProductForm()
    setMessage(
      (wasEditing
        ? 'Produit et variantes modifiés avec succès.'
        : 'Produit et variantes enregistrés avec succès.')
    )

    await Promise.all([
      loadProducts(),
      loadProductOptions(),
    ])
  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : 'Impossible d’enregistrer le produit.'
    )
  } finally {
    setSavingProduct(false)
  }
}


  
const loadPromotions = useCallback(async () => {
  if (!storeId) {
    setPromotions([])
    setPromotionProductIdsByPromotion({})
    setPromotionLoading(false)
    return
  }

  setPromotionLoading(true)

  try {
    const { data, error: loadError } = await supabase
      .from('promotions')
      .select(
        'id,store_id,name,description,discount_type,discount_value,start_at,end_at,is_active,created_at'
      )
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })

    if (loadError) throw loadError

    const loadedPromotions = (data ?? []) as PromotionRow[]
    const grouped: Record<string, string[]> = {}

    if (loadedPromotions.length > 0) {
      const promotionIds = loadedPromotions.map(p => p.id)

      const { data: links, error: linksError } = await supabase
        .from('promotion_products')
        .select('promotion_id,product_id')
        .eq('store_id', storeId)
        .in('promotion_id', promotionIds)

      if (linksError) throw linksError

      for (const link of links ?? []) {
        const promotionId = String(link.promotion_id)
        const productId = String(link.product_id)

        if (!grouped[promotionId]) {
          grouped[promotionId] = []
        }

        if (!grouped[promotionId].includes(productId)) {
          grouped[promotionId].push(productId)
        }
      }
    }

    // Publier les deux états seulement après un chargement complet.
    setPromotions(loadedPromotions)
    setPromotionProductIdsByPromotion(grouped)
  } catch (err) {
    setPromotions([])
    setPromotionProductIdsByPromotion({})

    setError(
      `Chargement des promotions : ${
        err instanceof Error ? err.message : 'Erreur inattendue.'
      }`
    )
  } finally {
    setPromotionLoading(false)
  }
}, [storeId])


  useEffect(() => {
    if (user && storeId && ['promotions', 'sales'].includes(currentView)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Load promotion data when its screen becomes active.
      void loadPromotions()
    }
  }, [user, storeId, currentView, loadPromotions])

  function resetPromotionForm() {
    setPromotionEditingId(null)
    setPromotionName('')
    setPromotionDescription('')
    setPromotionType('percent')
    setPromotionValue('10')
    setPromotionStart('')
    setPromotionEnd('')
    setPromotionActive(false)
    setPromotionProductIds([])
    setPromotionSearch('')
  }

  async function savePromotion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!storeId) {
      setError('Sélectionnez une boutique avant de créer une promotion.')
      return
    }

    const value = Number(promotionValue)
    const start = new Date(promotionStart)
    const end = new Date(promotionEnd)

    if (!promotionName.trim()) {
      setError('Le nom de la promotion est obligatoire.')
      return
    }

    if (
      !Number.isFinite(value) ||
      value <= 0 ||
      (promotionType === 'percent' && value > 100)
    ) {
      setError('Valeur de remise invalide.')
      return
    }

    if (
      !promotionStart ||
      !promotionEnd ||
      !Number.isFinite(start.getTime()) ||
      !Number.isFinite(end.getTime()) ||
      end <= start
    ) {
      setError('Vérifiez les dates de début et de fin.')
      return
    }

    if (promotionProductIds.length === 0) {
      setError('Sélectionnez au moins un produit.')
      return
    }

    setPromotionSaving(true)
    setError('')
    setMessage('')

    try {
      const { data: promotionId, error: saveError } = await supabase.rpc(
        'save_promotion_with_products',
        {
          p_promotion_id: promotionEditingId,
          p_store_id: storeId,
          p_name: promotionName.trim(),
          p_description: promotionDescription.trim() || null,
          p_discount_type: promotionType,
          p_discount_value: value,
          p_start_at: start.toISOString(),
          p_end_at: end.toISOString(),
          p_is_active: promotionActive,
          p_product_ids: promotionProductIds,
        }
      )

      if (saveError) throw saveError

      if (!promotionId) {
        throw new Error(
          'La base de données n’a retourné aucun identifiant de promotion.'
        )
      }

      setMessage(
        promotionEditingId ? 'Promotion modifiée.' : 'Promotion créée.'
      )

      resetPromotionForm()
      await loadPromotions()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer la promotion.'
      )
    } finally {
      setPromotionSaving(false)
    }
  }

  async function editPromotion(promotion: PromotionRow) {
    setError('')
    setMessage('')
    const { data, error: linksError } = await supabase
      .from('promotion_products')
      .select('product_id')
      .eq('promotion_id', promotion.id)
      .eq('store_id', storeId)

    if (linksError) {
      setError(`Chargement des produits de la promotion : ${linksError.message}`)
      return
    }

    const toLocalInput = (iso: string) => {
      const date = new Date(iso)
      const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
      return local.toISOString().slice(0, 16)
    }

    setPromotionEditingId(promotion.id)
    setPromotionName(promotion.name)
    setPromotionDescription(promotion.description ?? '')
    setPromotionType(promotion.discount_type)
    setPromotionValue(String(promotion.discount_value))
    setPromotionStart(toLocalInput(promotion.start_at))
    setPromotionEnd(toLocalInput(promotion.end_at))
    setPromotionActive(promotion.is_active)
    setPromotionProductIds((data ?? []).map(row => row.product_id))
    setCurrentView('promotions')
  }

  async function togglePromotion(promotion: PromotionRow) {
    setError('')
    setMessage('')
    const { error: updateError } = await supabase
      .from('promotions')
      .update({ is_active: !promotion.is_active, updated_at: new Date().toISOString() })
      .eq('id', promotion.id)
      .eq('store_id', storeId)

    if (updateError) {
      setError(`Modification du statut : ${updateError.message}`)
      return
    }

    setMessage(promotion.is_active ? 'Promotion désactivée.' : 'Promotion activée.')
    await loadPromotions()
  }

  async function signOut() {
    setError('')
    const { error } = await supabase.auth.signOut()
    if (error) setError(error.message)
  }

  async function loadLabelVariants() {
  if (!storeId) {
    setLabelVariants([])
    setLabelError('Sélectionnez une boutique.')
    return
  }

  setLabelLoading(true)
  const QRCode = (await import('qrcode')).default
  setLabelError('')

  try {
    const { data, error } = await supabase
      .from('product_variants')
      .select('id,product_id,sku,barcode,qr_token,size,color,sale_price,active')
      .eq('store_id', storeId)
      .eq('active', true)
      .order('sku')

    if (error) throw error

    const activeProducts = new Set(
      products.filter(product => product.active).map(product => product.id)
    )

    let variants = ((data ?? []) as POSVariant[])
      .filter(variant => activeProducts.has(variant.product_id))

    // Generate and persist internal codes only when no supplier barcode exists.
    variants = await Promise.all(variants.map(async variant => {
      if (variant.barcode?.trim() && !variant.barcode.startsWith('SP-')) return variant
      const generatedBarcode = makeInternalBarcode(variant.sku)
      const { data: barcodeRow, error: barcodeError } = await supabase
        .from('product_variants')
        .update({ barcode: generatedBarcode })
        .eq('id', variant.id)
        .eq('store_id', storeId)
        .select('id')
        .maybeSingle()
      if (barcodeError) throw new Error('Code-barres ' + variant.sku + ' : ' + barcodeError.message)
      if (!barcodeRow) throw new Error('Impossible d’enregistrer le code-barres de ' + variant.sku + '. Vérifiez les droits de modification.')
      return { ...variant, barcode: generatedBarcode }
    }))

    setLabelVariants(variants)
    const images: Record<string, string> = {}
    const barcodeImages: Record<string, string> = {}
    for (const variant of variants) {
      const token = variant.qr_token || variant.sku
      if (token) images[variant.id] = await QRCode.toDataURL(token, { width: 180, margin: 1, errorCorrectionLevel: 'M' })
      if (variant.barcode) barcodeImages[variant.id] = ean13DataUrl(variant.barcode)
    }
    setLabelImages(images)
    setLabelBarcodeImages(barcodeImages)
  } catch (error) {
    setLabelError(
      error instanceof Error ? error.message : 'Impossible de charger les étiquettes.'
    )
  } finally {
    setLabelLoading(false)
  }
}


  async function createMobileScannerSession() {
    if (!user || !storeId || mobileBusy) return
    setMobileBusy(true)
    setError('')
    setScannerMessage('Création de la session mobile…')

    try {
      // Fermer proprement une éventuelle session précédente.
      if (mobileSession) await closeMobileScannerSession()

      const { data, error } = await supabase
        .from('mobile_scanner_sessions')
        .insert({ store_id: storeId, created_by: user.id })
        .select('id,session_token,expires_at')
        .single()

      if (error) throw error

      const session = data as {
        id: string
        session_token: string
        expires_at: string
      }

      const channel = supabase
        .channel(`mobile-scanner-${session.id}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'mobile_scanner_events',
            filter: `session_id=eq.${session.id}`,
          },
          (payload) => {
            const event = payload.new as {
              scanned_code?: string
              session_id?: string
            }
            if (event.session_id === session.id && event.scanned_code) {
              handleScannedCode(event.scanned_code)
            }
          }
        )

      mobileChannelRef.current = channel
      const subscription = await new Promise<string>((resolve) => {
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED') resolve(status)
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            resolve(status)
          }
        })
      })

      if (subscription !== 'SUBSCRIBED') {
        await supabase.removeChannel(channel)
        mobileChannelRef.current = null
        await supabase
          .from('mobile_scanner_sessions')
          .update({ status: 'closed' })
          .eq('id', session.id)
        throw new Error('Realtime indisponible. Vérifiez la publication Supabase et les droits SELECT.')
      }

      const url = new URL(window.location.href)
      url.search = ''
      url.searchParams.set('mobileScanner', '1')
      url.searchParams.set('session', session.id)
      url.searchParams.set('token', session.session_token)

      const QRCode = (await import('qrcode')).default
      const dataUrl = await QRCode.toDataURL(url.toString(), {
        width: 300,
        margin: 2,
        errorCorrectionLevel: 'M',
      })

      setMobileSession(session)
      setMobileQr(dataUrl)
      setScannerMessage('Session mobile active. Scannez le QR avec votre téléphone.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création de session impossible.')
    } finally {
      setMobileBusy(false)
    }
  }

  async function closeMobileScannerSession() {
    const channel = mobileChannelRef.current
    mobileChannelRef.current = null
    if (channel) await supabase.removeChannel(channel)

    if (mobileSession) {
      const { error } = await supabase
        .from('mobile_scanner_sessions')
        .update({ status: 'closed' })
        .eq('id', mobileSession.id)

      if (error) setError(`Fermeture de session : ${error.message}`)
    }

    setMobileSession(null)
    setMobileQr('')
    setScannerMessage('Session mobile fermée.')
  }

  useEffect(() => {
    return () => {
      if (mobileChannelRef.current) {
        void supabase.removeChannel(mobileChannelRef.current)
        mobileChannelRef.current = null
      }
    }
  }, [])

  const [catalogueLayout, setCatalogueLayout] = useState<'grid' | 'table'>('table')

  const filteredProducts = products.filter(product => {
    const categoryName = categories.find(item => item.id === product.category_id)?.name ?? ''
    const brandName = brands.find(item => item.id === product.brand_id)?.name ?? ''
    const query = search.trim().toLocaleLowerCase()
    const searchableText = `${product.name} ${product.target_audience} ${categoryName} ${brandName}`.toLocaleLowerCase()
    return searchableText.includes(query)
  })

  if (!ready) {
    

  return (
      <main className="center">
        <RefreshCw className="spin" size={22} />
        <span>Préparation de votre espace…</span>
      </main>
    )
  }

  if (
    user &&
    new URLSearchParams(window.location.search).get('mobileScanner') === '1'
  ) {
    return (
      <MobileScanner
        userId={user.id}
        onClose={() => {
          window.location.href = window.location.pathname
        }}
      />
    )
  }

  return (
    <main
    className={`app ${dark ? 'dark' : ''}`}
  style={{
    '--primary': accentColors[accent].primary,
    '--primary-hover': accentColors[accent].hover,
  } as CSSProperties}
>
      {user && storeId && <StyleProAssistant key={`${storeId}:${user.id}`} storeId={storeId} storeName={stores.find(store => store.id === storeId)?.name || 'Votre boutique'} userId={user.id} language={language} currentView={currentView} />}
      <header className="topbar">
        {user && (
          <button
            type="button"
            className="mobile-menu-toggle"
            aria-label={mobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(value => !value)}
          >
            {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        )}
        <a className="brand" href="#" aria-label="StylePro Manager">
          <div className="brand-icon"><Shirt size={25} /></div>
          <div className="brand-copy">
            <strong>StylePro <span>Manager</span></strong>
            <small>FASHION RETAIL MANAGEMENT</small>
          </div>
        </a>

        {user && storeId && (
          <div className="topbar-store">
            <Store size={17} />
            <span>{stores.find(store => store.id === storeId)?.name || 'Votre boutique'}</span>
          </div>
        )}

        <div className="header-actions">
          <label className="language-switch" aria-label="Language / اللغة">
            <span>🌐</span>
            <select value={language} onChange={event => setLanguage(event.target.value as AppLanguage)}>
              <option value="fr">Français</option>
              <option value="ar">العربية</option>
            </select>
          </label>
          <label className="print-size-switch" aria-label="Format d’impression">
            <Printer size={15} />
            <select value={printSize} onChange={event => setPrintSize(event.target.value as 'system' | '80mm')}>
              <option value="system">Selon l’imprimante</option>
              <option value="80mm">Ticket 80 mm</option>
            </select>
          </label>
          <span className={`system-status ${isOnline ? 'is-online' : 'is-offline'}`} role="status" aria-live="polite" title={isOnline ? 'Connexion Internet détectée' : 'Aucune connexion Internet détectée'}>
            <span className="status-dot" /> {isOnline ? 'En ligne' : 'Hors ligne'}
          </span>
          {user && storeId && <SyncStatus storeId={storeId} isOnline={isOnline} />}
          {user && storeId && ['admin', 'manager'].includes(currentRole || '') && (
            <div className="notification-menu">
              <button
                type="button"
                className="icon-button notification-trigger"
                aria-label={`Commandes web en attente : ${webOrderNotifications.length}`}
                aria-expanded={notificationsOpen}
                title="Notifications des commandes web"
                onClick={() => setNotificationsOpen(value => !value)}
              >
                <Bell size={19} />
                {webOrderNotifications.length > 0 && <span className="notification-badge">{webOrderNotifications.length > 9 ? '9+' : webOrderNotifications.length}</span>}
              </button>
              {notificationsOpen && (
                <div className="notification-popover">
                  <div className="notification-popover-head">
                    <strong>Commandes web</strong>
                    <span>{webOrderNotifications.length} nouvelle(s) à traiter</span>
                  </div>
                  {webOrderNotifications.length === 0 ? (
                    <p className="notification-empty">Aucune nouvelle commande.</p>
                  ) : webOrderNotifications.map(order => (
                    <button
                      type="button"
                      className="notification-order"
                      key={order.id}
                      onClick={() => { setCurrentView('webOrders'); setNotificationsOpen(false) }}
                    >
                      <span className="notification-order-icon"><ShoppingBag size={16}/></span>
                      <span className="notification-order-copy">
                        <strong>Commande #{order.order_number}</strong>
                        <small>{order.customer_name} · {Number(order.subtotal).toLocaleString('fr-DZ')} {order.currency}</small>
                      </span>
                      <ChevronRight size={16}/>
                    </button>
                  ))}
                  <button type="button" className="notification-view-all" onClick={() => { setCurrentView('webOrders'); setNotificationsOpen(false) }}>
                    Voir toutes les commandes <ChevronRight size={15}/>
                  </button>
                </div>
              )}
            </div>
          )}
          <button
            className="icon-button"
            onClick={() => setThemeMode(dark ? 'light' : 'dark')}
            aria-label={dark ? 'Activer le mode clair' : 'Activer le mode sombre'}
            title={dark ? 'Mode clair' : 'Mode sombre'}
          >
            {dark ? <Sun size={19} /> : <Moon size={19} />}
          </button>
          {user && (
            <button className="secondary-button" onClick={signOut}>
              <LogOut size={17} /> <span>Déconnexion</span>
            </button>
          )}
        </div>
      </header>

      {!user ? (
        <section className="login-layout">
          <div className="login-presentation">
            <div className="presentation-badge">
              <ShieldCheck size={16} /> GESTION COMMERCIALE
            </div>
            <h1>Votre boutique.<br /><span>Votre réussite.</span></h1>
            <p>
              Gérez vos articles, votre stock et vos ventes depuis un espace
              professionnel conçu pour simplifier votre quotidien.
            </p>
            <div className="feature-list">
              <div><Package /><span><strong>Stock centralisé</strong><small>Articles, tailles et couleurs</small></span></div>
              <div><TrendingUp /><span><strong>Suivi commercial</strong><small>Indicateurs et performance</small></span></div>
              <div><LockKeyhole /><span><strong>Accès sécurisé</strong><small>Authentification Supabase</small></span></div>
            </div>
            <div className="presentation-footer">STYLEPRO MANAGER <span>•</span> ÉDITION BOUTIQUE</div>
          </div>

          <div className="login-side">
            <div className="auth-card">
              <div className="mobile-brand"><div className="brand-icon"><Shirt /></div><strong>StylePro Manager</strong></div>
              <div className="auth-heading-icon"><LockKeyhole size={23} /></div>
              <p className="eyebrow">ESPACE PRIVÉ</p>
              <h2>
                {authMode === 'login' ? 'Bon retour parmi nous' : authMode === 'forgot' ? 'Mot de passe oublié ?' : 'Créer un nouveau mot de passe'}
              </h2>
              <p className="auth-description">
                {authMode === 'login'
                  ? 'Connectez-vous pour accéder à votre espace de gestion.'
                  : authMode === 'forgot'
                    ? 'Saisissez votre adresse e-mail pour recevoir un lien sécurisé.'
                    : 'Choisissez un nouveau mot de passe pour votre compte.'}
              </p>

              {error && <div className="alert error"><AlertCircle size={18} />{error}</div>}
              {message && <div className="alert success">{message}</div>}

              <form onSubmit={submitAuth} className="form">
                {authMode !== 'reset' && (
                  <label>
                    Adresse e-mail
                    <div className="input-wrap">
                      <Users size={18} className="input-icon" />
                      <input
                        type={authMode === 'forgot' ? 'email' : 'text'}
                        autoComplete={authMode === 'forgot' ? 'email' : 'username'}
                        placeholder={authMode === 'login' ? 'admin ou vous@exemple.com' : 'vous@exemple.com'}
                        required
                        value={login}
                        onChange={event => setLogin(event.target.value)}
                      />
                    </div>
                  </label>
                )}

                {authMode !== 'forgot' && (
                  <label>
                    {authMode === 'reset' ? 'Nouveau mot de passe' : 'Mot de passe'}
                    <div className="input-wrap">
                      <LockKeyhole size={18} className="input-icon" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        minLength={authMode === 'reset' ? 8 : undefined}
                        autoComplete={authMode === 'reset' ? 'new-password' : 'current-password'}
                        placeholder={authMode === 'reset' ? 'Minimum 8 caractères' : 'Saisissez votre mot de passe'}
                        required
                        value={password}
                        onChange={event => setPassword(event.target.value)}
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowPassword(value => !value)}
                        aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </label>
                )}

                {authMode === 'reset' && (
                  <label>
                    Confirmer le nouveau mot de passe
                    <div className="input-wrap">
                      <LockKeyhole size={18} className="input-icon" />
                      <input
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        required
                        value={confirmPassword}
                        onChange={event => setConfirmPassword(event.target.value)}
                        placeholder="Répétez le nouveau mot de passe"
                      />
                    </div>
                  </label>
                )}

                <button className="primary-button login-submit" disabled={loading}>
                  {loading
                    ? <><RefreshCw size={18} className="spin" /> Traitement en cours…</>
                    : <>{authMode === 'login' ? 'Se connecter' : authMode === 'forgot' ? 'Envoyer le lien' : 'Enregistrer le mot de passe'} <ChevronRight size={18} /></>}
                </button>
              </form>

              {authMode === 'login' && (
                <a className="demo-login-link" href="/demo">
                  <span className="demo-login-icon"><Sparkles size={19} /></span>
                  <span className="demo-login-copy"><strong>Essayer StylePro en mode démo</strong><small>Explorez les fonctionnalités sans créer de compte</small></span>
                  <ChevronRight className="demo-login-arrow" size={19} />
                </a>
              )}
              <div className="auth-switch">
                <button type="button" onClick={() => {
                  setAuthMode(authMode === 'login' ? 'forgot' : 'login')
                  setError('')
                  setMessage('')
                  setPassword('')
                  setConfirmPassword('')
                }}>
                  {authMode === 'login' ? 'Mot de passe oublié ?' : 'Retour à la connexion'}
                </button>
              </div>
              <div className="auth-security"><ShieldCheck size={16} /> Connexion sécurisée par Supabase</div>
            </div>
          </div>
        </section>
      ) : (
        <div className={`workspace ${mobileMenuOpen ? 'mobile-menu-open' : ''}`}>
          {mobileMenuOpen && (
            <button
              type="button"
              className="mobile-menu-backdrop"
              aria-label="Fermer le menu"
              onClick={() => setMobileMenuOpen(false)}
            />
          )}
          <aside
            className="sidebar"
            onClick={event => {
              const target = event.target as HTMLElement
              if (target.closest('button.nav-item, button.nav-bottom')) setMobileMenuOpen(false)
            }}
          >
            
            <p className="sidebar-caption">VOTRE ESPACE</p>

            <p className="sidebar-group-label">GÉNÉRAL</p>
            <button type="button" style={{ display: hasModuleView('dashboard') ? undefined : 'none' }} className={`nav-item ${currentView === 'dashboard' ? 'active' : ''}`} onClick={() => setCurrentView('dashboard')}>
              <Gauge size={19} /> <span>Tableau de bord</span>
            </button>
            <button type="button" className={`nav-item mobile-boutique-nav ${currentView === 'mobileBoutique' ? 'active' : ''}`} onClick={() => setCurrentView('mobileBoutique')}>
              <Store size={19} /> <span>Mobile Boutique</span>
            </button>

            <p className="sidebar-group-label">BOUTIQUE</p>
            <button type="button" style={{ display: hasModuleView('catalogue') ? undefined : 'none' }} className={`nav-item ${currentView === 'catalogue' ? 'active' : ''}`} onClick={() => setCurrentView('catalogue')}>
              <Grid2X2 size={19} /> <span>Catalogue articles</span>
            </button>
            <button
  type="button"
  style={{ display: hasModuleView('atelier') ? undefined : 'none' }} className={`nav-item ${currentView === 'atelier' ? 'active' : ''}`}
  onClick={() => {
    setCurrentView('atelier')
    setError('')
    setMessage('')
  }}
>
  <Scissors size={19} />
  <span>Atelier / Production</span>
</button>
            <button type="button" style={{ display: hasModuleView('promotions') ? undefined : 'none' }} className={`nav-item ${currentView === 'promotions' ? 'active' : ''}`} onClick={() => { setCurrentView('promotions'); setError(''); setMessage('') }}>
              <BadgePercent size={19} /> <span>Promotions</span>
            </button>
            <button type="button" style={{ display: hasModuleView('labels') ? undefined : 'none' }} className={`nav-item ${currentView === 'labels' ? 'active' : ''}`} onClick={() => { setCurrentView('labels'); void loadLabelVariants() }}>
              <QrCode size={19} /> <span>Étiquettes QR / Code-barres</span>
            </button>

            <p className="sidebar-group-label">GESTION COMMERCIALE</p>
            <button type="button" style={{ display: hasModuleView('purchases') ? undefined : 'none' }} className={`nav-item ${currentView === 'purchases' ? 'active' : ''}`} onClick={() => setCurrentView('purchases')}>
              <ShoppingBag size={19} /> <span>Gestion des achats</span>
            </button>
            <button type="button" style={{ display: hasModuleView('deliveries') ? undefined : 'none' }} className={`nav-item ${currentView === 'livraisons' ? 'active' : ''}`} onClick={() => { setCurrentView('livraisons'); setError(''); setMessage('') }}>
              <Truck size={19} /> <span>Livraisons</span>
            </button>
            <button type="button" style={{ display: hasModuleView('stock') ? undefined : 'none' }} className={`nav-item ${currentView === 'stock' ? 'active' : ''}`} onClick={() => setCurrentView('stock')}>
              <Warehouse size={19} /> <span>Gestion du stock</span>
            </button>
            <button type="button" style={{ display: hasModuleView('sales') ? undefined : 'none' }} className={`nav-item ${currentView === 'sales' ? 'active' : ''}`} onClick={() => setCurrentView('sales')}>
              <ShoppingBasket size={19} /> <span>Ventes / Caisse</span>
            </button>
            <button type="button" style={{ display: hasModuleView('web_orders') ? undefined : 'none' }} className={`nav-item ${currentView === 'webOrders' ? 'active' : ''}`} onClick={() => setCurrentView('webOrders')}>
              <Globe2 size={19} /> <span>Commandes Web</span>
            </button>
            <button type="button" style={{ display: hasModuleView('returns') ? undefined : 'none' }} className={`nav-item ${currentView === 'returns' ? 'active' : ''}`} onClick={() => { setCurrentView('returns'); setError(''); setMessage('') }}>
              <Undo2 size={19} /> <span>Retours / Remboursements</span>
            </button>
            <button type="button" style={{ display: hasModuleView('clients') ? undefined : 'none' }} className={`nav-item ${currentView === 'customers' ? 'active' : ''}`} onClick={() => setCurrentView('customers')}>
              <ContactRound size={19} /> <span>Clients</span>
            </button>

            <p className="sidebar-group-label">FINANCES</p>
            <button type="button" style={{ display: hasModuleView('expenses') ? undefined : 'none' }} className={`nav-item ${currentView === 'expenses' ? 'active' : ''}`} onClick={() => setCurrentView('expenses')}>
              <Wallet size={19} /> <span>Dépenses & caisse</span>
            </button>
            <button type="button" style={{ display: hasModuleView('expenses') ? undefined : 'none' }} className={`nav-item ${currentView === 'financial' ? 'active' : ''}`} onClick={() => setCurrentView('financial')}>
              <ChartNoAxesCombined size={19} /> <span>Situation financière</span>
            </button>

            {landingSettingsLoaded && landingSettings.landing_enabled && landingSettings.landing_button_visible && storeId && (
              <a
                className="nav-item"
                href={"https://stylepro-manager.vercel.app/shop/" + encodeURIComponent(storeId)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={event => {
                  const invoke = (window as Window & { __TAURI_INTERNALS__?: { invoke?: (command: string, args?: Record<string, string>) => Promise<unknown> } }).__TAURI_INTERNALS__?.invoke
                  if (invoke) {
                    event.preventDefault()
                    const url = "https://stylepro-manager.vercel.app/shop/" + encodeURIComponent(storeId)
                    void invoke('open_external_url', { url }).catch(error => console.error('Impossible d’ouvrir la Landing Page.', error))
                  }
                }}
              >
                <Globe2 size={19} /> <span>Landing Page</span>
              </a>
            )}

            <p className="sidebar-group-label">ANALYSE</p>
            <button type="button" style={{ display: hasModuleView('dashboard') ? undefined : 'none' }} className={`nav-item ${currentView === 'statistics' ? 'active' : ''}`} onClick={() => setCurrentView('statistics')}>
              <ChartNoAxesCombined size={19} /> <span>Statistiques</span>
            </button>

            <button
              type="button"
              style={{ display: (hasModuleView('settings') || hasModuleView('users')) ? undefined : 'none' }} className={`nav-bottom settings-nav ${currentView === 'settings' ? 'selected' : ''}`}
              onClick={() => setCurrentView('settings')}
            >
              <SlidersHorizontal size={18} />
              <span>Paramètres</span>
              <ChevronRight size={15} className={currentView === 'settings' ? 'rotate-chevron' : ''} />
            </button>

            <div className="sidebar-user">
              <div className="avatar">{(currentRole === 'manager' ? 'M' : (user.email?.[0] ?? 'A')).toUpperCase()}</div>
              <div className="sidebar-user-info">
                <strong>{currentRole === 'manager' ? 'Compte Manager' : 'Compte connecté'}</strong>
                {currentRole !== 'manager' && <small>{user.email}</small>}
              </div>
            </div>

          </aside>

          <section className="dashboard-content">
            {error && <div className="alert error"><AlertCircle size={18} />{error}</div>}
            {message && <div className="alert success">{message}</div>}

            {currentView === 'mobileBoutique' ? (
              <MobileBoutique
                storeName={stores.find(store => store.id === storeId)?.name || 'Ma boutique'}
                role={currentRole || 'utilisateur'}
                currency={stores.find(store => store.id === storeId)?.currency || 'DZD'}
                permissions={modulePermissions}
                salesToday={analytics.sales.filter(sale => new Date(sale.completed_at || sale.created_at) >= new Date(new Date().setHours(0,0,0,0))).reduce((sum, sale) => sum + Number(sale.total || 0), 0)}
                salesMonth={analytics.sales.filter(sale => new Date(sale.completed_at || sale.created_at) >= new Date(new Date().getFullYear(), new Date().getMonth(), 1)).reduce((sum, sale) => sum + Number(sale.total || 0), 0)}
                salesCount={analytics.sales.length}
                productsCount={products.filter(product => product.active).length}
                stockUnits={stockSummary.totalUnits}
                lowStockCount={analytics.lowStock.length}
                onNavigate={view => { setCurrentView(view as typeof currentView); setError(''); setMessage('') }}
              />
            ) : currentView === 'purchases' ? (
              <PurchasesModule storeId={storeId} userId={user.id} currency={stores.find(store => store.id === storeId)?.currency || 'DZD'} storeName={stores.find(store => store.id === storeId)?.name || 'StylePro Manager'} />
            ) : currentView === 'expenses' ? (
              <ExpensesModule storeId={storeId} userId={user.id} currency={stores.find(store => store.id === storeId)?.currency || 'DZD'} storeName={stores.find(store => store.id === storeId)?.name || 'StylePro Manager'} />
            ) : currentView === 'financial' ? (
              <FinancialDashboard storeId={storeId} currency={stores.find(store => store.id === storeId)?.currency || 'DZD'} storeName={stores.find(store => store.id === storeId)?.name || 'StylePro Manager'} />
            ) : currentView === 'atelier' ? (
  <AtelierModule storeId={storeId} userId={user.id} storeName={stores.find(store => store.id === storeId)?.name || 'StylePro Manager'} />
) : currentView === 'livraisons' ? (
              <LivraisonModule storeId={storeId} userId={user.id} storeName={stores.find(store => store.id === storeId)?.name || 'StylePro Manager'} />
            ) : currentView === 'stock' ? (
              <section className="panel">
                <StockInsightsModule storeId={storeId} userId={user.id} currency={stores.find(store => store.id === storeId)?.currency || 'DZD'} />
                <div className="panel-heading">
                  <form className="form-grid" onSubmit={saveStockMovement}>
  <h3 style={{ gridColumn: '1 / -1' }}>Nouveau mouvement de stock</h3>

  <label>
  Emplacement
  <select
    value={stockLocation}
    onChange={e =>
      setStockLocation(e.target.value as 'boutique' | 'reserve')
    }
  >
    <option value="boutique">🏪 Stock Boutique</option>
    <option value="reserve">📦 Stock Réserve</option>
  </select>
</label>

  <label>Article
    <select
      required
      value={movementVariant}
      onChange={e => setMovementVariant(e.target.value)}
    >
      <option value="">Choisir un article</option>
      {posVariants.map(v => (
        <option key={v.id} value={v.id}>
          {products.find(p => p.id === v.product_id)?.name ?? v.sku}
          {' — '}{v.sku}
          {' (Stock '}{stockLocation === 'boutique' ? 'Boutique: ' : 'Réserve: '}{stockByLocation[v.id]?.[stockLocation] ?? 0}{')'}
        </option>
      ))}
    </select>
  </label>

  <label>Type
    <select
      value={movementType}
      onChange={e => setMovementType(e.target.value as 'in' | 'out' | 'adjustment')}
    >
      <option value="in">Entrée</option>
      <option value="out">Sortie</option>
      <option value="adjustment">Correction inventaire</option>
    </select>
  </label>

  <label>{movementType === 'adjustment' ? 'Quantité réelle' : 'Quantité'}
    <input
      type="number"
      min={movementType === 'adjustment' ? '0' : '1'}
      step="1"
      required
      value={movementQty}
      onChange={e => setMovementQty(e.target.value)}
    />
  </label>

  <label>Coût unitaire (DZD)
    <input
      type="number"
      min="0"
      step="0.01"
      value={movementCost}
      onChange={e => setMovementCost(e.target.value)}
    />
  </label>

  <label style={{ gridColumn: '1 / -1' }}>Motif
    <input
      value={movementReason}
      onChange={e => setMovementReason(e.target.value)}
      placeholder="Réception, retour, inventaire..."
    />
  </label>

  <button type="submit" className="primary-button" disabled={movementBusy}>
    {movementBusy ? 'Enregistrement...' : 'Enregistrer le mouvement'}
  </button>
  </form>

<div className="stock-transfer-section">
  <h3>⇄ Transfert entre emplacements</h3>

  <form className="form-grid" onSubmit={saveStockTransfer}>
    <label>
      Article
      <select
        required
        value={transferVariant}
        onChange={e => setTransferVariant(e.target.value)}
      >
        <option value="">Choisir un article</option>
        {posVariants.map(v => (
          <option key={v.id} value={v.id}>
            {products.find(p => p.id === v.product_id)?.name ?? v.sku}
            {' — '}{v.sku}
            {' | Boutique : '}{stockByLocation[v.id]?.boutique ?? 0}
            {' | Réserve : '}{stockByLocation[v.id]?.reserve ?? 0}
          </option>
        ))}
      </select>
    </label>

    <label>
      Source
      <select
        value={transferFrom}
        onChange={e => {
          const value = e.target.value as 'boutique' | 'reserve'
          setTransferFrom(value)
          setTransferTo(value === 'boutique' ? 'reserve' : 'boutique')
        }}
      >
        <option value="boutique">🏪 Boutique</option>
        <option value="reserve">📦 Réserve</option>
      </select>
    </label>

    <label>
      Destination
      <select
        value={transferTo}
        onChange={e =>
          setTransferTo(e.target.value as 'boutique' | 'reserve')
        }
      >
        <option value="boutique">🏪 Boutique</option>
        <option value="reserve">📦 Réserve</option>
      </select>
    </label>

    <label>
      Quantité
      <input
        type="number"
        min="1"
        step="1"
        required
        value={transferQty}
        onChange={e => setTransferQty(e.target.value)}
      />
    </label>

    <label>
      Motif
      <input
        value={transferReason}
        onChange={e => setTransferReason(e.target.value)}
        placeholder="Réapprovisionnement boutique..."
      />
    </label>

    {transferVariant && (
      <div style={{ gridColumn: '1 / -1' }}>
        <p>Boutique : <strong>{stockByLocation[transferVariant]?.boutique ?? 0}</strong></p>
        <p>Réserve : <strong>{stockByLocation[transferVariant]?.reserve ?? 0}</strong></p>
        <p>Disponible à la source : <strong>{stockByLocation[transferVariant]?.[transferFrom] ?? 0}</strong></p>
      </div>
    )}

    <button
      type="submit"
      className="primary-button"
      disabled={transferBusy || !transferVariant}
    >
      {transferBusy ? 'Transfert en cours...' : '⇄ Confirmer le transfert'}
    </button>
  </form>
</div>

<div className="movement-history-section">

  <div className="movement-history-heading">
    <div>
      <h3>Historique des mouvements</h3>
      <p>
        {movementHistory.length} mouvement(s) enregistré(s)
      </p>
    </div>

    <div className="movement-history-actions">
      <button
        type="button"
        className="secondary-button"
        onClick={exportMovementHistoryCSV}
        disabled={movementHistory.length === 0}
      >
        Exporter CSV
      </button>
      <button
        type="button"
        className="secondary-button"
        onClick={exportMovementHistoryPDF}
        disabled={movementHistory.length === 0}
      >
        Exporter PDF
      </button>
    </div>
  </div>

  <div className="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Type</th>
          <th>Variation</th>
          <th>Motif</th>
        </tr>
      </thead>

      <tbody>
        {movementHistory.length === 0 ? (
          <tr>
            <td colSpan={4} style={{ textAlign: 'center', padding: '24px' }}>
              Aucun mouvement enregistré.
            </td>
          </tr>
        ) : (
          (historyExpanded
            ? movementHistory
            : movementHistory.slice(0, 6)
          ).map(m => (
            <tr key={m.id}>
              <td>{new Date(m.created_at).toLocaleString('fr-DZ')}</td>
              <td>{m.movement_type}</td>
              <td>
                {Number(m.quantity_delta) > 0 ? '+' : ''}
                {m.quantity_delta}
              </td>
              <td>{m.reason || '—'}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>

  {movementHistory.length > 6 && (
    <button
      type="button"
      className="secondary-button"
      onClick={() => setHistoryExpanded(value => !value)}
      style={{ marginTop: '12px' }}
    >
      {historyExpanded
        ? 'Réduire ▲'
        : `Afficher plus (${movementHistory.length - 6} autres) ▼`
      }
    </button>
  )}

</div>
                  <div className="panel-title"><Package size={22}/><div><h2>Gestion du stock</h2><p>Quantités calculées depuis les mouvements enregistrés.</p></div></div>
                  <button type="button" className="secondary-button" onClick={() => void Promise.all([loadPOSData(), loadMovementHistory()]).catch(e => setError(e instanceof Error ? e.message : String(e)))}><RefreshCw size={16}/> Actualiser</button>
                </div>
                
<div className="stock-summary-grid">
  <div className="stat-card">
    <span>Unités disponibles en boutique</span>
    <strong>{stockSummary.totalUnits.toLocaleString('fr-DZ')}</strong>
  </div>
  <div className="stat-card">
    <span>Valeur du stock boutique</span>
    <strong>{stockSummary.stockValue.toLocaleString('fr-DZ', {
      maximumFractionDigits: 2
    })} DZD</strong>
    <small>Au coût d'achat actuel</small>
  </div>
  <div className="stat-card">
    <span>Stock faible en boutique</span>
    <strong>{stockSummary.lowStock}</strong>
  </div>
  <div className="stat-card">
    <span>Rupture en boutique</span>
    <strong>{stockSummary.outOfStock}</strong>
  </div>
</div>

<div className="stock-insights-grid">
  {(() => {
    const boutiqueUnits = Object.values(stockByLocation).reduce((sum, item) => sum + item.boutique, 0)
    const reserveUnits = Object.values(stockByLocation).reduce((sum, item) => sum + item.reserve, 0)
    const total = Math.max(1, boutiqueUnits + reserveUnits)
    const statusTotal = Math.max(1, stockSummary.outOfStock + stockSummary.lowStock + stockSummary.available)
    return (
      <>
        <section className="stock-insight-card">
          <div className="stock-insight-heading">
            <div><span className="stock-insight-kicker">RÉPARTITION</span><h3>Stock par emplacement</h3></div>
            <Boxes size={19} />
          </div>
          <div className="stock-location-bars">
            <div className="stock-location-row">
              <div><span>🏪 Boutique</span><strong>{boutiqueUnits.toLocaleString('fr-DZ')}</strong></div>
              <div className="stock-insight-track"><span style={{ width: `${boutiqueUnits / total * 100}%` }} /></div>
            </div>
            <div className="stock-location-row">
              <div><span>📦 Réserve</span><strong>{reserveUnits.toLocaleString('fr-DZ')}</strong></div>
              <div className="stock-insight-track reserve"><span style={{ width: `${reserveUnits / total * 100}%` }} /></div>
            </div>
            <p className="stock-insight-footnote">{(boutiqueUnits + reserveUnits).toLocaleString('fr-DZ')} unité(s) au total dans les deux emplacements.</p>
          </div>
        </section>
        <section className="stock-insight-card">
          <div className="stock-insight-heading">
            <div><span className="stock-insight-kicker">DISPONIBILITÉ BOUTIQUE</span><h3>État des références</h3></div>
            <Activity size={19} />
          </div>
          <div className="stock-status-bars">
            {[
              { label: 'Disponibles', value: stockSummary.available, kind: 'ok' },
              { label: 'Stock faible', value: stockSummary.lowStock, kind: 'low' },
              { label: 'En rupture', value: stockSummary.outOfStock, kind: 'out' },
            ].map(item => (
              <div className="stock-status-row" key={item.kind}>
                <div><span>{item.label}</span><strong>{item.value}</strong></div>
                <div className={`stock-insight-track ${item.kind}`}><span style={{ width: `${item.value / statusTotal * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </section>
      </>
    )
  })()}
</div>

<div className="stock-toolbar">
  <input
    type="search"
    value={stockSearch}
    onChange={e => setStockSearch(e.target.value)}
    placeholder="Rechercher un article, SKU, taille, couleur..."
    aria-label="Rechercher dans le stock"
  />

  <select
    value={stockFilter}
    onChange={e => setStockFilter(
      e.target.value as 'all' | 'low' | 'out' | 'available'
    )}
    aria-label="Filtrer le stock"
  >
    <option value="all">Tous les articles</option>
    <option value="low">Stock faible</option>
    <option value="out">En rupture</option>
    <option value="available">Disponibles</option>
  </select>
</div>

<div className="table-wrap">
  <table>
    <thead>
      <tr>
        <th>Article</th>
        <th>SKU</th>
        <th>Code-barres</th>
        <th>Taille</th>
        <th>Couleur</th>
        <th>Prix de vente</th>
        <th>Coût d'achat</th>
        <th>Boutique</th>
        <th>Réserve</th>
        <th>Total</th>
        <th>Stock minimum</th>
        <th>Statut</th>
      </tr>
    </thead>
    <tbody>
    {filteredStockVariants.map(v => {
  const product = products.find(p => p.id === v.product_id)

  const boutiqueQty = stockByLocation[v.id]?.boutique ?? 0
  const reserveQty = stockByLocation[v.id]?.reserve ?? 0
  const totalQty = boutiqueQty + reserveQty

  const qty = boutiqueQty
  const minimum = Number(v.min_stock ?? 0)

  const isOut = qty <= 0
  const isLow = !isOut && qty <= minimum

  return (
    <tr key={v.id}>
    <td>{product?.name ?? 'Article'}</td>
    <td>{v.sku}</td>
    <td>{v.barcode || '—'}</td>
    <td>{v.size || '—'}</td>
    <td>{v.color || '—'}</td>
  
    <td>{Number(v.sale_price).toLocaleString('fr-DZ')} DZD</td>
    <td>{Number(v.purchase_cost).toLocaleString('fr-DZ')} DZD</td>
  
    <td><strong>{boutiqueQty}</strong></td>
    <td><strong>{reserveQty}</strong></td>
    <td><strong>{totalQty}</strong></td>
  
    <td>{minimum}</td>
  
    <td>
      <span className={
        isOut
          ? 'stock-status stock-out'
          : isLow
            ? 'stock-status stock-low'
            : 'stock-status stock-ok'
      }>
        {isOut ? 'Rupture' : isLow ? 'Stock faible' : 'Disponible'}
      </span>
    </td>
  </tr>
        )
      })}
      {filteredStockVariants.length === 0 && (
        <tr>
          <td colSpan={12} style={{ textAlign: 'center', padding: 24 }}>
            Aucun article ne correspond aux filtres.
          </td>
        </tr>
      )}
    </tbody>
  </table>
</div>

            
</section>
            ) : currentView === 'labels' ? (
  <section className="panel label-page">
    <div className="label-hero">
      <div className="label-hero-icon"><Package size={25} /></div>
      <div className="label-hero-copy">
        <h2>Étiquettes QR & codes-barres</h2>
        <p>Préparez et imprimez les étiquettes de vos articles.</p>
      </div>
      <div className="label-count">
        <strong>{selectedLabelIds.length}</strong>
        <span>sélectionnée(s)</span>
      </div>
    </div>

    {labelError && <div className="label-alert">{labelError}</div>}
    {labelLoading && <div className="label-loading">Chargement des variantes...</div>}

    <div className="label-toolbar">
      <div className="label-search-wrap">
        <Search size={18} />
        <input
          type="search"
          value={labelSearch}
          onChange={e => setLabelSearch(e.target.value)}
          placeholder="Rechercher un article, SKU, taille..."
          aria-label="Rechercher une variante"
        />
        {labelSearch && (
          <button type="button" className="label-clear-btn" onClick={() => setLabelSearch('')}>
            Effacer
          </button>
        )}
      </div>
      <div className="label-toolbar-actions">
        
<button
  type="button"
  className="label-btn label-btn-light"
  onClick={() => {
    const q = labelSearch.trim().toLowerCase()
    const visibleIds = labelVariants.filter(v => {
      const product = products.find(p => p.id === v.product_id)
      return !q || [product?.name, v.sku, v.barcode, v.size, v.color]
        .some(x => String(x ?? '').toLowerCase().includes(q))
    }).map(v => v.id)

    setSelectedLabelIds(old =>
      visibleIds.every(id => old.includes(id))
        ? old.filter(id => !visibleIds.includes(id))
        : [...new Set([...old, ...visibleIds])]
    )
  }}
>
  <CheckSquare size={17} /> Sélectionner / désélectionner visibles
</button>
<button
  type="button"
  className="label-btn label-btn-light"
  onClick={() => setSelectedLabelIds([])}
>
  <Square size={17} /> Tout désélectionner
</button>

        <button
          type="button"
          className="label-btn label-btn-primary"
          disabled={selectedLabelIds.length === 0 || labelLoading}
          onClick={() => {
            document.documentElement.dataset.labelPaper = labelPaperSize
            document.documentElement.style.setProperty(
              '--label-print-columns',
              String(labelColumns)
            )
            window.print()
          }}
        >
          <Printer size={17} /> Imprimer la sélection ({selectedLabelIds.length})
        </button>
      </div>
    </div>

    <div className="label-print-settings">
      <label>Type de code
        <select value={labelCodeType} onChange={e => setLabelCodeType(e.target.value as LabelSettings['labelCodeType'])}>
          <option value="qr">QR Code uniquement</option>
          <option value="barcode">Code-barres Code 128 uniquement</option>
          <option value="both">QR Code + Code-barres</option>
        </select>
      </label>
      <label>Format d'impression
        <select
  value={labelPaperSize}
  onChange={e => {
    const value = e.target.value
    if (value === 'A4' || value === '50x30' || value === '70x40') {
      setLabelPaperSize(value)
    }
  }}
>
          <option value="A4">A4</option>
          <option value="50x30">Étiquette 50 × 30 mm</option>
          <option value="70x40">Étiquette 70 × 40 mm</option>
        </select>
      </label>

      <label>Colonnes A4
        <select value={labelColumns} onChange={e => setLabelColumns(Number(e.target.value))}>
          <option value={2}>2 colonnes</option>
          <option value={3}>3 colonnes</option>
          <option value={4}>4 colonnes</option>
        </select>
      </label>

      <label>Copies par article
        <input
          type="number"
          min={1}
          max={100}
          value={labelCopies}
          onChange={e => setLabelCopies(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
        />
      </label>

      <div className="label-print-toggles">
        <span>Informations à afficher</span>
        <label><input type="checkbox" checked={showLabelName} onChange={e => setShowLabelName(e.target.checked)} /> Nom</label>
        <label><input type="checkbox" checked={showLabelSku} onChange={e => setShowLabelSku(e.target.checked)} /> Référence</label>
        <label><input type="checkbox" checked={showLabelPrice} onChange={e => setShowLabelPrice(e.target.checked)} /> Prix</label>
        <label><input type="checkbox" checked={showLabelColor} onChange={e => setShowLabelColor(e.target.checked)} /> Couleur</label>
        <label><input type="checkbox" checked={showLabelSize} onChange={e => setShowLabelSize(e.target.checked)} /> Taille</label>
      </div>
    </div>

    <section className="label-live-preview">
      <div className="label-preview-heading">
        <div>
          <span className="label-preview-eyebrow">APERÇU EN DIRECT</span>
          <h3>Aperçu avant impression</h3>
          <p>Prévisualisation selon le format et les informations choisis.</p>
        </div>
        <span className="label-preview-format">
          {labelPaperSize === 'A4' ? 'Feuille A4' : `${labelPaperSize.replace('x', ' × ')} mm`}
        </span>
      </div>

      {(() => {
        const previewId = selectedLabelIds[0]
        const v = labelVariants.find(item => item.id === previewId)
        const product = v ? products.find(item => item.id === v.product_id) : undefined
        return v ? (
          <div className={`label-preview-stage label-preview-${labelPaperSize}`}>
            <article className="label-preview-card">
              {labelCodeType !== 'barcode' && <div className="label-preview-qr">{labelImages[v.id] ? <img src={labelImages[v.id]} alt={`Aperçu QR ${v.sku}`} /> : <span>QR indisponible</span>}</div>}
              {labelCodeType !== 'qr' && <div className="label-preview-barcode">{labelBarcodeImages[v.id] ? <img src={labelBarcodeImages[v.id]} alt={`Code-barres ${v.barcode ?? v.sku}`} /> : <span>Code-barres indisponible</span>}</div>}
              <div className="label-preview-info">
                {showLabelName && <strong>{product?.name ?? 'Article'}</strong>}
                {showLabelSku && <span>Réf. {v.sku}</span>}
                {showLabelColor && v.color && <span>Couleur : {v.color}</span>}
                {showLabelSize && v.size && <span>Taille : {v.size}</span>}
                {showLabelPrice && (
                  <b>{Number(v.sale_price).toLocaleString('fr-DZ', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                  })} DA</b>
                )}
              </div>
            </article>
          </div>
        ) : (
          <div className="label-preview-empty">
            Sélectionnez une étiquette dans la liste pour voir son aperçu ici.
          </div>
        )
      })()}

      
{(() => {
  const totalLabels = selectedLabelIds.reduce(
    (total, id) => total + (labelCopiesByVariant[id] ?? labelCopies),
    0
  )
  const estimatedA4Sheets = Math.ceil(totalLabels / (labelColumns * 8))

  return (
    <div className="label-print-summary">
      <div className="label-summary-item">
        <span>Variantes sélectionnées</span>
        <strong>{selectedLabelIds.length}</strong>
      </div>
      <div className="label-summary-item">
        <span>Total étiquettes</span>
        <strong>{totalLabels}</strong>
      </div>
      {labelPaperSize === 'A4' && (
        <div className="label-summary-item">
          <span>Feuilles A4 estimées</span>
          <strong>{totalLabels ? estimatedA4Sheets : 0}</strong>
        </div>
      )}
      {labelPaperSize !== 'A4' && (
        <div className="label-summary-item">
          <span>Format choisi</span>
          <strong>{labelPaperSize.replace('x', ' × ')} mm</strong>
        </div>
      )}
    </div>
  )
})()}

    </section>

    <div className="label-results-heading">
      <span>{labelVariants.filter(v => {
        const product = products.find(p => p.id === v.product_id)
        const q = labelSearch.trim().toLowerCase()
        return !q || [product?.name, v.sku, v.barcode, v.size, v.color]
          .some(x => String(x ?? '').toLowerCase().includes(q))
      }).length} variante(s)</span>
      <span>Cliquez sur une carte pour la sélectionner</span>
    </div>

    <div className="label-grid">
      {labelVariants
        .filter(v => {
          const product = products.find(p => p.id === v.product_id)
          const q = labelSearch.trim().toLowerCase()
          return !q || [product?.name, v.sku, v.barcode, v.size, v.color]
            .some(x => String(x ?? '').toLowerCase().includes(q))
        })
        .map(v => {
          const product = products.find(p => p.id === v.product_id)
          const selected = selectedLabelIds.includes(v.id)
          return (
            <article
              className={`qr-label ${selected ? 'qr-label-selected' : ''}`}
              key={v.id}
              onClick={() => setSelectedLabelIds(old =>
                selected ? old.filter(id => id !== v.id) : [...old, v.id]
              )}
            >
              <div className="qr-card-top">
                <span className={`qr-selection-mark ${selected ? 'checked' : ''}`}>
                  {selected ? <Check size={14} /> : null}
                </span>
                <span className="qr-card-tag">{selected ? 'Sélectionné' : 'Étiquette produit'}</span>
              </div>
              {labelCodeType !== 'barcode' && <div className="qr-code-frame">{labelImages[v.id] ? <img src={labelImages[v.id]} alt={`QR ${v.sku}`} /> : <div className="qr-placeholder">QR indisponible</div>}</div>}
              {labelCodeType !== 'qr' && <div className="qr-barcode-frame">{labelBarcodeImages[v.id] ? <img src={labelBarcodeImages[v.id]} alt={`Code-barres ${v.barcode ?? v.sku}`} /> : <div className="qr-placeholder">Code-barres indisponible</div>}</div>}
              <strong className="qr-product-name">{product?.name ?? 'Article'}</strong>
              <span className="qr-sku">Réf. {v.sku}</span>
              {(v.size || v.color) && (
                <div className="qr-variant-details">
                  {v.size && <span>{v.size}</span>}
                  {v.color && <span>{v.color}</span>}
                </div>
              )}
              <div className="qr-price">{Number(v.sale_price).toLocaleString('fr-DZ', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })} <small>DA</small></div>
              
              
<div
  className="qr-card-copies"
  onClick={e => e.stopPropagation()}
>
  <span>Copies</span>
  <div className="qr-copies-control">
    <button
      type="button"
      className="qr-copies-btn"
      aria-label={`Diminuer les copies pour ${v.sku}`}
      disabled={(labelCopiesByVariant[v.id] ?? labelCopies) <= 1}
      onClick={() => setLabelCopiesByVariant(old => ({
        ...old,
        [v.id]: Math.max(1, (old[v.id] ?? labelCopies) - 1)
      }))}
    >
      −
    </button>
    <input
      type="number"
      min={1}
      max={100}
      value={labelCopiesByVariant[v.id] ?? labelCopies}
      onClick={e => e.stopPropagation()}
      onChange={e => {
        const value = Math.max(1, Math.min(100, Number(e.target.value) || 1))
        setLabelCopiesByVariant(old => ({ ...old, [v.id]: value }))
      }}
      aria-label={`Nombre de copies pour ${v.sku}`}
    />
    <button
      type="button"
      className="qr-copies-btn"
      aria-label={`Augmenter les copies pour ${v.sku}`}
      disabled={(labelCopiesByVariant[v.id] ?? labelCopies) >= 100}
      onClick={() => setLabelCopiesByVariant(old => ({
        ...old,
        [v.id]: Math.min(100, (old[v.id] ?? labelCopies) + 1)
      }))}
    >
      +
    </button>
  </div>
</div>

            </article>
          )
        })}
    </div>

    <div className="label-print-only-grid">
      {selectedLabelIds.flatMap(id => {
        const v = labelVariants.find(item => item.id === id)
        if (!v) return []
        const product = products.find(item => item.id === v.product_id)

        return Array.from({ length: labelCopiesByVariant[v.id] ?? labelCopies }, (_, copyIndex) => (
          <article className="qr-label qr-label-print" key={`${v.id}-${copyIndex}`}>
            {labelCodeType !== 'barcode' && <div className="qr-code-frame">{labelImages[v.id] ? <img src={labelImages[v.id]} alt={`QR ${v.sku}`} /> : <div className="qr-placeholder">QR indisponible</div>}</div>}
            {labelCodeType !== 'qr' && <div className="qr-barcode-frame">{labelBarcodeImages[v.id] ? <img src={labelBarcodeImages[v.id]} alt={`Code-barres ${v.barcode ?? v.sku}`} /> : <div className="qr-placeholder">Code-barres indisponible</div>}</div>}
            {showLabelName && (
              <strong className="qr-product-name">{product?.name ?? 'Article'}</strong>
            )}
            {showLabelSku && <span className="qr-sku">Réf. {v.sku}</span>}
            {(showLabelSize && v.size) || (showLabelColor && v.color) ? (
              <div className="qr-variant-details">
                {showLabelSize && v.size && <span>{v.size}</span>}
                {showLabelColor && v.color && <span>{v.color}</span>}
              </div>
            ) : null}
            {showLabelPrice && (
              <div className="qr-price">
                {Number(v.sale_price).toLocaleString('fr-DZ', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                })} <small>DA</small>
              </div>
            )}
          </article>
        ))
      })}
    </div>

    {!labelLoading && labelVariants.length === 0 && !labelError && (
      <div className="label-empty">
        <Package size={32} />
        <strong>Aucune variante disponible</strong>
        <span>Ajoutez des variantes actives dans le catalogue.</span>
      </div>
    )}
  </section>
) : currentView === 'sales' ? (
              <section className="panel pos-panel">
                <CashRegisterPanel storeId={storeId} userId={user.id} currency={stores.find(store => store.id === storeId)?.currency || 'DZD'} storeName={stores.find(store => store.id === storeId)?.name || 'StylePro Manager'} onSessionChange={setActiveCashSessionId} />
                <div className="panel-heading">
                  <div className="panel-title"><ShoppingBag size={22}/><div><h2>Ventes / Caisse</h2><p>Ajoutez les articles puis validez la vente.</p></div></div>
                  <button type="button" className="secondary-button" onClick={() => void loadPOSData().catch(e => setError(e.message))} disabled={posBusy}><RefreshCw size={16}/> Actualiser</button>
                </div>
                {lastReceipt && (
                  <div className="alert success sales-receipt-alert">
                    <div>
                      <strong>Facture #{lastReceipt.sale_number}</strong>
                      <span> — {lastReceipt.total.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD</span>
                    </div>
                    <button type="button" className="secondary-button"
                      disabled={receiptLoading}
                      onClick={() => void openInvoicePreview(undefined, lastReceipt.sale_number)}>
                      <Printer size={16} /> {receiptLoading ? 'Chargement…' : 'Aperçu / Imprimer'}
                    </button>
                  </div>
                )}

                <section className="sales-history">
                  <div className="sales-history-heading">
                    <div>
                      <h3>Historique des factures</h3>
                      <p>Consultez les dernières ventes enregistrées et retrouvez leur numéro.</p>
                    </div>
                    <button type="button" className="secondary-button"
                      disabled={salesHistoryLoading || !storeId}
                      aria-expanded={salesHistoryVisible}
                      onClick={() => {
                        if (salesHistoryVisible) setSalesHistoryVisible(false)
                        else { setSalesHistoryVisible(true); void loadSalesHistory() }
                      }}>
                      {salesHistoryVisible ? <Eye size={16} /> : <RefreshCw size={16} />}
                      {salesHistoryLoading ? 'Chargement…' : salesHistoryVisible ? 'Masquer les factures' : 'Afficher les factures'}
                    </button>
                  </div>
                  {salesHistoryVisible && <>
                  <form className="sales-history-search sales-history-filters" onSubmit={e => { e.preventDefault(); void loadSalesHistory() }}>
                    <input value={salesHistorySearch} onChange={e => setSalesHistorySearch(e.target.value)} placeholder="N° facture, nom ou téléphone client" />
                    <label>Date début<input type="date" value={salesHistoryFrom} onChange={e => setSalesHistoryFrom(e.target.value)} /></label>
                    <label>Date fin<input type="date" value={salesHistoryTo} onChange={e => setSalesHistoryTo(e.target.value)} /></label>
                    <select aria-label="Filtrer par statut" value={salesHistoryStatus} onChange={e => setSalesHistoryStatus(e.target.value)}>
                      <option value="all">Tous les statuts</option><option value="completed">Terminées</option><option value="pending">En attente</option><option value="cancelled">Annulées</option>
                    </select>
                    <button type="submit" className="secondary-button" disabled={salesHistoryLoading}>Filtrer</button>
                    <button type="button" className="secondary-button" disabled={salesHistoryLoading}
                      onClick={() => { setSalesHistorySearch(''); setSalesHistoryFrom(''); setSalesHistoryTo(''); setSalesHistoryStatus('all'); window.setTimeout(() => void loadSalesHistory(), 0) }}>Réinitialiser</button>
                  </form>
                  {salesHistory.length > 0 && (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Facture</th><th>Date</th><th>Client</th><th>Montant</th><th>Statut</th><th>Action</th></tr></thead>
                        <tbody>
                          {salesHistory.map(sale => (
                            <tr key={sale.id}>
                              <td><strong>#{sale.sale_number}</strong></td>
                              <td>{new Date(sale.created_at).toLocaleString('fr-DZ')}</td>
                              <td>{posCustomers.find(customer => customer.id === sale.customer_id)?.full_name || 'Client de passage'}</td>
                              <td>{Number(sale.total).toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} {sale.currency || 'DZD'}</td>
                              <td><span className={`sales-history-status status-${sale.status}`}>{sale.status === 'completed' ? 'Terminée' : sale.status === 'pending' ? 'En attente' : sale.status === 'cancelled' ? 'Annulée' : sale.status}</span></td>
                              <td>
                                <div className="invoice-history-actions">
                                  <button type="button" className="secondary-button"
                                    disabled={receiptLoading}
                                    onClick={() => void openInvoicePreview(sale.id)}>
                                    <Printer size={15} /> Aperçu / Imprimer
                                  </button>
                                  <button type="button" className="secondary-button"
                                    onClick={() => { setReturnSearch(String(sale.sale_number)); setCurrentView('returns'); setError(''); setMessage('') }}>
                                    <Eye size={15} /> Retour
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {!salesHistory.length && !salesHistoryLoading && (
                    <p className="muted">Aucune facture ne correspond aux critères sélectionnés.</p>
                  )}
                  </>}
                </section>
                <div className="pos-scanner-tools">
  <label className="field">
    Scanner USB / recherche
    <input
      ref={scannerInputRef}
      value={scannerCode}
      onChange={e => setScannerCode(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault()
          const code = scannerCode
          setScannerCode('')
          handleScannedCode(code)
          window.setTimeout(() => scannerInputRef.current?.focus(), 0)
        }
      }}
      placeholder="Scannez un code puis Entrée"
      autoComplete="off"
    />
  </label>

  {!cameraOpen ? (
    <button
      type="button"
      className="secondary-button"
      onClick={() => void startPOSCamera()}
    >
      <QrCode size={17} /> Scanner avec la caméra
    </button>
  ) : (
    <button
      type="button"
      className="secondary-button"
      onClick={() => void stopPOSCamera()}
    >
      Fermer la caméra
    </button>
  )}

  {scannerMessage && (
    <p role="status" className="scanner-message">
      {scannerMessage}
    </p>
  )}

  <div
    id={scannerElementId}
    className="pos-camera-viewfinder"
    style={{
      display: cameraOpen ? 'block' : 'none',
      width: '100%',
      maxWidth: 520,
      minHeight: cameraOpen ? 260 : 0,
      overflow: 'hidden',
      borderRadius: 14,
    }}
  />
</div>

<div className="mobile-link-panel">
  <button
    type="button"
    className="secondary-button"
    onClick={() => void createMobileScannerSession()}
    disabled={mobileBusy || !storeId || !user}
  >
    {mobileBusy ? 'Connexion…' : 'Relier un téléphone'}
  </button>

  {mobileSession && (
    <div className="mobile-link-card">
      <h3>Scanner mobile connecté</h3>
      <p>Connectez le téléphone au même compte autorisé, puis scannez ce QR.</p>
      {mobileQr && <img src={mobileQr} alt="QR de connexion du scanner mobile" />}
      <p className="scanner-message">
        Expiration : {new Date(mobileSession.expires_at).toLocaleString('fr-DZ')}
      </p>
      <button
        type="button"
        className="secondary-button"
        onClick={() => void closeMobileScannerSession()}
      >
        Fermer la session
      </button>
    </div>
  )}
</div>

<div className="pos-filter-panel">
  <label className="field">
    Recherche article
    <input
      value={posSearch}
      onChange={e => setPosSearch(e.target.value)}
      placeholder="Nom, SKU, code-barres ou QR"
    />
  </label>
  <div className="pos-filter-grid">
    <label className="field">
      Catégorie
      <select value={posCategoryFilter} onChange={e => setPosCategoryFilter(e.target.value)}>
        <option value="">Toutes les catégories</option>
        {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select>
    </label>
    <label className="field">
      Marque
      <select value={posBrandFilter} onChange={e => setPosBrandFilter(e.target.value)}>
        <option value="">Toutes les marques</option>
        {brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
      </select>
    </label>
    <label className="field">
      Taille
      <select value={posSizeFilter} onChange={e => setPosSizeFilter(e.target.value)}>
        <option value="">Toutes les tailles</option>
        {[...new Set(posVariants.map(v => v.size).filter((value): value is string => Boolean(value)))].sort().map(size =>
          <option key={size} value={size}>{size}</option>
        )}
      </select>
    </label>
    <label className="field">
      Couleur
      <select value={posColorFilter} onChange={e => setPosColorFilter(e.target.value)}>
        <option value="">Toutes les couleurs</option>
        {[...new Set(posVariants.map(v => v.color).filter((value): value is string => Boolean(value)))].sort().map(color =>
          <option key={color} value={color}>{color}</option>
        )}
      </select>
    </label>
  </div>
  {(posSearch || posCategoryFilter || posBrandFilter || posSizeFilter || posColorFilter) && (
    <button
      type="button"
      className="secondary-button pos-clear-filters"
      onClick={() => {
        setPosSearch('')
        setPosCategoryFilter('')
        setPosBrandFilter('')
        setPosSizeFilter('')
        setPosColorFilter('')
      }}
    >
      Effacer les filtres
    </button>
  )}
</div>
                <label className="field">Client (facultatif)
                  <select value={posCustomerId} onChange={e => setPosCustomerId(e.target.value)}>
                    <option value="">Client de passage</option>
                    {posCustomers.map(c => <option key={c.id} value={c.id}>{c.full_name}{c.phone ? ` — ${c.phone}` : ''}</option>)}
                  </select>
                </label>
                <div className="pos-layout">
                  <div className="pos-products">
                    <h3>Articles actifs</h3>
                    <div className="pos-results-count">
                    {posVariants.filter(v => {
                        const p = products.find(x => x.id === v.product_id && x.active)
                        const q = posSearch.trim().toLowerCase()
                        return Boolean(
                          p &&
                          (!q || [p.name, v.sku, v.barcode ?? '', v.qr_token ?? ''].some(value => value.toLowerCase().includes(q))) &&
                          (!posCategoryFilter || p.category_id === posCategoryFilter) &&
                          (!posBrandFilter || p.brand_id === posBrandFilter) &&
                          (!posSizeFilter || v.size === posSizeFilter) &&
                          (!posColorFilter || v.color === posColorFilter)
                        )
                      }).length} variante(s) trouvée(s)
                    </div>
                    <div className="pos-product-list" aria-label="Liste des articles disponibles">
                    {posVariants.filter(v => {
                      const p = products.find(x => x.id === v.product_id && x.active)
                      const q = posSearch.trim().toLowerCase()
                      return Boolean(
                        p &&
                        (!q || [p.name, v.sku, v.barcode ?? '', v.qr_token ?? ''].some(value => value.toLowerCase().includes(q))) &&
                        (!posCategoryFilter || p.category_id === posCategoryFilter) &&
                        (!posBrandFilter || p.brand_id === posBrandFilter) &&
                        (!posSizeFilter || v.size === posSizeFilter) &&
                        (!posColorFilter || v.color === posColorFilter)
                      )
                    }).map(v => {
                      const p = products.find(x => x.id === v.product_id && x.active)
                      const stock = posStocks[v.id] ?? 0
                      const categoryName = categories.find(item => item.id === p?.category_id)?.name
                      const brandName = brands.find(item => item.id === p?.brand_id)?.name
                      return <button type="button" className="pos-product" key={v.id} disabled={stock <= 0} onClick={() => addPOSItem(v)}>
                        <div className="pos-product-main">
                          <strong className="pos-product-name">{p?.name ?? 'Article sans nom'}</strong>
                          {p?.description && <span className="pos-product-description">{p.description}</span>}
                          <div className="pos-product-meta">
                            <span className="pos-product-ref">Référence : {v.sku}</span>
                            {v.barcode && <span>Code-barres : {v.barcode}</span>}
                            {v.qr_token && <span>Code QR : {v.qr_token}</span>}
                          </div>
                          <div className="pos-product-tags">
                            {categoryName && <span>Catégorie : {categoryName}</span>}
                            {brandName && <span>Marque : {brandName}</span>}
                            {p?.target_audience && <span>{p.target_audience === 'women' ? 'Femme' : p.target_audience === 'men' ? 'Homme' : p.target_audience === 'children' ? 'Enfant' : p.target_audience}</span>}
                            {v.size && <span>Taille : {v.size}</span>}
                            {v.color && <span>Couleur : {v.color}</span>}
                          </div>
                          <span className={stock <= 0 ? "pos-stock-warning" : stock <= Number(v.min_stock ?? 0) ? "pos-stock-warning" : "pos-stock-ok"}>
                            {stock > 0 ? `Stock disponible : ${stock} pièce(s)` : 'Rupture de stock'}
                          </span>
                          <span className="pos-product-min-stock">Seuil d’alerte : {Number(v.min_stock ?? 0)} pièce(s)</span>
                          <div className="pos-product-price">
                            <small>PRIX DE VENTE</small>
                            <strong>{Number(v.sale_price).toLocaleString('fr-DZ')} DZD</strong>
                          </div>
                        </div>
                      </button>
                    })}
                    {!posVariants.some(v => {
                      const p = products.find(x => x.id === v.product_id && x.active)
                      const q = posSearch.trim().toLowerCase()
                      return Boolean(
                        p &&
                        (!q || [p.name, v.sku, v.barcode ?? '', v.qr_token ?? ''].some(value => value.toLowerCase().includes(q))) &&
                        (!posCategoryFilter || p.category_id === posCategoryFilter) &&
                        (!posBrandFilter || p.brand_id === posBrandFilter) &&
                        (!posSizeFilter || v.size === posSizeFilter) &&
                        (!posColorFilter || v.color === posColorFilter)
                      )
                    }) && <div className="empty-state"><Package size={26}/><p>Aucun article ne correspond aux filtres.</p><button type="button" className="secondary-button" onClick={() => { setPosSearch(''); setPosCategoryFilter(''); setPosBrandFilter(''); setPosSizeFilter(''); setPosColorFilter('') }}>Réinitialiser</button></div>}

                    </div>
                  </div>
                  <div className="pos-cart"><h3>Panier ({posCart.reduce((n,i) => n + i.quantity, 0)})</h3>
                    {!posCart.length ? <div className="empty-state"><ShoppingBag size={26}/><p>Ajoutez des articles au panier.</p></div> :
                      posCart.map(i => <div className="pos-cart-row" key={i.variant_id}>
                        <div className="pos-cart-info">
                          <strong>{i.name}</strong>
                          <small className="pos-cart-sku">Réf. {i.sku}</small>
                          <div className="pos-item-tags">
                            {i.size && <span>Taille : {i.size}</span>}
                            {i.color && <span>Couleur : {i.color}</span>}
                          </div>
                          <small>Prix original : {i.unit_price.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD / unité</small>
                          <div className="pos-discount-controls">
                            <label>
                              Type de réduction
                              <select
                                disabled={Boolean(getPOSApplicablePromotion(i))}
                                value={i.discount_type}
                                onChange={e => setPosCart(cart => cart.map(x =>
                                  x.variant_id === i.variant_id
                                    ? {...x, discount_type: e.target.value as 'amount' | 'percent'}
                                    : x
                                ))}
                              >
                                <option value="amount">Montant (DZD / unité)</option>
                                <option value="percent">Pourcentage (%)</option>
                              </select>
                            </label>
                            <label>
                              Réduction
                              <input
                                type="number"
                                disabled={Boolean(getPOSApplicablePromotion(i))}
                                min="0"
                                max={i.discount_type === 'percent' ? 100 : i.unit_price}
                                step="0.01"
                                value={i.discount_value}
                                onChange={e => {
                                  const raw = e.target.value
                                  const parsed = raw === '' ? 0 : Number(raw)
                                  const max = i.discount_type === 'percent' ? 100 : i.unit_price
                                  const value = Number.isFinite(parsed)
                                    ? Math.min(max, Math.max(0, parsed))
                                    : 0
                                  setPosCart(cart => cart.map(x =>
                                    x.variant_id === i.variant_id
                                      ? {...x, discount_value: value}
                                      : x
                                  ))
                                }}
                              />
                            </label>
                          </div>
                          {getPOSApplicablePromotion(i) && (
                            <small className="promotion-status is-active">
                              Promotion appliquée : {getPOSApplicablePromotion(i)!.name}
                            </small>
                          )}
                          <small>
                            Réduction : {getPOSLineDiscount(i).toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD
                          </small>
                          <small>
                            Prix net / unité : {(i.unit_price - getPOSUnitDiscount(i)).toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD
                          </small>
                          <small className={i.stock - i.quantity <= 2 ? "pos-stock-warning" : "pos-stock-ok"}>
                            Stock disponible après vente : {i.stock - i.quantity}
                          </small>
                        </div>
                        <div className="pos-quantity">
                          <button type="button" className="secondary-button" onClick={() => setPosCart(cart => cart.flatMap(x => x.variant_id !== i.variant_id ? [x] : x.quantity > 1 ? [{...x, quantity:x.quantity-1}] : []))}>−</button>
                          <strong>{i.quantity}</strong>
                          <button type="button" className="secondary-button" disabled={i.quantity >= i.stock} onClick={() => setPosCart(cart => cart.map(x => x.variant_id === i.variant_id && x.quantity < x.stock ? {...x, quantity:x.quantity+1} : x))}>+</button>
                        </div>
                        <div className="pos-line-total">
                          {getPOSLineDiscount(i) > 0 && (
                            <small className="pos-original-total">
                              {(i.unit_price * i.quantity).toLocaleString('fr-DZ')} DZD
                            </small>
                          )}
                          <strong>{getPOSLineTotal(i).toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD</strong>
                        </div>
                      </div>)}
                    <div className="pos-summary">
                      <div className="pos-summary-line">
                        <span>Nombre d’articles</span>
                        <strong>{posCart.reduce((n, i) => n + i.quantity, 0)}</strong>
                      </div>
                      <div className="pos-summary-line">
                        <span>Montant avant réduction</span>
                        <strong>{posSubtotal.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD</strong>
                      </div>
                      <div className="pos-summary-line">
                        <span>Réductions</span>
                        <strong>- {posDiscountTotal.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD</strong>
                      </div>
                      <div className="pos-total">
                        <span>Total à payer</span>
                        <strong>{posPaymentTotal.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD</strong>
                      </div>
                    </div>
                    <section className="pos-payment-panel" aria-label="Calcul du paiement">
                      <h3>Mode de paiement</h3>
                      <label className="field">
                        Moyen de paiement
                        <select value={posPaymentMethod} onChange={e => setPosPaymentMethod(e.target.value as 'cash' | 'card' | 'mixed')}>
                          <option value="cash">Espèces</option>
                          <option value="card">Carte bancaire</option>
                          <option value="mixed">Mixte : espèces + carte</option>
                        </select>
                      </label>
                      {posPaymentMethod !== 'card' && (
                        <label className="field">
                          {posPaymentMethod === 'mixed' ? 'Montant en espèces (DZD)' : 'Montant reçu (DZD)'}
                          <input type="number" min="0" step="0.01" inputMode="decimal"
                            value={posCashReceived}
                            onChange={e => setPosCashReceived(e.target.value)}
                            placeholder="0,00" />
                        </label>
                      )}
                      {posPaymentMethod === 'mixed' && (
                        <label className="field">
                          Montant payé par carte (DZD)
                          <input type="number" min="0" step="0.01" inputMode="decimal"
                            value={posCardAmount}
                            onChange={e => setPosCardAmount(e.target.value)}
                            placeholder="0,00" />
                        </label>
                      )}
                      <div className="pos-payment-result">
                        <div><span>Total à payer</span><strong>{posPaymentTotal.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD</strong></div>
                        {posPaymentMethod === 'mixed' && (
                          <div><span>Total déclaré payé</span><strong>{posPaidValue.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD</strong></div>
                        )}
                        <div className={posRemainingValue > 0 ? 'pos-payment-warning' : 'pos-payment-ok'}>
                          <span>{posRemainingValue > 0 ? 'Reste à payer' : 'Monnaie à rendre'}</span>
                          <strong>{(posRemainingValue > 0 ? posRemainingValue : posChangeValue).toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} DZD</strong>
                        </div>
                      </div>
                      <p className="pos-payment-note">Calcul indicatif uniquement : le mode de paiement n’est pas encore enregistré dans la base de données.</p>
                    </section>
                    <button type="button" className="primary-button pos-checkout" disabled={posBusy || !posCart.length} onClick={() => void finishPOS()}>{posBusy ? 'Validation…' : 'Valider la vente'}</button>
                    <button type="button" className="secondary-button" disabled={posBusy || !posCart.length} onClick={() => setPosCart([])}>Vider le panier</button>
                  </div>
                </div>
              </section>

            ) : currentView === 'webOrders' ? (
              <WebOrdersModule storeId={storeId} storeName={stores.find(store => store.id === storeId)?.name || 'StylePro Manager'} onOpenDelivery={() => setCurrentView('livraisons')} />

            ) : currentView === 'returns' ? (
              <section className="panel returns-panel">
                <div className="panel-heading">
                  <div className="panel-title">
                    <RotateCcw size={22} />
                    <div>
                      <h2>Retours / Remboursements</h2>
                      <p>Recherchez une facture et sélectionnez les articles retournés.</p>
                    </div>
                  </div>
                </div>

                <div className="returns-mode-switch" role="group" aria-label="Type d’opération">
                  <button type="button" className={returnMode === 'refund' ? 'active' : ''} onClick={() => setReturnMode('refund')}>
                    <RotateCcw size={16}/> Retour / remboursement
                  </button>
                  <button type="button" className={returnMode === 'exchange' ? 'active' : ''} onClick={() => setReturnMode('exchange')}>
                    <RefreshCw size={16}/> Échange
                  </button>
                </div>
                {returnMode === 'exchange' && (
                  <div className="returns-exchange-note">
                    <strong>Procédure d’échange :</strong> le retour sera enregistré avec son remboursement d’origine. Ensuite, utilisez « Nouvelle vente de remplacement » pour enregistrer le nouvel article dans le POS. Les deux opérations restent visibles séparément dans l’historique.
                  </div>
                )}

                <form className="returns-search" onSubmit={e => { e.preventDefault(); void searchReturnSale() }}>
                  <label className="field">
                    Numéro de facture
                    <input
                      value={returnSearch}
                      onChange={e => setReturnSearch(e.target.value)}
                      placeholder="Ex. 10025"
                      inputMode="numeric"
                    />
                  </label>
                  <button className="primary-button" type="submit" disabled={returnLoading || !storeId}>
                    {returnLoading ? 'Recherche…' : 'Rechercher la facture'}
                  </button>
                </form>

                {returnSale && (
                  <>
                    <div className="returns-sale-summary">
                      <div><small>Facture</small><strong>#{returnSale.sale_number}</strong></div>
                      <div><small>Date</small><strong>{new Date(returnSale.created_at).toLocaleDateString('fr-DZ')}</strong></div>
                      <div><small>Total initial</small><strong>{Number(returnSale.total).toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} {returnSale.currency || 'DZD'}</strong></div>
                    </div>

                    <label className="field returns-reason">
                      Motif du retour
                      <select value={returnReason} onChange={e => setReturnReason(e.target.value)}>
                        <option value="Retour produit">Retour produit</option>
                        <option value="Taille incorrecte">Taille incorrecte</option>
                        <option value="Défaut produit">Défaut produit</option>
                        <option value="Erreur de vente">Erreur de vente</option>
                        <option value="Autre">Autre</option>
                      </select>
                    </label>
                    <label className="field returns-reason">
                      Mode de remboursement
                      <select value={returnRefundMethod} onChange={e => setReturnRefundMethod(e.target.value as 'cash' | 'card' | 'transfer' | 'other')}>
                        <option value="cash">Remboursement en espèces</option>
                        <option value="card">Remboursement par carte</option>
                        <option value="transfer">Virement</option>
                        <option value="other">Autre</option>
                      </select>
                    </label>

                    <div className="table-wrap returns-table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Article</th>
                            <th>Vendu</th>
                            <th>Déjà retourné</th>
                            <th>Restant</th>
                            <th>Prix unit.</th>
                            <th>Qté retour</th>
                            <th>Remettre en stock</th>
                          </tr>
                        </thead>
                        <tbody>
                          {returnLines.map(line => (
                            <tr key={line.sale_item_id}>
                              <td>
                                <strong>{line.name}</strong>
                                <small className="returns-sku">{line.sku}</small>
                                <small>{[line.size, line.color].filter(Boolean).join(' · ') || '—'}</small>
                              </td>
                              <td>{line.sold_quantity}</td>
                              <td>{line.already_returned}</td>
                              <td>{line.remaining}</td>
                              <td>{line.unit_price.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} {returnSale.currency || 'DZD'}</td>
                              <td>
                                <input
                                  className="returns-quantity"
                                  aria-label={`Quantité à retourner : ${line.name}`}
                                  type="number"
                                  min="0"
                                  max={line.remaining}
                                  step="1"
                                  value={line.quantity}
                                  disabled={line.remaining === 0 || returnBusy}
                                  onChange={e => {
                                    const parsed = Number(e.target.value)
                                    const quantity = Number.isFinite(parsed)
                                      ? Math.min(line.remaining, Math.max(0, Math.floor(parsed)))
                                      : 0
                                    setReturnLines(rows => rows.map(row =>
                                      row.sale_item_id === line.sale_item_id ? {...row, quantity} : row
                                    ))
                                  }}
                                />
                              </td>
                              <td>
                                <label className="returns-restock">
                                  <input
                                    type="checkbox"
                                    checked={line.restock}
                                    disabled={line.remaining === 0 || returnBusy}
                                    onChange={e => setReturnLines(rows => rows.map(row =>
                                      row.sale_item_id === line.sale_item_id
                                        ? {...row, restock: e.target.checked}
                                        : row
                                    ))}
                                  />
                                  Oui
                                </label>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="pos-summary returns-total">
                      <div className="pos-summary-line">
                        <span>Articles sélectionnés</span>
                        <strong>{returnLines.reduce((sum, line) => sum + line.quantity, 0)}</strong>
                      </div>
                      <div className="pos-total">
                        <span>Montant estimé à rembourser</span>
                        <strong>
                          {returnLines.reduce((sum, line) => sum + line.quantity * line.unit_price, 0)
                             .toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} {returnSale.currency || 'DZD'}
                        </strong>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="primary-button returns-confirm"
                      disabled={returnBusy || !returnLines.some(line => line.quantity > 0)}
                      onClick={() => {
                        const count = returnLines.reduce((sum, line) => sum + line.quantity, 0)
                        if (window.confirm(`Confirmer le retour de ${count} article(s) ? Cette opération ne peut pas être annulée depuis cette page.`)) {
                          void submitReturn()
                        }
                      }}
                    >
                      {returnBusy ? 'Enregistrement…' : returnMode === 'exchange' ? 'Confirmer le retour pour échange' : 'Confirmer le retour'}
                    </button>
                  </>
                )}

                {!returnSale && !returnLoading && (
                  <div className="empty-state">
                    <RotateCcw size={28} />
                    <strong>Aucun retour en cours</strong>
                    <p>Recherchez une facture terminée pour consulter les quantités retournables.</p>
                  </div>
                )}

                {pendingExchange && (
                  <div className="returns-exchange-next">
                    <div><strong>Retour d’échange enregistré — facture #{pendingExchange.saleNumber}</strong><span>Valeur du retour : {pendingExchange.refundTotal.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} {pendingExchange.currency}. Enregistrez maintenant l’article de remplacement comme une nouvelle vente.</span></div>
                    <button type="button" className="primary-button" onClick={() => { setCurrentView('sales'); setMessage(`Échange de la facture #${pendingExchange.saleNumber} : enregistrez la vente de remplacement.`) }}>Nouvelle vente de remplacement <ChevronRight size={16}/></button>
                    <button type="button" className="icon-button" aria-label="Fermer" onClick={() => setPendingExchange(null)}><X size={16}/></button>
                  </div>
                )}

                <section className="returns-history">
                  <div className="returns-history-head">
                    <div><h3>Historique des retours & échanges</h3><p>Jusqu’aux 200 dernières opérations enregistrées dans cette boutique.</p></div>
                    <div className="returns-history-actions">
                      <input value={returnHistorySearch} onChange={e => setReturnHistorySearch(e.target.value)} placeholder="Rechercher facture, motif…" aria-label="Rechercher dans l’historique"/>
                      <button type="button" className="secondary-button" onClick={() => void loadReturnHistory()} disabled={returnHistoryLoading}><RefreshCw size={15}/> Actualiser</button>
                      <button type="button" className="secondary-button" onClick={exportReturnHistory} disabled={!filteredReturnHistory.length}><Download size={15}/> CSV</button>
                    </div>
                  </div>
                  <div className="returns-history-kpis">
                    <article><span>Opérations</span><strong>{returnHistory.length}</strong></article>
                    <article><span>Montant retourné</span><strong>{returnHistory.reduce((sum,row)=>sum+row.total,0).toLocaleString('fr-DZ',{maximumFractionDigits:2})} {stores.find(store=>store.id===storeId)?.currency || 'DZD'}</strong></article>
                    <article><span>Articles retournés</span><strong>{returnHistory.reduce((sum,row)=>sum+row.quantity,0)}</strong></article>
                    <article><span>Remis en stock</span><strong>{returnHistory.reduce((sum,row)=>sum+row.restocked_quantity,0)}</strong></article>
                  </div>
                  <div className="table-wrap returns-history-table-wrap">
                    <table>
                      <thead><tr><th>Date</th><th>Facture</th><th>Type</th><th>Motif</th><th>Articles</th><th>Quantité</th><th>Mode</th><th>Montant</th><th>Reçu</th></tr></thead>
                      <tbody>
                        {filteredReturnHistory.map(row => (
                          <tr key={row.id}>
                            <td>{new Date(row.created_at).toLocaleDateString('fr-DZ')}</td>
                            <td><strong>#{row.sale_number || '—'}</strong></td>
                            <td><span className={row.reason.toLowerCase().includes('échange') ? 'returns-type-exchange' : 'returns-type-refund'}>{row.reason.toLowerCase().includes('échange') ? 'Échange' : 'Remboursement'}</span></td>
                            <td>{row.reason}</td>
                            <td>{row.item_count}</td><td>{row.quantity}</td><td>{row.refund_method}</td>
                            <td><strong>{row.total.toLocaleString('fr-DZ',{minimumFractionDigits:2,maximumFractionDigits:2})} {row.currency}</strong></td>
                            <td><button type="button" className="secondary-button returns-print-button" onClick={()=>void printReturnReceipt(row)}><Printer size={14}/> Imprimer</button></td>
                          </tr>
                        ))}
                        {!filteredReturnHistory.length && <tr><td colSpan={9} className="returns-history-empty">{returnHistoryLoading?'Chargement de l’historique…':returnHistory.length?'Aucun résultat pour cette recherche.':'Aucun retour enregistré pour cette boutique.'}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </section>
              </section>
            ) : currentView === 'customers' ? (
              <>
              <CustomerDepositsModule
                storeId={storeId}
                storeName={stores.find(store => store.id === storeId)?.name || storeName || 'StylePro Manager'}
                userId={user?.id || ''}
                currency={stores.find(store => store.id === storeId)?.currency || 'DZD'}
                canAdd={currentRole === 'admin' || modulePermissions.clients?.can_add === true}
                canEdit={currentRole === 'admin' || modulePermissions.clients?.can_edit === true}
                onCustomersChange={setPosCustomers}
              />
              <section className="panel customers-crm-panel">
                {(() => {
                  const metrics = posCustomers.map(customer => {
                    const purchases = customerSales.filter(sale => sale.customer_id === customer.id)
                    return {...customer, orderCount: purchases.length, totalSpent: purchases.reduce((sum, sale) => sum + Math.max(0, sale.total - sale.returned_total), 0),
                      lastPurchase: purchases.reduce<string | null>((latest, sale) => !latest || sale.created_at > latest ? sale.created_at : latest, null)}
                  }).sort((a, b) => b.totalSpent - a.totalSpent)
                  const filtered = metrics.filter(customer => `${customer.full_name} ${customer.phone || ''}`.toLowerCase().includes(customerSearch.trim().toLowerCase()))
                  const activeBuyers = metrics.filter(customer => customer.orderCount > 0).length
                  const totalRevenue = metrics.reduce((sum, customer) => sum + customer.totalSpent, 0)
                  const topCustomer = metrics[0]
                  const currency = stores.find(store => store.id === storeId)?.currency || 'DZD'
                  return <>
                    <div className="panel-title"><Users size={20}/><div><h2>Clients & fidélisation</h2><p>Historique d’achat et valeur commerciale des clients enregistrés.</p></div></div>
                    <div className="customer-crm-kpis">
                      <div><span>Clients enregistrés</span><strong>{posCustomers.length}</strong></div>
                      <div><span>Clients acheteurs</span><strong>{activeBuyers}</strong></div>
                      <div><span>Ventes nettes clients</span><strong>{totalRevenue.toLocaleString('fr-DZ', {maximumFractionDigits: 2})} {currency}</strong></div>
                      <div><span>Meilleur client</span><strong>{topCustomer?.full_name || '—'}</strong><small>{topCustomer ? `${topCustomer.totalSpent.toLocaleString('fr-DZ', {maximumFractionDigits: 2})} ${currency}` : 'Aucun achat'}</small></div>
                    </div>
                    <div className="customer-crm-toolbar">
                      <input value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} placeholder="Rechercher un client par nom ou téléphone" />
                      <span>{customerSalesLoading ? 'Chargement de l’historique…' : `${filtered.length} client(s) affiché(s)`}</span>
                    </div>
                    {!posCustomers.length ? <div className="empty-state"><Users size={28}/><p>Aucun client trouvé.</p></div> :
                      <div className="table-wrap"><table><thead><tr><th>Client</th><th>Téléphone</th><th>Nombre d’achats</th><th>Total net</th><th>Dernier achat</th></tr></thead><tbody>
                        {filtered.map(customer => <tr key={customer.id}><td><strong>{customer.full_name}</strong></td><td>{customer.phone || '—'}</td><td>{customer.orderCount}</td>
                          <td><strong>{customer.totalSpent.toLocaleString('fr-DZ', {minimumFractionDigits: 2, maximumFractionDigits: 2})} {currency}</strong></td>
                          <td>{customer.lastPurchase ? new Date(customer.lastPurchase).toLocaleDateString('fr-DZ') : 'Aucun achat'}</td></tr>)}
                      </tbody></table></div>}
                  </>
                })()}
              </section>
              </>
            ) : currentView === 'statistics' ? (
              <>
                <div className="welcome">
                  <div>
                    <p className="eyebrow">PILOTAGE COMMERCIAL</p>
                    <h1>Statistiques</h1>
                    <p className="muted">Indicateurs de la boutique sélectionnée.</p>
                  </div>
                  <button type="button" className="secondary-button"
                    disabled={analyticsLoading || !storeId}
                    onClick={() => void loadAnalytics()}>
                    <RefreshCw size={16} /> {analyticsLoading ? 'Actualisation…' : 'Actualiser'}
                  </button>
                </div>
                {(() => {
                  const now = new Date()
                  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
                  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
                  const completedAt = (s: AnalyticsData['sales'][number]) =>
                    new Date(s.completed_at || s.created_at)
                  const todaySales = analytics.sales.filter(s => completedAt(s) >= dayStart)
                  const monthSales = analytics.sales.filter(s => completedAt(s) >= monthStart)
                  const todayIds = new Set(todaySales.map(s => s.id))
                  const monthIds = new Set(monthSales.map(s => s.id))
                  const todayReturns = analytics.returns
                    .filter(r => new Date(r.created_at) >= dayStart && todayIds.has(r.sale_id))
                    .reduce((sum, r) => sum + Number(r.total || 0), 0)
                  const monthReturns = analytics.returns
                    .filter(r => new Date(r.created_at) >= monthStart && monthIds.has(r.sale_id))
                    .reduce((sum, r) => sum + Number(r.total || 0), 0)
                  const todayRevenue = todaySales.reduce((sum, s) => sum + Number(s.total || 0), 0)
                  const monthRevenue = monthSales.reduce((sum, s) => sum + Number(s.total || 0), 0)
                  const monthExpenses = analytics.expenses
                    .filter(e => {
                      const d = new Date(`${e.expense_date}T00:00:00`)
                      return d >= monthStart && d <= now
                    })
                    .reduce((sum, e) => sum + Number(e.amount || 0), 0)
                  const netToday = todayRevenue - todayReturns
                  const netMonth = monthRevenue - monthReturns
                  const currency = stores.find(s => s.id === storeId)?.currency || 'DZD'
                  const money = (n: number) => `${n.toLocaleString('fr-DZ', {
                    minimumFractionDigits: 2, maximumFractionDigits: 2
                  })} ${currency}`
                  return <>
                    <div className="stats-grid analytics-grid">
                      <div className="stat-card"><div className="stat-icon green"><TrendingUp /></div><span>Ventes nettes aujourd'hui</span><strong>{money(netToday)}</strong><small>{todaySales.length} facture(s) complétée(s), retours déduits</small></div>
                      <div className="stat-card"><div className="stat-icon blue"><ShoppingBag /></div><span>Ventes nettes du mois</span><strong>{money(netMonth)}</strong><small>{monthSales.length} facture(s), retours déduits</small></div>
                      <div className="stat-card"><div className="stat-icon violet"><Store /></div><span>Panier moyen du mois</span><strong>{money(monthSales.length ? monthRevenue / monthSales.length : 0)}</strong><small>Calculé avant déduction des retours</small></div>
                      <div className="stat-card"><div className="stat-icon blue"><TrendingUp /></div><span>Nombre de ventes aujourd'hui</span><strong>{todaySales.length}</strong><small>Ventes au statut completed</small></div>
                      <div className="stat-card"><div className="stat-icon violet"><Package /></div><span>Dépenses du mois</span><strong>{money(monthExpenses)}</strong><small>Dépenses enregistrées dans l'application</small></div>
                      <div className="stat-card"><div className="stat-icon green"><AlertCircle /></div><span>Variantes en stock faible</span><strong>{analytics.lowStock.length}</strong><small>Stock inférieur ou égal au minimum configuré</small></div>
                    </div>
                    <section className="panel">
                      <div className="panel-title"><TrendingUp size={20}/><div><h2>Ventes récentes</h2><p>Les 8 dernières factures complétées de cette boutique.</p></div></div>
                      {analyticsLoading ? <p className="muted">Chargement des données…</p> :
                        !analytics.sales.length ? <div className="empty-state"><ShoppingBag size={26}/><p>Aucune vente complétée pour le moment.</p></div> :
                        <div className="table-wrap"><table><thead><tr><th>Facture</th><th>Date</th><th>Montant</th><th>Statut</th></tr></thead>
                          <tbody>{analytics.sales.slice(0, 8).map(s => <tr key={s.id}>
                            <td>#{s.sale_number}</td>
                            <td>{new Date(s.completed_at || s.created_at).toLocaleString('fr-DZ')}</td>
                            <td>{money(Number(s.total || 0))}</td>
                            <td><span className="analytics-status">Complétée</span></td>
                          </tr>)}</tbody></table></div>}
                    </section>
                    <section className="panel">
                      <div className="panel-title"><AlertCircle size={20}/><div><h2>Alertes de stock</h2><p>Variantes actives au seuil minimum ou en dessous.</p></div></div>
                      {!analytics.lowStock.length ? <div className="empty-state"><Package size={26}/><p>Aucune alerte de stock selon les seuils configurés.</p></div> :
                        <div className="table-wrap"><table><thead><tr><th>Référence</th><th>Stock actuel</th><th>Stock minimum</th></tr></thead>
                          <tbody>{analytics.lowStock.slice(0, 12).map(v => <tr key={v.id}>
                            <td>{v.sku}</td><td>{v.current}</td><td>{v.minimum}</td>
                          </tr>)}</tbody></table></div>}
                    </section>
                    <p className="muted analytics-disclaimer">Les chiffres sont calculés à partir des ventes complétées et des données actuellement enregistrées. Les dépenses ne constituent pas à elles seules un calcul du bénéfice net comptable.</p>
                  </>
                })()}
              </>
            ) : currentView === 'promotions' ? (
              <>
                <div className="welcome">
                  <div>
                    <p className="eyebrow">OFFRES COMMERCIALES</p>
                    <h1>Promotions</h1>
                    <p className="muted">Créez et gérez les remises de votre boutique.</p>
                  </div>
                  <button type="button" className="secondary-button" onClick={() => void loadPromotions()} disabled={promotionLoading || !storeId}>
                    <RefreshCw size={16} /> Actualiser
                  </button>
                </div>

                <section className="panel">
                  <div className="panel-title">
                    <TrendingUp size={20} />
                    <div>
                      <h2>{promotionEditingId ? 'Modifier la promotion' : 'Nouvelle promotion'}</h2>
                      <p>Une remise par produit. Les promotions ne sont pas encore appliquées automatiquement à la caisse.</p>
                    </div>
                  </div>

                  <form className="promotion-form" onSubmit={savePromotion}>
                    <label>Nom de la promotion *
                      <input value={promotionName} onChange={e => setPromotionName(e.target.value)} required maxLength={150} placeholder="Ex. Soldes d’hiver" />
                    </label>
                    <label>Description
                      <input value={promotionDescription} onChange={e => setPromotionDescription(e.target.value)} maxLength={500} placeholder="Description facultative" />
                    </label>
                    <div className="promotion-fields">
                      <label>Type de remise
                        <select value={promotionType} onChange={e => setPromotionType(e.target.value as 'amount' | 'percent')}>
                          <option value="percent">Pourcentage (%)</option>
                          <option value="amount">Montant fixe</option>
                        </select>
                      </label>
                      <label>{promotionType === 'percent' ? 'Remise (%)' : `Remise (${stores.find(s => s.id === storeId)?.currency || 'DZD'})`}
                        <input type="number" min="0.01" max={promotionType === 'percent' ? 100 : undefined} step="0.01" value={promotionValue} onChange={e => setPromotionValue(e.target.value)} required />
                      </label>
                      <label>Date et heure de début
                        <input type="datetime-local" value={promotionStart} onChange={e => setPromotionStart(e.target.value)} required />
                      </label>
                      <label>Date et heure de fin
                        <input type="datetime-local" value={promotionEnd} onChange={e => setPromotionEnd(e.target.value)} required />
                      </label>
                    </div>

                    <div className="promotion-active-card">
  <div className="promotion-active-copy">
    <span className="promotion-active-icon">
      <Check size={18} />
    </span>
    <div>
      <strong>Promotion activée</strong>
      <small>
        {promotionActive
          ? 'Cette offre est marquée comme active.'
          : 'Cette offre restera désactivée.'}
      </small>
    </div>
  </div>

  <button
    type="button"
    role="switch"
    aria-checked={promotionActive}
    aria-label="Activer ou désactiver la promotion"
    className={`promotion-switch ${promotionActive ? 'is-on' : ''}`}
    onClick={() => setPromotionActive(value => !value)}
  >
    <span />
  </button>
</div>

<div className="promotion-product-section">
  <div className="promotion-product-heading">
    <div>
      <strong>Produits concernés</strong>
      <p className="muted">
        {promotionProductIds.length} produit(s) sélectionné(s)
      </p>
    </div>

    <div className="promotion-product-tools">
      <button
        type="button"
        className="secondary-button"
        onClick={() => {
          const visibleIds = products
            .filter(p => {
              if (!p.active) return false

              const variants = posVariants.filter(v => v.product_id === p.id)
              const query = promotionSearch.trim().toLocaleLowerCase()

              return (
                !query ||
                p.name.toLocaleLowerCase().includes(query) ||
                variants.some(v =>
                  [v.sku, v.barcode, v.size, v.color]
                    .some(value =>
                      (value ?? '').toLocaleLowerCase().includes(query)
                    )
                )
              )
            })
            .map(p => p.id)

          setPromotionProductIds(ids => [
            ...new Set([...ids, ...visibleIds])
          ])
        }}
      >
        <CheckSquare size={16} /> Tout sélectionner
      </button>

      <button
        type="button"
        className="secondary-button"
        onClick={() => setPromotionProductIds([])}
      >
        <Square size={16} /> Tout désélectionner
      </button>
    </div>

    <div className="promotion-search-box">
      <Search size={18} />
      <input
        value={promotionSearch}
        onChange={e => setPromotionSearch(e.target.value)}
        placeholder="Nom, référence, code-barres, taille…"
        aria-label="Rechercher un produit"
      />
    </div>
  </div>

  <div className="promotion-product-grid">
    {products
      .filter(product => {
        if (!product.active) return false

        const query = promotionSearch.trim().toLocaleLowerCase()
        const variants = posVariants.filter(v => v.product_id === product.id)

        return (
          !query ||
          product.name.toLocaleLowerCase().includes(query) ||
          variants.some(v =>
            [v.sku, v.barcode, v.size, v.color]
              .some(value =>
                (value ?? '').toLocaleLowerCase().includes(query)
              )
          )
        )
      })
      .map(product => {
        const selected = promotionProductIds.includes(product.id)
        const variants = posVariants.filter(
          v => v.product_id === product.id
        )

        const prices = variants
          .filter(v => v.active)
          .map(v => Number(v.sale_price))
          .filter(price => Number.isFinite(price) && price >= 0)

        const minPrice = prices.length ? Math.min(...prices) : null
        const maxPrice = prices.length ? Math.max(...prices) : null

        const stock = variants.reduce(
          (total, variant) =>
            total + (posStocks[variant.id] ?? 0),
          0
        )

        const brand = brands.find(b => b.id === product.brand_id)?.name
        const category = categories.find(
          c => c.id === product.category_id
        )?.name

        const discountedPrice = (price: number) =>
          Math.max(
            0,
            promotionType === 'percent'
              ? price * (1 - Number(promotionValue || 0) / 100)
              : price - Number(promotionValue || 0)
          )

        return (
          <label
            key={product.id}
            className={`promotion-product-card ${selected ? 'is-selected' : ''}`}
          >
            <input
              className="promotion-product-checkbox"
              type="checkbox"
              checked={selected}
              onChange={e =>
                setPromotionProductIds(ids =>
                  e.target.checked
                    ? [...ids, product.id]
                    : ids.filter(id => id !== product.id)
                )
              }
            />

            <span className="promotion-product-check">
              <Check size={14} />
            </span>

            <span className="promotion-product-card-content">
              <span className="promotion-product-title">
                {product.name}
              </span>

              <span className="promotion-product-meta">
                {brand || 'Sans marque'}
                {category ? ` · ${category}` : ''}
              </span>

              <span className="promotion-product-variants">
                {variants.length
                  ? `${variants.length} variante(s)`
                  : 'Aucune variante active chargée'}
              </span>

              {variants.length > 0 && (
                <span className="promotion-product-reference">
                  {variants
                    .slice(0, 3)
                    .map(v =>
                      [
                        v.sku || 'Sans réf.',
                        v.size,
                        v.color,
                        v.barcode ? `CB ${v.barcode}` : null
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    )
                    .join(' / ')}
                  {variants.length > 3 ? ' …' : ''}
                </span>
              )}

              <span className="promotion-product-bottom">
                <span className="promotion-product-price">
                  {minPrice === null
                    ? 'Prix non disponible'
                    : minPrice === maxPrice
                      ? `${new Intl.NumberFormat('fr-DZ', {style: 'currency', currency: stores.find(s => s.id === storeId)?.currency || 'DZD'}).format(minPrice)}`
                      : `${new Intl.NumberFormat('fr-DZ', {style: 'currency', currency: stores.find(s => s.id === storeId)?.currency || 'DZD'}).format(minPrice)} – ${new Intl.NumberFormat('fr-DZ', {style: 'currency', currency: stores.find(s => s.id === storeId)?.currency || 'DZD'}).format(maxPrice ?? minPrice ?? 0)}`}
                </span>

                <span
                  className={`promotion-stock ${
                    stock <= 0 ? 'is-empty' : ''
                  }`}
                >
                  Stock : {stock}
                </span>
              </span>

              {selected && minPrice !== null && (
                <span className="promotion-price-preview">
                  Après remise : {new Intl.NumberFormat('fr-DZ', {style: 'currency', currency: stores.find(s => s.id === storeId)?.currency || 'DZD'}).format(discountedPrice(minPrice))}
                  {maxPrice !== null && maxPrice !== minPrice
                    ? ` – ${new Intl.NumberFormat('fr-DZ', {style: 'currency', currency: stores.find(s => s.id === storeId)?.currency || 'DZD'}).format(discountedPrice(maxPrice))}`
                    : ''}
                </span>
              )}
            </span>
          </label>
        )
      })}

    {!products.some(product => {
      if (!product.active) return false

      const query = promotionSearch.trim().toLocaleLowerCase()
      const variants = posVariants.filter(v => v.product_id === product.id)

      return (
        !query ||
        product.name.toLocaleLowerCase().includes(query) ||
        variants.some(v =>
          [v.sku, v.barcode, v.size, v.color]
            .some(value =>
              (value ?? '').toLocaleLowerCase().includes(query)
            )
        )
      )
    }) && (
      <div className="promotion-no-products">
        <Package size={26} />
        <strong>Aucun produit trouvé</strong>
        <span>Essayez un autre nom ou une autre référence.</span>
      </div>
    )}
  </div>
</div>
                  {promotionSaving && (
                    <p className="muted" role="status">
                      Enregistrement de la promotion…
                    </p>
                  )}

                  <div className="promotion-form-actions">
                    {promotionEditingId && (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={resetPromotionForm}
                        disabled={promotionSaving}
                      >
                        Annuler
                      </button>
                    )}

                    <button
                      type="submit"
                      className="primary-button"
                      disabled={promotionSaving || !storeId}
                    >
                      {promotionSaving
                        ? 'Enregistrement…'
                        : promotionEditingId
                          ? 'Enregistrer les modifications'
                          : 'Enregistrer la promotion'}
                    </button>
                  </div>
</form>
                </section>

                <section className="panel">
                  <div className="panel-title">
                    <Package size={20} />
                    <div><h2>Promotions enregistrées</h2><p>{promotions.length} offre(s) pour la boutique sélectionnée.</p></div>
                  </div>
                  {promotionLoading ? <p className="muted">Chargement des promotions…</p> :
                    promotions.length === 0 ? (
                      <div className="empty-state"><TrendingUp size={28} /><strong>Aucune promotion</strong><p>Créez votre première offre avec le formulaire ci-dessus.</p></div>
                    ) : (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Promotion</th><th>Remise</th><th>Période</th><th>État</th><th>Actions</th></tr></thead>
                          <tbody>
                            {promotions.map(promotion => {
                              const now = Date.now()
                              const start = new Date(promotion.start_at).getTime()
                              const end = new Date(promotion.end_at).getTime()
                              const status = !promotion.is_active ? 'Désactivée' : now < start ? 'À venir' : now > end ? 'Terminée' : 'Active'
                              return <tr key={promotion.id}>
                                <td>
                                  <strong>{promotion.name}</strong>
                                  {promotion.description && <small className="promotion-description">{promotion.description}</small>}
                                  <small className="promotion-description">
                                    {(() => {
                                      const linkedIds = promotionProductIdsByPromotion[promotion.id] ?? []
                                      return `${linkedIds.length} produit${linkedIds.length > 1 ? 's' : ''} associé${linkedIds.length > 1 ? 's' : ''}`
                                    })()}
                                  </small>
                                  {(promotionProductIdsByPromotion[promotion.id] ?? []).length > 0 && (
                                    <ul className="promotion-product-list">
                                      {(promotionProductIdsByPromotion[promotion.id] ?? []).map(productId => {
                                        const product = products.find(item => item.id === productId)
                                        const variants = posVariants.filter(
                                          variant => variant.product_id === productId && variant.active
                                        )
                                        const currency = stores.find(store => store.id === storeId)?.currency || 'DZD'

                                        return (
                                          <li key={productId} className="promotion-product-detail">
                                            <strong>{product ? product.name : 'Produit indisponible'}</strong>

                                            {variants.length === 0 ? (
                                              <small className="promotion-description">
                                                Aucune variante active ou prix disponible.
                                              </small>
                                            ) : (
                                              <ul className="promotion-variant-list">
                                                {variants.map(variant => {
                                                  const originalPrice = Math.max(0, Number(variant.sale_price) || 0)
                                                  const requestedDiscount = promotion.discount_type === 'percent'
                                                    ? originalPrice * Math.min(100, Math.max(0, Number(promotion.discount_value) || 0)) / 100
                                                    : Math.min(originalPrice, Math.max(0, Number(promotion.discount_value) || 0))
                                                  const discount = Math.round(requestedDiscount * 100) / 100
                                                  const finalPrice = Math.max(0, Math.round((originalPrice - discount) * 100) / 100)
                                                  const stock = Number(posStocks[variant.id] ?? 0)

                                                  return (
                                                    <li key={variant.id} className="promotion-variant-detail">
                                                      <small>
                                                        {[
                                                          variant.size ? `Taille : ${variant.size}` : null,
                                                          variant.color ? `Couleur : ${variant.color}` : null,
                                                          `Réf. : ${variant.sku}`,
                                                        ].filter(Boolean).join(' · ')}
                                                      </small>
                                                      <small>
                                                        Prix initial : {originalPrice.toLocaleString('fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
                                                      </small>
                                                      <small>
                                                        Remise : −{discount.toLocaleString('fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
                                                        {promotion.discount_type === 'percent' ? ` (${promotion.discount_value} %)` : ''}
                                                      </small>
                                                      <strong>
                                                        Prix promotionnel : {finalPrice.toLocaleString('fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}
                                                      </strong>
                                                      <small>Stock actuel : {stock}</small>
                                                    </li>
                                                  )
                                                })}
                                              </ul>
                                            )}
                                          </li>
                                        )
                                      })}
                                    </ul>
                                  )}
                                </td>
                                <td>{promotion.discount_type === 'percent' ? `${promotion.discount_value}%` : `${Number(promotion.discount_value).toLocaleString('fr-DZ')} ${stores.find(s => s.id === storeId)?.currency || 'DZD'}`}</td>
                                <td><small>{new Date(promotion.start_at).toLocaleString('fr-DZ')}</small><small className="promotion-description">au {new Date(promotion.end_at).toLocaleString('fr-DZ')}</small></td>
                                <td><span className={`promotion-status ${status === 'Active' ? 'is-active' : ''}`}>{status}</span></td>
                                <td><div className="promotion-row-actions">
                                  <button type="button" className="secondary-button" onClick={() => void editPromotion(promotion)}><Pencil size={14} /> Modifier</button>
                                  <button type="button" className="secondary-button" onClick={() => void togglePromotion(promotion)}>{promotion.is_active ? 'Désactiver' : 'Activer'}</button>
                                </div></td>
                              </tr>
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                </section>
              </>
   ) : currentView === 'settings' ? (
              <div className="settings-page">
                <div className="welcome">
                  <div>
                    <p className="eyebrow">CONFIGURATION</p>
                    <h1>Paramètres</h1>
                    <p className="muted">Personnalisez votre espace et vos préférences.</p>
                  </div>
                  <div className="secure-label"><ShieldCheck size={17} /> Compte sécurisé</div>
                </div>

                <nav className="settings-quick-nav" aria-label="Rubriques des paramètres">
                  <a href="#settings-store">Boutique & livraison</a>
                  <a href="#settings-appearance">Apparence</a>
                  <a href="#settings-notifications">Notifications</a>
                  <a href="#settings-language">Langue</a>
                  {hasModuleView('users') && <a href="#settings-users">Utilisateurs</a>}
                  <a href="#settings-account">Compte</a>
                </nav>

                <div className="settings-section-heading">
                  <span className="settings-section-number">01</span>
                  <div><h2>Configuration de la boutique</h2><p>Identité, coordonnées et paramètres de livraison.</p></div>
                </div>
                <StorePrintSettings key={storeId} storeId={storeId} storeName={stores.find(store => store.id === storeId)?.name || 'Boutique'} canEdit={currentRole === 'admin' || currentRole === 'manager' || isGlobalAdmin} />

                {(currentRole === 'admin' || isGlobalAdmin) && (
                  <section id="settings-landing" className="panel" style={{ marginTop: 18 }}>
                    <div className="panel-title">
                      <Globe2 size={21} />
                      <div>
                        <h2>Accès à la Landing Page</h2>
                        <p>Contrôlez l’accès public et l’affichage du bouton pour les utilisateurs de cette boutique.</p>
                      </div>
                    </div>
                    <label className="field" style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18 }}>
                      <input type="checkbox" checked={landingSettings.landing_enabled} onChange={event => setLandingSettings(current => ({ ...current, landing_enabled: event.target.checked }))} disabled={!landingSettingsLoaded || landingSettingsSaving} />
                      <span>
                        <strong>Activer la Landing Page</strong>
                        <small style={{ display: 'block', opacity: 0.72 }}>Si désactivée, les visiteurs ne pourront plus ouvrir la boutique, même avec le lien direct.</small>
                      </span>
                    </label>
                    <label className="field" style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14 }}>
                      <input type="checkbox" checked={landingSettings.landing_button_visible} onChange={event => setLandingSettings(current => ({ ...current, landing_button_visible: event.target.checked }))} disabled={!landingSettingsLoaded || landingSettingsSaving || !landingSettings.landing_enabled} />
                      <span>
                        <strong>Afficher le bouton Landing Page aux utilisateurs</strong>
                        <small style={{ display: 'block', opacity: 0.72 }}>Affiche ou masque le raccourci dans le menu latéral des utilisateurs autorisés.</small>
                      </span>
                    </label>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
                      <button type="button" className="primary-button" onClick={() => void saveLandingSettings()} disabled={!landingSettingsLoaded || landingSettingsSaving}>
                        {landingSettingsSaving ? 'Enregistrement…' : 'Enregistrer les paramètres'}
                      </button>
                    </div>
                  </section>
                )}

                <section id="settings-appearance" className="panel appearance-panel">
                  <div className="panel-title">
                    <Settings size={21} />
                    <div>
                      <h2>Thème & Apparence</h2>
                      <p>Personnalisez l'apparence de votre espace de travail.</p>
                    </div>
                  </div>
                  <label className="field appearance-field">
                    Thème de l'interface
                    <select value={themeMode} onChange={event => setThemeMode(event.target.value as ThemeMode)}>
                      <option value="light">Clair</option>
                      <option value="dark">Sombre</option>
                      <option value="system">Système — automatique</option>
                    </select>
                  </label>
                  <p className="palette-label">Couleur principale</p>
                  <div className="palette-options">
                    {([
                      ['beige', '#8a6a3d', 'Beige'],
                      ['green', '#176b50', 'Vert'],
                      ['blue', '#2f5f9e', 'Bleu'],
                      ['burgundy', '#8c3f55', 'Bordeaux'],
                      ['slate', '#4f5966', 'Gris ardoise'],
                    ] as const).map(([value, color, label]) => (
                      <button
                        type="button"
                        key={value}
                        className={`palette-choice ${accent === value ? 'chosen' : ''}`}
                        onClick={() => setAccent(value)}
                        aria-label={`Choisir la couleur ${label}`}
                        title={label}
                      >
                        <span style={{ backgroundColor: color }} />
                        {accent === value && <span className="palette-check">✓</span>}
                        <small>{label}</small>
                      </button>
                    ))}
                  </div>
                  <p className="appearance-note">Vos préférences sont enregistrées automatiquement dans ce navigateur.</p>
                </section>

                <section id="settings-notifications" className="panel settings-preferences">
                  <div className="panel-title">
                    <Activity size={21} />
                    <div>
                      <h2>Notifications & Sons</h2>
                      <p>Recevez un signal lors des opérations réussies.</p>
                    </div>
                  </div>
                  <label className="settings-toggle-row">
                    <span><strong>Effets sonores</strong><small>Jouer un son discret après une opération réussie.</small></span>
                    <input type="checkbox" checked={soundEnabled} onChange={event => setSoundEnabled(event.target.checked)} />
                  </label>
                  <label className="settings-toggle-row">
                    <span><strong>Notifications système</strong><small>Afficher une notification lorsque l'application est en arrière-plan.</small></span>
                    <input type="checkbox" checked={notificationsEnabled} onChange={event => setNotificationsEnabled(event.target.checked)} />
                  </label>
                  {notificationsEnabled && typeof Notification !== 'undefined' && Notification.permission !== 'granted' && (
                    <button type="button" className="secondary-button" onClick={() => void Notification.requestPermission()}>
                      Autoriser les notifications
                    </button>
                  )}
                </section>

                <section id="settings-language" className="panel settings-preferences">
                  <div className="panel-title">
                    <Globe2 size={21} />
                    <div>
                      <h2>Langue</h2>
                      <p>Choisissez la langue de l'interface.</p>
                    </div>
                  </div>
                  <label className="field appearance-field">
                    Langue de l'application
                    <select value={language} onChange={event => setLanguage(event.target.value as AppLanguage)}>
                      <option value="fr">Français</option>
                      <option value="ar">العربية</option>
                    </select>
                  </label>
                  <p className="appearance-note">Le sens de lecture RTL est activé automatiquement pour l'arabe.</p>
                </section>

                {hasModuleView('users') && <div id="settings-users" className="settings-users-section"><div className="settings-section-heading"><span className="settings-section-number">05</span><div><h2>Gestion des accès</h2><p>Comptes, rôles et autorisations des utilisateurs.</p></div></div><UserManagement key={storeId} user={user} storeId={storeId} storeName={stores.find(store => store.id === storeId)?.name || ''} stores={stores} /></div>}

                <section id="settings-account" className="panel settings-account">
                  <div className="panel-title">
                    <ShieldCheck size={21} />
                    <div>
                      <h2>Compte & Boutique</h2>
                      <p>Informations de la session actuelle.</p>
                    </div>
                  </div>
                  <div className="settings-account-grid">
                    <div><small>Compte connecté</small><strong>{currentRole === 'manager' ? 'Compte Manager' : (user.email || '—')}</strong></div>
                    <div><small>Boutique sélectionnée</small><strong>{stores.find(store => store.id === storeId)?.name || 'Aucune boutique'}</strong></div>
                    <div><small>Devise</small><strong>{stores.find(store => store.id === storeId)?.currency || 'DZD'}</strong></div>
                  </div>
                </section>
              </div>
            ) : currentView === 'dashboard' ? (
              <>
              <div className="welcome">

              <div>
                <p className="eyebrow">VOTRE ESPACE DE TRAVAIL</p>
                <h1>Tableau de bord</h1>
                <p className="muted">Gérez votre boutique depuis un seul endroit.</p>
              </div>
              <div className="secure-label"><ShieldCheck size={17} /> Session authentifiée</div>
            </div>

            <section className="dashboard-analytics-extra panel">
              <div className="panel-title">
                <TrendingUp size={20} />
                <div><h2>Performance commerciale</h2><p>Indicateurs de la boutique sélectionnée.</p></div>
                <button type="button" className="secondary-button"
                  disabled={analyticsLoading || !storeId}
                  onClick={() => void loadAnalytics()}>
                  <RefreshCw size={16} /> Actualiser
                </button>
              </div>
              {(() => {
                const now = new Date()
                const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
                const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
                const completedAt = (sale: AnalyticsData['sales'][number]) =>
                  new Date(sale.completed_at || sale.created_at)
                const today = analytics.sales.filter(sale => completedAt(sale) >= dayStart)
                const month = analytics.sales.filter(sale => completedAt(sale) >= monthStart)
                const todayIds = new Set(today.map(sale => sale.id))
                const monthIds = new Set(month.map(sale => sale.id))
                const todayReturns = analytics.returns
                  .filter(r => new Date(r.created_at) >= dayStart && todayIds.has(r.sale_id))
                  .reduce((sum, r) => sum + Number(r.total || 0), 0)
                const monthReturns = analytics.returns
                  .filter(r => new Date(r.created_at) >= monthStart && monthIds.has(r.sale_id))
                  .reduce((sum, r) => sum + Number(r.total || 0), 0)
                const todayTotal = today.reduce((sum, sale) => sum + Number(sale.total || 0), 0) - todayReturns
                const monthTotal = month.reduce((sum, sale) => sum + Number(sale.total || 0), 0) - monthReturns
                const currency = stores.find(store => store.id === storeId)?.currency || 'DZD'
                const money = (amount: number) =>
                  `${amount.toLocaleString('fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
                return <div className="dashboard-analytics-grid">
                  <div className="dashboard-mini-stat">
                    <span>Ventes nettes aujourd'hui</span>
                    <strong>{analyticsLoading ? '…' : money(todayTotal)}</strong>
                    <small>{today.length} vente(s) complétée(s)</small>
                  </div>
                  <div className="dashboard-mini-stat">
                    <span>Ventes nettes du mois</span>
                    <strong>{analyticsLoading ? '…' : money(monthTotal)}</strong>
                    <small>{month.length} vente(s) complétée(s)</small>
                  </div>
                  <div className="dashboard-mini-stat">
                    <span>Panier moyen du mois</span>
                    <strong>{analyticsLoading ? '…' : money(month.length ? month.reduce((sum, sale) => sum + Number(sale.total || 0), 0) / month.length : 0)}</strong>
                    <small>Avant déduction des retours</small>
                  </div>
                  <div className="dashboard-mini-stat">
                    <span>Alertes stock faible</span>
                    <strong>{analyticsLoading ? '…' : analytics.lowStock.length}</strong>
                    <small>Variantes au seuil minimum ou en dessous</small>
                  </div>
                </div>
              })()}

              <div className="dashboard-insights-grid">
                <section className="panel dashboard-chart-panel">
                  <div className="panel-title">
                    <TrendingUp size={20} />
                    <div>
                      <h2>Évolution des ventes</h2>
                      <p>Chiffre d'affaires des 7 derniers jours.</p>
                    </div>
                  </div>
                  {(() => {
                    const now = new Date()
                    const days = Array.from({ length: 7 }, (_, index) => {
                      const date = new Date(now)
                      date.setHours(0, 0, 0, 0)
                      date.setDate(date.getDate() - (6 - index))
                      const next = new Date(date)
                      next.setDate(next.getDate() + 1)
                      const total = analytics.sales
                        .filter(sale => {
                          const d = new Date(sale.completed_at || sale.created_at)
                          return d >= date && d < next
                        })
                        .reduce((sum, sale) => sum + Number(sale.total || 0), 0)
                      return { date, total }
                    })
                    const max = Math.max(...days.map(day => day.total), 1)
                    const currency = stores.find(store => store.id === storeId)?.currency || 'DZD'
                    return (
                      <div className="dashboard-sales-chart" role="img"
                        aria-label="Graphique des ventes des sept derniers jours">
                        {days.map(day => (
                          <div className="dashboard-chart-column"
                            key={day.date.toISOString()}>
                            <strong title={`${day.total.toLocaleString('fr-DZ')} ${currency}`}>
                              {day.total > 0
                                ? day.total.toLocaleString('fr-DZ', {
                                    notation: 'compact',
                                    maximumFractionDigits: 1
                                  })
                                : '—'}
                            </strong>
                            <div className="dashboard-chart-track">
                              <div className="dashboard-chart-bar"
                                style={{ height: `${day.total > 0 ? Math.max(8, day.total / max * 100) : 2}%` }} />
                            </div>
                            <span>{day.date.toLocaleDateString('fr-DZ', { weekday: 'short' })}</span>
                            <small>{day.date.toLocaleDateString('fr-DZ', { day: '2-digit', month: '2-digit' })}</small>
                          </div>
                        ))}
                      </div>
                    )
                  })()}
                  {analyticsLoading && <p className="muted">Actualisation des données…</p>}
                  {!analyticsLoading && analytics.sales.length === 0 && (
                    <p className="muted">Les ventes apparaîtront ici après les premières factures complétées.</p>
                  )}
                </section>

                <section className="panel dashboard-chart-panel dashboard-expense-chart">
                  <div className="panel-title"><Activity size={20} /><div><h2>Suivi des dépenses</h2><p>Dépenses enregistrées sur les 7 derniers jours.</p></div></div>
                  {(() => {
                    const now = new Date()
                    const days = Array.from({ length: 7 }, (_, index) => {
                      const date = new Date(now)
                      date.setHours(0, 0, 0, 0)
                      date.setDate(date.getDate() - (6 - index))
                      const next = new Date(date)
                      next.setDate(next.getDate() + 1)
                      const total = analytics.expenses.filter(expense => {
                        const d = new Date(`${expense.expense_date}T00:00:00`)
                        return d >= date && d < next
                      }).reduce((sum, expense) => sum + Number(expense.amount || 0), 0)
                      return { date, total }
                    })
                    const max = Math.max(...days.map(day => day.total), 1)
                    const currency = stores.find(store => store.id === storeId)?.currency || 'DZD'
                    return <div className="dashboard-sales-chart" role="img" aria-label="Dépenses des sept derniers jours">
                      {days.map(day => <div className="dashboard-chart-column" key={day.date.toISOString()}>
                        <strong title={`${day.total.toLocaleString('fr-DZ')} ${currency}`}>{day.total > 0 ? day.total.toLocaleString('fr-DZ', { notation: 'compact', maximumFractionDigits: 1 }) : '—'}</strong>
                        <div className="dashboard-chart-track"><div className="dashboard-expense-bar" style={{ height: `${day.total > 0 ? Math.max(8, day.total / max * 100) : 2}%` }} /></div>
                        <span>{day.date.toLocaleDateString('fr-DZ', { weekday: 'short' })}</span>
                        <small>{day.date.toLocaleDateString('fr-DZ', { day: '2-digit', month: '2-digit' })}</small>
                      </div>)}
                    </div>
                  })()}
                  {!analyticsLoading && analytics.expenses.length === 0 && <p className="muted">Aucune dépense enregistrée sur la période chargée.</p>}
                </section>

                <section className="panel dashboard-recent-sales">
                  <div className="panel-title">
                    <ShoppingBag size={20} />
                    <div>
                      <h2>Dernières ventes</h2>
                      <p>Factures récemment enregistrées.</p>
                    </div>
                  </div>
                  {!analytics.sales.length ? (
                    <div className="empty-state">
                      <ShoppingBag size={25} />
                      <p>Aucune vente complétée pour le moment.</p>
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr><th>Facture</th><th>Date</th><th>Montant</th></tr>
                        </thead>
                        <tbody>
                          {[...analytics.sales]
                            .sort((a, b) =>
                              new Date(b.completed_at || b.created_at).getTime() -
                              new Date(a.completed_at || a.created_at).getTime()
                            )
                            .slice(0, 5)
                            .map(sale => (
                              <tr key={sale.id}>
                                <td>#{sale.sale_number}</td>
                                <td>{new Date(sale.completed_at || sale.created_at)
                                  .toLocaleDateString('fr-DZ')}</td>
                                <td>{Number(sale.total || 0).toLocaleString('fr-DZ', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2
                                })} {stores.find(store => store.id === storeId)?.currency || 'DZD'}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>


              <section className="panel dashboard-stock-alerts">
                <div className="panel-title">
                  <AlertCircle size={20} />
                  <div>
                    <h2>Alertes de stock</h2>
                    <p>Articles dont le stock atteint le seuil minimum configuré.</p>
                  </div>
                  <button
                    type="button"
                    className="secondary-button dashboard-stock-link"
                    onClick={() => setCurrentView('stock')}
                  >
                    <Package size={16} /> Gestion du stock
                  </button>
                </div>

                {analyticsLoading ? (
                  <p className="muted">Vérification du stock…</p>
                ) : analytics.lowStock.length === 0 ? (
                  <div className="stock-alert-empty">
                    <ShieldCheck size={25} />
                    <div>
                      <strong>Aucune alerte de stock</strong>
                      <p>Les données chargées ne signalent aucune variante sous son seuil minimum.</p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="stock-alert-summary">
                      <AlertCircle size={17} />
                      <span>
                        <strong>{analytics.lowStock.length}</strong>
                        {' '}variante(s) nécessitent une vérification.
                      </span>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Référence</th>
                            <th>Stock actuel</th>
                            <th>Stock minimum</th>
                            <th>État</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.lowStock.slice(0, 8).map(item => {
                            const current = Number(item.current || 0)
                            const minimum = Number(item.minimum || 0)
                            const outOfStock = current <= 0
                            return (
                              <tr key={item.id}>
                                <td><strong>{item.sku}</strong></td>
                                <td>{current}</td>
                                <td>{minimum}</td>
                                <td>
                                  <span className={`stock-alert-badge ${outOfStock ? 'out' : 'low'}`}>
                                    {outOfStock ? 'Rupture' : 'Stock faible'}
                                  </span>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    {analytics.lowStock.length > 8 && (
                      <p className="muted stock-alert-footnote">
                        Affichage de 8 variantes sur {analytics.lowStock.length}. Ouvrez Gestion du stock pour continuer.
                      </p>
                    )}
                  </>
                )}
              </section>

              <p className="muted dashboard-analytics-note">
                Les ventes sont basées sur les factures complétées. Les montants dépendent des données accessibles à votre compte.
              </p>
              {error.startsWith('Statistiques :') && <p className="error-text">{error}</p>}
            </section>

            <div className="stats-grid">
              <div className="stat-card"><div className="stat-icon blue"><Store /></div><span>Boutiques</span><strong>{stores.length}</strong><small>Accessible(s) par votre compte</small></div>
              <div className="stat-card"><div className="stat-icon violet"><Package /></div><span>Articles au catalogue</span><strong>{products.length}</strong><small>Dans la boutique sélectionnée</small></div>
              <div className="stat-card"><div className="stat-icon green"><TrendingUp /></div><span>Articles actifs</span><strong>{products.filter(item => item.active).length}</strong><small>Produits disponibles au catalogue</small></div>
            </div>

            <OperationsReports
              storeId={storeId}
              sales={analytics.sales}
              expenses={analytics.expenses}
              returns={analytics.returns}
              lowStock={analytics.lowStock}
              currency={stores.find(store => store.id === storeId)?.currency || 'DZD'}
              storeName={stores.find(store => store.id === storeId)?.name || 'StylePro Manager'}
            />

            <section className="panel">
              <div className="panel-heading">
                <div className="panel-title"><Store size={20} /><div><h2>Mes boutiques</h2><p>Choisissez une boutique ou créez-en une nouvelle.</p></div></div>
              </div>

              {stores.length > 0 && (
                <>
                  <label className="field">
                    Boutique active
                    <select value={storeId} onChange={event => setStoreId(event.target.value)}>
                      {stores.map(store => (
                        <option key={store.id} value={store.id}>{store.name} — {store.currency}</option>
                      ))}
                    </select>
                  </label>
                  <div className="store-landing-list">
                    {stores.map(store => (
                      <div className="store-landing-item" key={store.id}>
                        <div className="store-landing-info">
                          <strong>{store.name}</strong>
                          <span>{store.currency} · Landing page publique</span>
                        </div>
                        <a
                          className="secondary-button store-landing-button"
                          href={`https://stylepro-manager.vercel.app/shop/${encodeURIComponent(store.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={event => {
                            const invoke = (window as Window & {
                              __TAURI_INTERNALS__?: {
                                invoke?: (command: string, args?: Record<string, string>) => Promise<unknown>
                              }
                            }).__TAURI_INTERNALS__?.invoke
                            if (invoke) {
                              event.preventDefault()
                              const url = `https://stylepro-manager.vercel.app/shop/${encodeURIComponent(store.id)}`
                              void invoke('open_external_url', { url }).catch(error => {
                                console.error('Impossible d’ouvrir la landing page dans le navigateur.', error)
                              })
                            }
                          }}
                        >
                          <Globe2 size={16} /> Ouvrir dans Chrome
                        </a>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {isGlobalAdmin && <form onSubmit={createStore} className="inline-form">
                <input
                  aria-label="Nom de la boutique"
                  placeholder="Ex. Boutique Élégance"
                  value={storeName}
                  onChange={event => setStoreName(event.target.value)}
                  required
                  maxLength={150}
                />
                <button className="primary-button" disabled={loading}>
                  <Plus size={17} /> Créer une boutique
                </button>
              </form>}
            </section>

              </>
            ) : currentView === 'catalogue' ? (
              <>
            <section className="panel catalogue-panel">
              <div className="catalogue-header">
                
                <div className="panel-title"><Package size={20} /><div><h2>Catalogue des articles</h2><p>Articles enregistrés dans Supabase.</p></div></div>
                <button className="secondary-button" onClick={() => void loadProducts()} disabled={loading || !storeId}>
                  <RefreshCw size={16} /> Actualiser
                </button>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    setError('')
                    setMessage('')
                    setShowProductForm(value => !value)
                  }}
                  disabled={!storeId || savingProduct}
                >
                  <Plus size={16} /> Nouveau produit
                </button>
              </div>

<div className="catalogue-scan-search">
  <label className="field">
    Recherche par code-barres / QR / SKU
    <input
      value={catalogueScanCode}
      onChange={event => setCatalogueScanCode(event.target.value)}
      placeholder="Scannez ou saisissez le code"
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault()
          void findProductByScannedCode(catalogueScanCode)
        }
      }}
    />
  </label>

  <button
    type="button"
    className="primary-button"
    onClick={() => void findProductByScannedCode(catalogueScanCode)}
    disabled={!catalogueScanCode.trim()}
  >
    <Package size={16} />
    Ouvrir la fiche
  </button>
</div>

              {showProductForm && (
                <form className="product-create-form" onSubmit={saveProduct}>
                  <div className="panel-title">
                    <Plus size={20} />
                    <div>
                      <h2>{editingProductId ? 'Modifier le produit' : 'Nouveau produit'}</h2>
                      <p>Informations de l’article et déclinaisons par taille ou couleur.</p>
                    </div>
                  </div>

                  <div className="product-form-grid">
                    <label>
                      Nom du produit *
                      <input
                        value={productName}
                        onChange={e => setProductName(e.target.value)}
                        placeholder="Ex. T-shirt classique"
                        maxLength={150}
                        required
                      />
                    </label>

                    <label>
                      Public cible *
                      <select
                        value={targetAudience}
                        onChange={e => setTargetAudience(e.target.value)}
                        required
                      >
                        <option value="women">Femme</option>
                        <option value="men">Homme</option>
                        <option value="unisex">Mixte</option>
                        <option value="children">Enfant</option>
                      </select>
                    </label>

                    <label>
                      Catégorie
                      <select value={categoryId} onChange={e => setCategoryId(e.target.value)}>
                        <option value="">Sans catégorie</option>
                        {categories.map(category => (
                          <option key={category.id} value={category.id}>{category.name}</option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Marque
                      <select value={brandId} onChange={e => setBrandId(e.target.value)}>
                        <option value="">Sans marque</option>
                        {brands.map(brand => (
                          <option key={brand.id} value={brand.id}>{brand.name}</option>
                        ))}
                      </select>
                    </label>

                    <label className="product-form-full">
                      Description
                      <textarea
                        value={productDescription}
                        onChange={e => setProductDescription(e.target.value)}
                        placeholder="Description du produit"
                        rows={3}
                      />
                    </label>

                    <div className="product-form-full product-image-editor product-gallery-editor">
                      <div className="product-gallery-editor-heading"><strong>Galerie photos de l’article</strong><span>Ajoutez plusieurs vues : face, dos, détails, couleurs…</span></div>
                      <div className="product-gallery-import-actions">
                        <label className="product-gallery-import-button">
                          <span>＋ Choisir des photos</span>
                          <input type="file" accept="image/*" multiple onChange={event => {
                            const files = Array.from(event.target.files ?? []).filter(file => file.type.startsWith('image/') && file.size <= 5 * 1024 * 1024)
                            if (files.length) {
                              setProductImageFiles(current => [...current, ...files])
                              setProductImageRemove(false)
                            }
                            event.currentTarget.value = ''
                          }} />
                        </label>
                      </div>
                      <small>Sélectionnez une ou plusieurs photos en une seule fois. Vous pouvez rouvrir ce bouton pour en ajouter d’autres. JPG, PNG ou WebP · 5 Mo maximum par photo.</small>
                      {(productGalleryUrls.length > 0 || productImageFiles.length > 0) && <div className="product-gallery-preview">
                        {productGalleryUrls.map((url, index) => <div className="product-gallery-thumb" key={url}><img src={url} alt={`Photo ${index + 1} de l’article`}/><span>Enregistrée</span></div>)}
                        {productImageFiles.map((file, index) => <div className="product-gallery-thumb is-new" key={`${file.name}-${index}`}><img src={URL.createObjectURL(file)} alt={file.name}/><button type="button" onClick={() => setProductImageFiles(current => current.filter((_, i) => i !== index))}>Retirer</button></div>)}
                      </div>}
                    </div>
                  </div>

                  <div className="product-variants-heading">
                    <div>
                      <h3>Tailles, couleurs et prix</h3>
                      <p>Ajoutez une ligne par déclinaison avec un SKU unique.</p>
                    </div>
                    <div className="product-variant-actions">
                      <button type="button" className="secondary-button" onClick={addVariantDraft}>
                        <Plus size={16} /> Déclinaison vierge
                      </button>
                      <button type="button" className="secondary-button" onClick={() => duplicateVariantDraft(0)} disabled={variantDrafts.length === 0}>
                        Dupliquer la première
                      </button>
                    </div>
                  </div>

                  {variantDrafts.map((variant, index) => (
                    <div className="product-variant-row" key={index}>
                      <label>
                        SKU *
                        <input
                          value={variant.sku}
                          onChange={e => {
                            const nextSku = e.target.value
                            setVariantDrafts(current => current.map((item, i) => {
                              if (i !== index) return item
                              const previousGenerated = makeInternalBarcode(item.sku)
                              return { ...item, sku: nextSku, barcode: !item.barcode || item.barcode === previousGenerated ? (nextSku.trim() ? makeInternalBarcode(nextSku) : '') : item.barcode }
                            }))
                          }}
                          placeholder="TSH-BLK-M"
                          required
                        />
                      </label>

                      <label>
                        Code-barres (généré automatiquement si vide)
                        <input
                          value={variant.barcode}
                          onChange={e => updateVariantDraft(index, 'barcode', e.target.value)}
                          placeholder="EAN / code-barres"
                        />
                      </label>

                      <label>
                        Taille
                        <input
                          value={variant.size}
                          onChange={e => updateVariantDraft(index, 'size', e.target.value)}
                          placeholder="S, M, L, 38..."
                        />
                      </label>

                      <label>
                        Couleur
                        <input
                          value={variant.color}
                          onChange={e => updateVariantDraft(index, 'color', e.target.value)}
                          placeholder="Noir, blanc..."
                        />
                      </label>

                      <label>
                        Prix d’achat *
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={variant.purchase_cost}
                          onChange={e => updateVariantDraft(index, 'purchase_cost', e.target.value)}
                          required
                        />
                      </label>

                      <label>
                        Prix de vente *
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={variant.sale_price}
                          onChange={e => updateVariantDraft(index, 'sale_price', e.target.value)}
                          required
                        />
                      </label>
                      <div className="variant-margin">
                        <span>Marge brute estimée</span>
                        <strong>
                          {(Number(variant.sale_price || 0) - Number(variant.purchase_cost || 0)).toFixed(2)}
                        </strong>
                        <small>
                          {Number(variant.sale_price) > 0
                            ? `Taux : ${((Number(variant.sale_price) - Number(variant.purchase_cost)) / Number(variant.sale_price) * 100).toFixed(1)} %`
                            : 'Saisissez un prix de vente'}
                        </small>
                      </div>

                      <label>
                        Stock minimum
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={variant.min_stock}
                          onChange={e => updateVariantDraft(index, 'min_stock', e.target.value)}
                          required
                        />
                      </label>
                    </div>
                  ))}

                  <div className="product-form-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={resetProductForm}
                      disabled={savingProduct}
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      className="primary-button"
                      disabled={savingProduct || !storeId}
                    >
                      {savingProduct ? 'Enregistrement…' : 'Enregistrer le produit'}
                    </button>
                  </div>
                </form>
              )}

              <div className="catalogue-tools catalogue-tools-enhanced">
                <div className="search-box">
                  <Search size={17} />
                  <input
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    placeholder="Rechercher par article, marque ou catégorie…"
                    aria-label="Rechercher un article"
                  />
                  {search.trim() && (
                    <button type="button" className="catalogue-clear-search" onClick={() => setSearch('')} aria-label="Effacer la recherche">
                      Effacer
                    </button>
                  )}
                </div>
                <span className="catalogue-result-count">
                  {filteredProducts.length} article{filteredProducts.length !== 1 ? 's' : ''}
                  {search.trim() ? ' trouvé(s)' : ' au catalogue'}
                </span>
                <div className="catalogue-view-switch" role="group" aria-label="Affichage du catalogue">
                  <button type="button" className={catalogueLayout === 'grid' ? 'view-switch-button selected' : 'view-switch-button'} onClick={() => setCatalogueLayout('grid')} aria-pressed={catalogueLayout === 'grid'}>Cartes</button>
                  <button type="button" className={catalogueLayout === 'table' ? 'view-switch-button selected' : 'view-switch-button'} onClick={() => setCatalogueLayout('table')} aria-pressed={catalogueLayout === 'table'}>Tableau</button>
                </div>
              </div>

              {!storeId ? (
                <div className="empty-state"><Store size={34} /><strong>Aucune boutique sélectionnée</strong><p>Créez une boutique ou vérifiez vos accès.</p></div>
              ) : loading ? (
                <div className="empty-state"><RefreshCw size={25} className="spin" /><p>Chargement des données…</p></div>
              ) : filteredProducts.length === 0 ? (
                <div className="empty-state"><Package size={34} /><strong>Aucun article trouvé</strong><p>Le catalogue est vide ou aucun résultat ne correspond à votre recherche.</p></div>
              ) : (
                catalogueLayout === 'table' ? (
                  <div className="table-wrap"><table>
                    <thead><tr><th>Article</th><th>Public</th><th>Statut</th><th>Boutique en ligne</th><th>Actions</th></tr></thead>
                    <tbody>{filteredProducts.map(product => (
                      <tr key={product.id}>
                        <td><div className="product-name"><div className="product-mini-icon"><Shirt size={17} /></div><strong>{product.name}</strong></div></td>
                        <td>{AUDIENCE_LABELS[product.target_audience] || product.target_audience || 'Non défini'}</td>
                        <td><span className={product.active ? 'status-pill active-pill' : 'status-pill inactive-pill'}>{product.active ? 'Actif' : 'Archivé'}</span></td>
                        <td><button type="button" className={product.online_visible ? 'secondary-button online-visible-button' : 'secondary-button'} onClick={() => void toggleOnlineVisibility(product)} disabled={!product.active || loading || savingProduct}>{product.online_visible ? 'Retirer' : 'Publier'}</button></td>
                        <td>
                          <div className="product-variant-actions">
                            <button type="button" className="secondary-button" onClick={() => void openProductEditor(product.id)} disabled={loading || savingProduct}><Pencil size={15} /> Modifier</button>
                            <button type="button" className="secondary-button" onClick={() => void openProductEditor(product.id, true)} disabled={loading || savingProduct}><Copy size={15} /> Dupliquer</button>
                            {product.active && <button type="button" className="secondary-button" onClick={() => void archiveProduct(product)} disabled={loading || savingProduct}><Package size={15} /> Archiver</button>}
                            {!product.active && <button type="button" className="secondary-button" onClick={() => void restoreProduct(product)} disabled={loading || savingProduct}><RotateCcw size={15} /> Restaurer</button>}
                          </div>
                        </td>
                      </tr>
                    ))}</tbody>
                  </table></div>
                ) : (
                  <div className="catalogue-product-grid">
                    {filteredProducts.map(product => {
                      const variants = posVariants.filter(v => v.product_id === product.id)
                      const prices = variants.map(v => Number(v.sale_price)).filter(price => Number.isFinite(price) && price >= 0)
                      const sizes = [...new Set(variants.map(v => v.size).filter((v): v is string => Boolean(v?.trim())))]
                      const colors = [...new Set(variants.map(v => v.color).filter((v): v is string => Boolean(v?.trim())))]
                      const stock = variants.reduce((sum, v) => sum + (posStocks[v.id] ?? 0), 0)
                      const minimum = variants.reduce((sum, v) => sum + Number(v.min_stock ?? 0), 0)
                      const currency = stores.find(store => store.id === storeId)?.currency || 'DZD'
                      const formatPrice = (value: number) => `${value.toLocaleString('fr-DZ', { maximumFractionDigits: 2 })} ${currency}`
                      const low = variants.length > 0 && stock <= minimum
                      return (
                        <article className="catalogue-product-card" key={product.id}>
                          <div className="catalogue-card-visual catalogue-card-visual-icon-only">
                            <div className="catalogue-card-icon"><Shirt size={34} /></div>
                            <span className={product.active ? 'status-pill active-pill' : 'status-pill inactive-pill'}>{product.active ? 'Actif' : 'Archivé'}</span>
                          </div>
                          <div className="catalogue-card-content">
                            <h3>{product.name}</h3>
                            <p className="catalogue-card-audience">{AUDIENCE_LABELS[product.target_audience] || product.target_audience || 'Public non défini'}</p>
                            <div className="catalogue-card-price">
                              {prices.length === 0 ? 'Prix non défini' : prices.length === 1 ? formatPrice(prices[0]) : `${formatPrice(Math.min(...prices))} – ${formatPrice(Math.max(...prices))}`}
                            </div>
                            <div className="catalogue-card-detail"><strong>Tailles</strong><span>{sizes.length ? sizes.join(', ') : 'Non définies'}</span></div>
                            <div className="catalogue-card-detail"><strong>Couleurs</strong><span>{colors.length ? colors.join(', ') : 'Non définies'}</span></div>
                            <div className="catalogue-card-stock">
                              <span>Stock total</span><strong>{variants.length ? stock : '—'}</strong>
                              {variants.length > 0 && <span className={stock <= 0 ? 'catalogue-stock-badge out' : low ? 'catalogue-stock-badge low' : 'catalogue-stock-badge ok'}>{stock <= 0 ? 'Rupture' : low ? 'Stock faible' : 'Disponible'}</span>}
                            </div>
                            {variants.length === 0 && <p className="catalogue-no-variant">Aucune variante active</p>}
                          </div>
                          <div className="catalogue-card-actions">
                            <button type="button" className={product.online_visible ? 'secondary-button online-visible-button' : 'secondary-button'} onClick={() => void toggleOnlineVisibility(product)} disabled={!product.active || loading || savingProduct}>{product.online_visible ? 'Retirer de la boutique' : 'Publier sur la boutique'}</button>
                            <button type="button" className="secondary-button" onClick={() => void openProductEditor(product.id)} disabled={loading || savingProduct}><Pencil size={15} /> Modifier</button>
                            <button type="button" className="secondary-button" onClick={() => void openProductEditor(product.id, true)} disabled={loading || savingProduct}><Copy size={15} /> Dupliquer</button>
                            {product.active ? (
                              <button type="button" className="secondary-button" onClick={() => void archiveProduct(product)} disabled={loading || savingProduct}><Package size={15} /> Archiver</button>
                            ) : (
                              <button type="button" className="secondary-button" onClick={() => void restoreProduct(product)} disabled={loading || savingProduct}><RotateCcw size={15} /> Restaurer</button>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </div>


                               )
              )}

              {scannedProductId && (() => {
                const product = products.find(p => p.id === scannedProductId)
                const variant = posVariants.find(v => v.id === scannedVariantId)

                if (!product) return null

                const currency = stores.find(s => s.id === storeId)?.currency || 'DZD'
                const stock = variant ? (posStocks[variant.id] ?? 0) : 0

                return (
                  <div className="scan-product-detail">
                    <div className="scan-product-detail-header">
                      <h3>Fiche produit</h3>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          setScannedProductId(null)
                          setScannedVariantId(null)
                        }}
                      >
                        Fermer
                      </button>
                    </div>

                    <div className="scan-product-detail-body">
                      <div className="scan-product-information">
                        <h2>{product.name}</h2>
                        <p>{product.description || 'Aucune description disponible.'}</p>
                        <p><strong>Public :</strong> {product.target_audience || 'Non défini'}</p>

                        {variant && (
                          <>
                            <p><strong>SKU :</strong> {variant.sku}</p>
                            <p><strong>Code-barres :</strong> {variant.barcode || 'Non défini'}</p>
                            <p><strong>QR :</strong> {variant.qr_token || 'Non défini'}</p>
                            <p><strong>Taille :</strong> {variant.size || 'Non définie'}</p>
                            <p><strong>Couleur :</strong> {variant.color || 'Non définie'}</p>
                            <p>
                              <strong>Prix :</strong>{' '}
                              {Number(variant.sale_price).toLocaleString('fr-DZ')} {currency}
                            </p>
                            <p><strong>Stock :</strong> {stock}</p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })()}
            </section>
              </>
            ) : null}
          </section>
        </div>
      )}

      <footer className="footer">
        <span>© {new Date().getFullYear()} StylePro Manager</span>
        <span>Gestion commerciale <i>•</i> Sécurisée par Supabase</span>
      </footer>
    </main>
  )
}
