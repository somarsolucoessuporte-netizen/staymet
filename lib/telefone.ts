// Comparação de telefones de hóspedes (Booking.guestContact é texto livre; WhatsApp manda só dígitos com DDI).

/** Dígitos de um contato; ignora e-mail e texto */
export const digitos = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '')

/**
 * Forma canônica para comparar: números do Brasil viram DDD + 8 dígitos finais (o 9º dígito e o 55 saem,
 * porque o WhatsApp às vezes entrega o número sem o 9). Estrangeiros: todos os dígitos.
 */
export function telefoneCanonico(v: string | null | undefined) {
  let d = digitos(v)
  if (d.length < 8) return ''
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2)
  if (d.length === 11 && d[2] === '9') d = d.slice(0, 2) + d.slice(3)
  if (d.length === 10) return `BR${d}`
  return d
}

export const mesmoTelefone = (a: string | null | undefined, b: string | null | undefined) => {
  const x = telefoneCanonico(a)
  return !!x && x === telefoneCanonico(b)
}

/** Link wa.me (Brasil: acrescenta 55 em números de 10/11 dígitos) */
export function waMe(v: string | null | undefined, texto?: string) {
  let d = digitos(v)
  if (d.length === 10 || d.length === 11) d = `55${d}`
  if (d.length < 10) return null
  return `https://wa.me/${d}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`
}
