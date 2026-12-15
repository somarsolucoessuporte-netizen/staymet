// Unidades da federação (IBGE) e normalização do campo Property.state (texto livre nos cadastros antigos)
export const UFS = [
  ['AC', 'Acre'], ['AL', 'Alagoas'], ['AP', 'Amapá'], ['AM', 'Amazonas'], ['BA', 'Bahia'], ['CE', 'Ceará'],
  ['DF', 'Distrito Federal'], ['ES', 'Espírito Santo'], ['GO', 'Goiás'], ['MA', 'Maranhão'], ['MT', 'Mato Grosso'],
  ['MS', 'Mato Grosso do Sul'], ['MG', 'Minas Gerais'], ['PA', 'Pará'], ['PB', 'Paraíba'], ['PR', 'Paraná'],
  ['PE', 'Pernambuco'], ['PI', 'Piauí'], ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'],
  ['RS', 'Rio Grande do Sul'], ['RO', 'Rondônia'], ['RR', 'Roraima'], ['SC', 'Santa Catarina'], ['SP', 'São Paulo'],
  ['SE', 'Sergipe'], ['TO', 'Tocantins'],
] as const

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()

/** "CE", "ce", "Ceará", "Ceara" → "CE"; desconhecido → "" */
export function toUF(state: string | null | undefined) {
  if (!state) return ''
  const s = norm(state)
  const found = UFS.find(([uf, nome]) => uf.toLowerCase() === s || norm(nome) === s)
  return found ? found[0] : ''
}

export const isIbgeCode = (v: string | null | undefined) => !!v && /^\d{7}$/.test(v)
