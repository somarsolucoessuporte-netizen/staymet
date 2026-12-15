// Regras puras de datas especiais (sem banco): Páscoa, feriado prolongado e percentual sugerido por noite.
import { addDays, isoToDate } from '@/lib/agenda'

export const CATEGORIAS = ['FERIADO', 'FERIADO_PROLONGADO', 'REVEILLON_CARNAVAL', 'EVENTO_GRANDE'] as const
export type Categoria = (typeof CATEGORIAS)[number]
export type Percentuais = Record<Categoria, number>

export const PERCENTUAIS_PADRAO: Percentuais = {
  FERIADO: 20,
  FERIADO_PROLONGADO: 35,
  REVEILLON_CARNAVAL: 60,
  EVENTO_GRANDE: 50,
}

export const TIPOS_FERIADO = ['NACIONAL', 'ESTADUAL', 'MUNICIPAL'] as const
export const TIPOS_EVENTO = ['EVENTO_FIXO', 'EVENTO_IA'] as const

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), em ISO yyyy-mm-dd */
export function pascoa(ano: number) {
  const a = ano % 19
  const b = Math.floor(ano / 100)
  const c = ano % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31)
  const dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

export const isWeekend = (iso: string) => {
  const d = isoToDate(iso).getUTCDay()
  return d === 0 || d === 6
}

export type DataEspecialLite = {
  id: string
  data: string // ISO
  nome: string
  tipo: string
  categoria: string
  multiplicadorSugerido: number | null
}

export type NoiteEspecial = {
  noite: string // ISO da noite (data de entrada daquela diária)
  nome: string
  percentual: number
  motivo: Categoria
  prolongado: boolean
  dataEspecialId: string
}

/**
 * Bloco de folga em volta de um feriado: soma fins de semana, outros feriados e uma "emenda"
 * (um único dia útil entre o feriado e o fim de semana, ex.: feriado na terça → segunda vira ponte).
 */
export function blocoDeFolga(feriado: string, folgas: Set<string>) {
  const livre = (d: string) => isWeekend(d) || folgas.has(d)
  let inicio = feriado
  let fim = feriado
  while (livre(addDays(inicio, -1))) inicio = addDays(inicio, -1)
  while (livre(addDays(fim, 1))) fim = addDays(fim, 1)
  // emenda: um dia útil isolado entre o bloco e outro dia livre
  if (!livre(addDays(inicio, -1)) && livre(addDays(inicio, -2))) {
    inicio = addDays(inicio, -2)
    while (livre(addDays(inicio, -1))) inicio = addDays(inicio, -1)
  }
  if (!livre(addDays(fim, 1)) && livre(addDays(fim, 2))) {
    fim = addDays(fim, 2)
    while (livre(addDays(fim, 1))) fim = addDays(fim, 1)
  }
  const dias = Math.round((isoToDate(fim).getTime() - isoToDate(inicio).getTime()) / 86_400_000) + 1
  return { inicio, fim, dias, prolongado: dias >= 3 }
}

function categoriaDe(d: DataEspecialLite): Categoria {
  return (CATEGORIAS as readonly string[]).includes(d.categoria) ? (d.categoria as Categoria) : 'FERIADO'
}

/**
 * Noites com procura maior, com o percentual sugerido. Feriados geram as noites do bloco de folga
 * (da véspera até a última noite antes do retorno); eventos valem na própria data.
 * Quando duas regras caem na mesma noite, vale o maior percentual.
 */
export function noitesEspeciais(datas: DataEspecialLite[], percentuais: Percentuais, de: string, ate: string) {
  const folgas = new Set(datas.filter((d) => (TIPOS_FERIADO as readonly string[]).includes(d.tipo)).map((d) => d.data))
  const out = new Map<string, NoiteEspecial>()
  const put = (n: NoiteEspecial) => {
    if (n.noite < de || n.noite > ate) return
    const atual = out.get(n.noite)
    if (!atual || n.percentual > atual.percentual) out.set(n.noite, n)
  }

  for (const d of datas) {
    const categoria = categoriaDe(d)
    if ((TIPOS_FERIADO as readonly string[]).includes(d.tipo)) {
      const bloco = blocoDeFolga(d.data, folgas)
      const motivo: Categoria =
        categoria !== 'FERIADO' ? categoria : bloco.prolongado ? 'FERIADO_PROLONGADO' : 'FERIADO'
      const base = d.multiplicadorSugerido ?? percentuais[motivo]
      const percentual = bloco.prolongado && motivo === 'FERIADO' ? Math.max(base, percentuais.FERIADO_PROLONGADO) : base
      for (let noite = addDays(bloco.inicio, -1); noite < bloco.fim; noite = addDays(noite, 1)) {
        put({ noite, nome: d.nome, percentual, motivo, prolongado: bloco.prolongado, dataEspecialId: d.id })
      }
    } else {
      const motivo: Categoria = categoria === 'FERIADO' ? 'EVENTO_GRANDE' : categoria
      put({
        noite: d.data,
        nome: d.nome,
        percentual: d.multiplicadorSugerido ?? percentuais[motivo],
        motivo,
        prolongado: false,
        dataEspecialId: d.id,
      })
    }
  }
  return out
}

/** Valor sugerido em centavos (arredonda para o real inteiro) */
export const valorSugerido = (baseCents: number, percentual: number) =>
  Math.round((baseCents * (1 + percentual / 100)) / 100) * 100
