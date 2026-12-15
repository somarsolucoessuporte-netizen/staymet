// IA de eventos especiais (shows, jogos, finais) por município — ESTRUTURA PRONTA, DESLIGADA.
// Flag: EVENTOS_IA_ATIVO=true (padrão: desligado). Sem a flag, nada é chamado.
// Falta para ligar (ver docs/anfitriao-manage-plano.md, Fase 5): escolher a fonte de busca (API de eventos/busca web)
// e autorização de custo. Nenhuma chamada a IA paga ou serviço externo existe neste arquivo.
import { prisma } from '@/lib/prisma'
import { isoToDate } from '@/lib/agenda'
import { toUF } from '@/lib/ufs'

export type EventoCandidato = {
  nome: string
  /** dias do evento (ISO yyyy-mm-dd) */
  datas: string[]
  uf: string
  codigoIbge: string
  /** obrigatório: de onde veio a informação */
  fonte: string
  /** obrigatório: link público que comprova o evento */
  link: string
  /** sugestão de aumento; null = padrão EVENTO_GRANDE */
  percentual?: number | null
}

/** Fonte de busca (a definir). Implementações devem devolver só eventos com link verificável. */
export interface FonteBuscaEventos {
  readonly nome: string
  buscar(params: { uf: string; codigoIbge: string; municipio: string; de: string; ate: string }): Promise<EventoCandidato[]>
}

export const eventosIaAtivo = () => process.env.EVENTOS_IA_ATIVO === 'true'

/** Nenhuma fonte configurada ainda: devolve vazio (não chama nada). */
export class SemFonteDeEventos implements FonteBuscaEventos {
  readonly nome = 'nenhuma'
  async buscar() {
    return []
  }
}

export function getFonteEventos(): FonteBuscaEventos {
  // Quando houver fonte + autorização de custo, escolher aqui por EVENTOS_IA_FONTE.
  return new SemFonteDeEventos()
}

const valido = (e: EventoCandidato) =>
  e.nome.trim().length >= 3 &&
  /^https?:\/\//i.test(e.link) &&
  e.fonte.trim().length >= 3 &&
  /^\d{7}$/.test(e.codigoIbge) &&
  e.datas.length > 0 &&
  e.datas.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))

/** Grava candidatos como EVENTO_IA em PENDENTE_REVISAO (não geram alerta até o anfitrião confirmar). */
export async function gravarCandidatos(eventos: EventoCandidato[]) {
  let gravados = 0
  let recusados = 0
  for (const e of eventos) {
    if (!valido(e)) {
      recusados++
      continue
    }
    const uf = toUF(e.uf)
    for (const dia of e.datas) {
      await prisma.dataEspecial.upsert({
        where: { data_nome_uf_codigoIbge: { data: isoToDate(dia), nome: e.nome.trim(), uf, codigoIbge: e.codigoIbge } },
        update: {},
        create: {
          data: isoToDate(dia), nome: e.nome.trim(), tipo: 'EVENTO_IA', uf, codigoIbge: e.codigoIbge, categoria: 'EVENTO_GRANDE',
          multiplicadorSugerido: e.percentual ?? null, ano: Number(dia.slice(0, 4)), fonte: e.fonte.trim(), link: e.link,
          status: 'PENDENTE_REVISAO',
        },
      })
      gravados++
    }
  }
  return { gravados, recusados }
}

/** Busca eventos para os municípios com imóvel ativo. Com a flag desligada, retorna sem fazer nada. */
export async function buscarEventosIA(de: string, ate: string) {
  if (!eventosIaAtivo()) return { desligado: true as const }
  const fonte = getFonteEventos()
  const imoveis = await prisma.property.findMany({
    where: { active: true, ibgeCode: { not: null } },
    select: { state: true, city: true, ibgeCode: true },
    distinct: ['ibgeCode'],
  })
  let gravados = 0
  let recusados = 0
  for (const p of imoveis) {
    const r = await gravarCandidatos(
      await fonte.buscar({ uf: toUF(p.state), codigoIbge: p.ibgeCode!, municipio: p.city, de, ate }),
    )
    gravados += r.gravados
    recusados += r.recusados
  }
  return { desligado: false as const, fonte: fonte.nome, municipios: imoveis.length, gravados, recusados }
}

/** Eventos pendentes de revisão nos municípios dos imóveis informados (um item por evento) */
export async function eventosPendentes(properties: { ibgeCode: string | null; city: string }[]) {
  const codigos = [...new Set(properties.map((p) => p.ibgeCode).filter((c): c is string => !!c))]
  if (codigos.length === 0) return []
  const rows = await prisma.dataEspecial.findMany({
    where: { tipo: 'EVENTO_IA', status: 'PENDENTE_REVISAO', codigoIbge: { in: codigos } },
    orderBy: { data: 'asc' },
    take: 60,
  })
  const porEvento = new Map<string, typeof rows>()
  for (const r of rows) {
    const k = `${r.nome}|${r.codigoIbge}`
    porEvento.set(k, [...(porEvento.get(k) ?? []), r])
  }
  const dm = (d: Date) => d.toISOString().slice(5, 10).split('-').reverse().join('/')
  return [...porEvento.values()].map((dias) => ({
    id: dias[0].id,
    nome: dias[0].nome,
    periodo: dias.length === 1 ? dm(dias[0].data) : `${dm(dias[0].data)} a ${dm(dias.at(-1)!.data)}`,
    cidade: properties.find((p) => p.ibgeCode === dias[0].codigoIbge)?.city ?? dias[0].codigoIbge,
    fonte: dias[0].fonte,
    link: dias[0].link,
  }))
}
