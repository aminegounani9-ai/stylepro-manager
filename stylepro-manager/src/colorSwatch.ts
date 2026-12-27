/** Couleurs saisies librement (français, arabe, anglais) → pastille. Clés sans accents, en minuscules. */
const SWATCHES: [string, string[]][] = [
  ['#1c1c1f', ['noir', 'noire', 'black', 'أسود', 'اسود', 'سوداء']],
  ['#ffffff', ['blanc', 'blanche', 'white', 'أبيض', 'ابيض', 'بيضاء']],
  ['#8b8f98', ['gris', 'grise', 'gray', 'grey', 'رمادي']],
  ['#e3d0ad', ['beige', 'بيج']],
  ['#f6eedd', ['ecru', 'creme', 'ivoire', 'كريمي', 'عاجي', 'سكري']],
  ['#c19a6b', ['camel', 'جملي']],
  ['#7a4e2d', ['marron', 'brun', 'brown', 'chocolat', 'بني']],
  ['#1f2f5c', ['marine', 'navy', 'كحلي']],
  ['#2f64c8', ['bleu', 'bleue', 'blue', 'أزرق', 'ازرق', 'زرقاء']],
  ['#7fb8e6', ['ciel', 'سماوي']],
  ['#25a3a3', ['turquoise', 'فيروزي']],
  ['#2f8f57', ['vert', 'verte', 'green', 'أخضر', 'اخضر', 'خضراء']],
  ['#6b7040', ['kaki', 'olive', 'khaki', 'كاكي', 'زيتي']],
  ['#cc2f35', ['rouge', 'red', 'أحمر', 'احمر', 'حمراء']],
  ['#7b1e34', ['bordeaux', 'grenat', 'خمري', 'عنابي']],
  ['#f0a3bb', ['rose', 'pink', 'وردي', 'زهري']],
  ['#7a4bb0', ['violet', 'violette', 'mauve', 'purple', 'بنفسجي', 'موف']],
  ['#ee8130', ['orange', 'برتقالي']],
  ['#f2c62e', ['jaune', 'yellow', 'moutarde', 'أصفر', 'اصفر', 'صفراء']],
  ['#c9a14a', ['dore', 'or', 'gold', 'ذهبي']],
  ['#c3c7ce', ['argent', 'argente', 'silver', 'فضي']],
]
const HEX_BY_NAME = new Map(SWATCHES.flatMap(([hex, names]) => names.map(name => [name, hex] as const)))

/** null quand la couleur n'est pas reconnue : on affiche alors son nom. Le dernier mot connu l'emporte (« bleu marine »). */
export function colorSwatch(name: string): string | null {
  const words = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').split(/[\s/,-]+/)
  return words.reduce<string | null>((found, word) => HEX_BY_NAME.get(word) ?? found, null)
}
