// Datas especiais no banco: cache anual da BrasilAPI, catálogo real do CE e consultas por município.
import { prisma } from '@/lib/prisma'
import { addDays, dateToISO, isoToDate } from '@/lib/agenda'
import { toUF } from '@/lib/ufs'
import { catalogoDoAno } from './catalogo'
import {
  CATEGORIAS, PERCENTUAIS_PADRAO, noitesEspeciais, type Categoria, type DataEspecialLite, type Percentuais,
} from './calendario'

const BRASIL_API = 'https://brasilapi.com.br/api/feriados/v1'

type FeriadoBrasilApi = { date: string; name: string; type: string }

/** Feriados nacionais do ano pela BrasilAPI, gravados no banco (uma vez por ano basta). */
export async function importarFeriadosNacionais(ano: number) {
  const res = await fetch(`${BRASIL_API}/${ano}`, { signal: AbortSignal.timeout(15_000), cache: 'no-store' })
  if (!res.ok) throw new Error(`BrasilAPI respondeu ${res.status}`)
  const lista = (await res.json()) as FeriadoBrasilApi[]
  let gravados = 0
  for (const f of lista) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) continue
    await prisma.dataEspecial.upsert({
      where: { data_nome_uf_codigoIbge: { data: isoToDate(f.date), nome: f.name, uf: '', codigoIbge: '' } },
      update: {},
      create: {
        data: isoToDate(f.date),
        nome: f.name,
        tipo: 'NACIONAL',
        categoria: /carnaval/i.test(f.name) ? 'REVEILLON_CARNAVAL' : 'FERIADO',
        ano,
        fonte: 'BrasilAPI',
        link: `${BRASIL_API}/${ano}`,
      },
    })
    gravados++
  }
  return gravados
}

/** Catálogo real (CE) + datas manuais marcadas como "repete todo ano". Nunca altera linhas existentes. */
export async function aplicarCatalogo(ano: number) {
  let gravados = 0
  for (const l of catalogoDoAno(ano)) {
    await prisma.dataEspecial.upsert({
      where: { data_nome_uf_codigoIbge: { data: isoToDate(l.data), nome: l.nome, uf: l.uf, codigoIbge: l.codigoIbge } },
      update: {},
      create: {
        data: isoToDate(l.data), nome: l.nome, tipo: l.tipo, uf: l.uf, codigoIbge: l.codigoIbge,
        categoria: l.categoria, ano, fonte: l.fonte, link: l.link ?? null,
      },
    })
    gravados++
  }
  const recorrentes = await prisma.dataEspecial.findMany({ where: { recorrente: true, ano: { lt: ano }, status: 'ATIVO' } })
  for (const r of recorrentes) {
    const md = dateToISO(r.data).slice(5)
    if (md === '02-29') continue
    const data = isoToDate(`${ano}-${md}`)
    await prisma.dataEspecial.upsert({
      where: { data_nome_uf_codigoIbge: { data, nome: r.nome, uf: r.uf, codigoIbge: r.codigoIbge } },
      update: {},
      create: {
        data, nome: r.nome, tipo: r.tipo, uf: r.uf, codigoIbge: r.codigoIbge, categoria: r.categoria,
        multiplicadorSugerido: r.multiplicadorSugerido, ano, fonte: r.fonte, link: r.link, recorrente: true,
      },
    })
    gravados++
  }
  return gravados
}

/** Garante o ano no banco: nacionais (BrasilAPI, só se ainda não houver) + catálogo. */
export async function garantirAno(ano: number) {
  const jaTem = await prisma.dataEspecial.count({ where: { ano, tipo: 'NACIONAL', fonte: 'BrasilAPI' } })
  let nacionais = 0
  let erroBrasilApi: string | null = null
  if (jaTem === 0) {
    try {
      nacionais = await importarFeriadosNacionais(ano)
    } catch (e) {
      erroBrasilApi = e instanceof Error ? e.message : 'falha'
    }
  }
  const catalogo = await aplicarCatalogo(ano)
  return { ano, nacionais, catalogo, erroBrasilApi }
}

// Cadastros antigos têm só o nome da cidade: resolve o código IBGE pela lista oficial (cache por UF, sem gravar no banco)
const municipiosPorUf = new Map<string, Map<string, string>>()
const normNome = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export async function resolverIbge(state: string | null, city: string | null): Promise<string | null> {
  const uf = toUF(state)
  if (!uf || !city) return null
  let mapa = municipiosPorUf.get(uf)
  if (!mapa) {
    try {
      const res = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`, {
        signal: AbortSignal.timeout(10_000),
        cache: 'no-store',
      })
      if (!res.ok) return null
      const lista = (await res.json()) as { id: number; nome: string }[]
      mapa = new Map(lista.map((m) => [normNome(m.nome), String(m.id)]))
      municipiosPorUf.set(uf, mapa)
    } catch {
      return null
    }
  }
  return mapa.get(normNome(city)) ?? null
}

export async function carregarPercentuais(): Promise<Percentuais> {
  const rows = await prisma.multiplicadorSazonal.findMany()
  const out = { ...PERCENTUAIS_PADRAO }
  for (const r of rows) if ((CATEGORIAS as readonly string[]).includes(r.chave)) out[r.chave as Categoria] = Number(r.percentual)
  return out
}

/** Datas ativas que valem para o município (Brasil + UF + IBGE), com folga de 10 dias para detectar emendas. */
export async function datasDoMunicipio(state: string | null, ibgeCode: string | null, de: string, ate: string) {
  const uf = toUF(state)
  const rows = await prisma.dataEspecial.findMany({
    where: {
      status: 'ATIVO',
      data: { gte: isoToDate(addDays(de, -10)), lte: isoToDate(addDays(ate, 10)) },
      OR: [
        { uf: '' },
        ...(uf ? [{ uf, codigoIbge: '' }] : []),
        ...(uf && ibgeCode ? [{ uf, codigoIbge: ibgeCode }] : []),
      ],
    },
    orderBy: { data: 'asc' },
  })
  return rows.map<DataEspecialLite>((r) => ({
    id: r.id,
    data: dateToISO(r.data),
    nome: r.nome,
    tipo: r.tipo,
    categoria: r.categoria,
    multiplicadorSugerido: r.multiplicadorSugerido === null ? null : Number(r.multiplicadorSugerido),
  }))
}

/** Noites especiais (com percentual sugerido) de um imóvel no período */
export async function noitesEspeciaisDoImovel(
  property: { state: string | null; ibgeCode: string | null; city?: string | null },
  de: string,
  ate: string,
  percentuais?: Percentuais,
) {
  const [datas, pct] = await Promise.all([
    (async () => datasDoMunicipio(property.state, property.ibgeCode ?? (await resolverIbge(property.state, property.city ?? null)), de, ate))(),
    percentuais ? Promise.resolve(percentuais) : carregarPercentuais(),
  ])
  return noitesEspeciais(datas, pct, de, ate)
}
