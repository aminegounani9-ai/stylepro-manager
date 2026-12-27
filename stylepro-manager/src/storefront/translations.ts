import type { ShopLanguage } from './themes'

// French is the key. ShopText only accepts these keys, so a text without its
// Arabic translation does not compile.
const AR = {
  // Navigation
  'Articles': 'المنتجات', 'Livraison': 'التوصيل', 'Contact': 'اتصل بنا', 'Accueil': 'الرئيسية', 'Rechercher': 'بحث',
  'Favoris': 'المفضلة', 'Favori': 'المفضلة', 'Panier': 'السلة', 'Fermer': 'إغلاق', 'Menu de la boutique': 'قائمة المتجر',
  // Hero
  'Voir les articles': 'شاهد المنتجات', 'Écrire sur WhatsApp': 'راسلنا على واتساب', 'Mettre en pause': 'إيقاف مؤقت', 'Reprendre le défilement': 'استئناف العرض',
  'Commande sans créer de compte': 'اطلب دون إنشاء حساب', 'Confirmation par la boutique': 'تأكيد من المتجر', 'Livraison organisée par la boutique': 'توصيل ينظمه المتجر',
  // Catalogue
  'Nos articles': 'منتجاتنا', 'Vos favoris': 'مفضلتكم', 'Nom, marque ou couleur': 'الاسم أو العلامة أو اللون', 'Rechercher un article': 'ابحث عن منتج', 'Effacer': 'مسح',
  'Tout': 'الكل', 'Trier': 'ترتيب', 'Nouveautés': 'الأحدث', 'Prix croissant': 'السعر: من الأقل', 'Prix décroissant': 'السعر: من الأعلى',
  'Votre taille': 'مقاسك', 'Toutes': 'الكل', 'La boutique retient votre taille et ne montre que les articles disponibles.': 'يحتفظ المتجر بمقاسك ويعرض المنتجات المتوفرة فقط.',
  'article': 'منتج', 'articles': 'منتجات', 'Aucun article ne correspond à votre recherche.': 'لا توجد منتجات مطابقة لبحثك.', 'Afficher tous les articles': 'عرض كل المنتجات',
  'Touchez le cœur d’un article pour le retrouver ici.': 'اضغط على القلب في أي منتج لتجده هنا.',
  'Aucun article en ligne pour le moment.': 'لا توجد منتجات معروضة حالياً.', 'Vus récemment': 'شوهدت مؤخراً',
  // Product
  'Voir l’article': 'عرض المنتج', 'Rupture de stock': 'نفد من المخزون', 'Indisponible': 'غير متوفر', 'couleurs': 'ألوان', 'dès': 'ابتداءً من',
  'Ajouter': 'أضف', 'Ajouter en': 'أضف مقاس', 'Ajouté': 'تمت الإضافة', 'Choisir': 'اختر', 'Ajouter au panier': 'أضف إلى السلة', 'Ajouté au panier': 'أضيف إلى السلة', 'Voir le panier': 'عرض السلة',
  'Taille': 'المقاس', 'Couleur': 'اللون', 'Standard': 'قياسي', 'Couleur standard': 'لون قياسي',
  'Agrandir la photo': 'تكبير الصورة', 'Réduire la photo': 'تصغير الصورة', 'Photo précédente': 'الصورة السابقة', 'Photo suivante': 'الصورة التالية', 'Photo': 'الصورة',
  'Poser une question': 'اطرح سؤالاً', 'Bonjour, je suis intéressé(e) par cet article :': 'السلام عليكم، يهمني هذا المنتج:', 'Partager': 'مشاركة', 'Lien copié': 'تم نسخ الرابط', 'Dans le même style': 'من نفس الطراز',
  // Story, delivery and steps
  'La boutique au quotidien': 'المتجر في يومياتكم', 'Parcourez la boutique et trouvez vos pièces préférées.': 'تصفحوا المتجر واكتشفوا القطع التي تناسبكم.',
  'La livraison chez vous': 'التوصيل إلى منزلكم', 'Choisissez votre wilaya pour connaître le prix.': 'اختر ولايتك لمعرفة السعر.', 'Prix de la livraison': 'سعر التوصيل',
  'Ce prix sera déjà rempli dans votre commande.': 'سيُملأ هذا السعر تلقائياً في طلبك.', 'Offerte': 'مجاني',
  'Comment commander': 'كيف تطلب', 'Choisissez': 'اختر', 'Sélectionnez vos articles, votre taille et votre couleur.': 'حدد المنتجات والمقاس واللون.',
  'Commandez': 'اطلب', 'Indiquez votre nom, votre téléphone et votre adresse de livraison.': 'أدخل اسمك وهاتفك وعنوان التوصيل.',
  'Recevez': 'استلم', 'La boutique confirme la disponibilité avec vous, puis organise la livraison.': 'يؤكد المتجر التوفر معك ثم ينظم التوصيل.',
  // Footer
  'Tous droits réservés.': 'جميع الحقوق محفوظة.', 'Boutique créée avec StylePro Manager': 'متجر منشأ بواسطة StylePro Manager',
  // Cart and order
  'Votre panier': 'سلتك', 'Votre livraison': 'التوصيل', 'Votre panier est vide.': 'سلتك فارغة.', 'Retirer': 'إزالة', 'Diminuer la quantité': 'إنقاص الكمية', 'Augmenter la quantité': 'زيادة الكمية',
  'Complétez votre tenue': 'أكمل إطلالتك', 'Sous-total': 'المجموع الفرعي', 'Continuer vers la livraison': 'المتابعة إلى التوصيل', 'Retour au panier': 'العودة إلى السلة',
  'Votre nom': 'اسمك', 'Nom et prénom': 'الاسم واللقب', 'Téléphone': 'الهاتف', 'Wilaya de livraison': 'ولاية التوصيل', 'Choisir une wilaya': 'اختر الولاية',
  'Adresse de livraison': 'عنوان التوصيل', 'Commune, rue, numéro': 'البلدية، الشارع، الرقم', 'Retenir mes informations sur cet appareil': 'حفظ معلوماتي على هذا الجهاز',
  'Écrivez votre nom.': 'اكتب اسمك.', 'Écrivez un numéro à 10 chiffres, par exemple 0550 12 34 56.': 'اكتب رقماً من 10 أرقام، مثال: ‎0550 12 34 56.', 'Choisissez votre wilaya.': 'اختر ولايتك.', 'Écrivez votre adresse.': 'اكتب عنوانك.',
  'La livraison en ligne n’est pas encore configurée. Contactez la boutique pour commander.': 'التوصيل عبر الإنترنت غير مهيأ بعد. اتصل بالمتجر للطلب.',
  'Livraison vers': 'التوصيل إلى', 'Total avec livraison': 'الإجمالي مع التوصيل', 'Envoyer ma commande': 'إرسال طلبي', 'Envoi de la commande…': 'جارٍ إرسال الطلب…',
  'Impossible d’envoyer la commande. Vérifiez votre connexion puis réessayez.': 'تعذر إرسال الطلب. تحقق من الاتصال ثم أعد المحاولة.',
  'La boutique confirmera la disponibilité et la livraison avec vous.': 'سيؤكد المتجر معك التوفر والتوصيل.',
  'Commande envoyée': 'تم إرسال الطلب', 'Numéro de commande': 'رقم الطلب', 'Continuer mes achats': 'مواصلة التسوق',
  // Promo codes
  'Code promo': 'رمز التخفيض', 'Appliquer': 'تطبيق', 'Code appliqué': 'تم تطبيق الرمز', 'Réduction': 'التخفيض',
  'Ce code promo n’est pas valable.': 'رمز التخفيض هذا غير صالح.', 'Votre panier est trop petit pour ce code.': 'مبلغ سلتك أقل من الحد المطلوب لهذا الرمز.', 'Impossible de vérifier ce code. Réessayez.': 'تعذر التحقق من الرمز. أعد المحاولة.',
  // States and theme preview
  'Préparation de la boutique…': 'جارٍ تحضير المتجر…', 'Boutique indisponible': 'المتجر غير متاح', 'Réessayer': 'إعادة المحاولة',
  'Lien boutique invalide.': 'رابط المتجر غير صالح.', 'Cette boutique est introuvable ou indisponible.': 'هذا المتجر غير موجود أو غير متاح.', 'Impossible de charger la boutique.': 'تعذر تحميل المتجر.',
  'Aperçu : vos clients ne voient pas ce thème.': 'معاينة: لا يرى زبائنك هذا القالب.', 'Thèmes à essayer': 'قوالب للتجربة',
} as const

export type ShopText = keyof typeof AR
export const translate = (language: ShopLanguage, value: ShopText): string => language === 'ar' ? AR[value] : value
export const isShopText = (value: string): value is ShopText => value in AR

// Words shop owners type most often for colours and categories.
const CATALOGUE_AR: Record<string, string> = {
  noir: 'أسود', blanc: 'أبيض', rouge: 'أحمر', bleu: 'أزرق', 'bleu marine': 'أزرق داكن', 'bleu ciel': 'أزرق سماوي', vert: 'أخضر', kaki: 'كاكي', jaune: 'أصفر', orange: 'برتقالي', rose: 'وردي', violet: 'بنفسجي', mauve: 'موف',
  gris: 'رمادي', beige: 'بيج', marron: 'بني', camel: 'جملي', bordeaux: 'عنابي', 'doré': 'ذهبي', 'argenté': 'فضي', turquoise: 'فيروزي', 'crème': 'كريمي', 'écru': 'عاجي', multicolore: 'متعدد الألوان', saumon: 'سلموني',
  robe: 'فستان', robes: 'فساتين', jupe: 'تنورة', jupes: 'تنانير', pantalon: 'سروال', pantalons: 'سراويل', jean: 'جينز', jeans: 'جينز', chemise: 'قميص', chemises: 'قمصان', chemisier: 'بلوزة', chemisiers: 'بلوزات',
  't-shirt': 'تيشيرت', 't-shirts': 'تيشيرتات', pull: 'كنزة', pulls: 'كنزات', veste: 'سترة', vestes: 'سترات', manteau: 'معطف', manteaux: 'معاطف', ensemble: 'طقم', ensembles: 'أطقم', tenue: 'زي', tenues: 'أزياء',
  abaya: 'عباية', abayas: 'عبايات', hijab: 'حجاب', hijabs: 'حجابات', caftan: 'قفطان', caftans: 'قفاطين', karakou: 'كاراكو', 'survêtement': 'بدلة رياضية', 'survêtements': 'بدلات رياضية', pyjama: 'بيجامة', pyjamas: 'بيجامات', lingerie: 'ملابس داخلية',
  chaussure: 'حذاء', chaussures: 'أحذية', basket: 'حذاء رياضي', baskets: 'أحذية رياضية', sandale: 'صندل', sandales: 'صنادل', sac: 'حقيبة', sacs: 'حقائب', accessoire: 'إكسسوار', accessoires: 'إكسسوارات', bijoux: 'مجوهرات', ceinture: 'حزام', ceintures: 'أحزمة',
  homme: 'رجال', hommes: 'رجال', femme: 'نساء', femmes: 'نساء', enfant: 'أطفال', enfants: 'أطفال', 'bébé': 'رضع', 'bébés': 'رضع', fille: 'بنات', filles: 'بنات', 'garçon': 'أولاد', 'garçons': 'أولاد', unique: 'مقاس واحد', 'taille unique': 'مقاس واحد', standard: 'قياسي',
}
/** Translates common catalogue words; anything else stays as the shop owner wrote it. */
export const translateCatalogue = (language: ShopLanguage, value: string) => language === 'ar' ? (CATALOGUE_AR[value.trim().toLowerCase()] ?? value) : value

const WILAYAS_AR = ['أدرار', 'الشلف', 'الأغواط', 'أم البواقي', 'باتنة', 'بجاية', 'بسكرة', 'بشار', 'البليدة', 'البويرة', 'تمنراست', 'تبسة', 'تلمسان', 'تيارت', 'تيزي وزو', 'الجزائر', 'الجلفة', 'جيجل', 'سطيف', 'سعيدة', 'سكيكدة', 'سيدي بلعباس', 'عنابة', 'قالمة', 'قسنطينة', 'المدية', 'مستغانم', 'المسيلة', 'معسكر', 'ورقلة', 'وهران', 'البيض', 'إليزي', 'برج بوعريريج', 'بومرداس', 'الطارف', 'تندوف', 'تيسمسيلت', 'الوادي', 'خنشلة', 'سوق أهراس', 'تيبازة', 'ميلة', 'عين الدفلى', 'النعامة', 'عين تموشنت', 'غرداية', 'غليزان', 'تيميمون', 'برج باجي مختار', 'أولاد جلال', 'بني عباس', 'عين صالح', 'عين قزام', 'تقرت', 'جانت', 'المغير', 'المنيعة']
export const wilayaName = (language: ShopLanguage, code: string, name: string) => language === 'ar' ? (WILAYAS_AR[Number(code) - 1] ?? name) : name
