/** The nine significant digits of an Algerian number, whatever way it was typed (0550…, +213 550…, 00213550…). */
export const phoneKey = (phone: string | null | undefined) => (phone ?? '').replace(/\D/g, '').slice(-9)

/** WhatsApp link with a ready message. wa.me needs the country code. */
export function whatsappLink(phone: string | null | undefined, message: string) {
  const digits = (phone ?? '').replace(/\D/g, '').replace(/^00/, '')
  if (digits.length < 9) return ''
  const international = digits.startsWith('0') ? `213${digits.slice(1)}` : digits.length === 9 ? `213${digits}` : digits
  return `https://wa.me/${international}?text=${encodeURIComponent(message)}`
}
