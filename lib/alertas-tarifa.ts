// Alertas de tarifa sazonal: cruza as datas especiais do município com a tarifa de cada noite (próximos 120 dias).
// Se tarifa < diária base × (1 + percentual), abre alerta com o valor sugerido. Nunca altera tarifa sozinho.
import { prisma } from '@/lib/prisma'
import { addDays, dateToISO, isoToDate, todayISO } from '@/lib/agenda'
import { carregarPercentuais, garantirAno, noitesEspeciaisDoImovel } from '@/lib/datas-especiais/server'
import { valorSugerido, type NoiteEspecial } from '@/lib/datas-especiais/calendario'
import { getChannelRateAdapter } from '@/lib/channel-rates/adapter'
import { formatRate } from '@/lib/agenda-rates'

export const JANELA_DIAS = 120

type Grupo = { nome: string; dataEspecialId: string; percentual: number; noites: string[]; atual: number[]; sugerido: number }

/** Agrupa noites seguidas do mesmo evento/percentual que estão abaixo da sugestão */
function agrupar(noites: NoiteEspecial[], tarifa: (n: string) => number, base: number) {
  const grupos: Grupo[] = []
  for (const n of noites) {
    const sugerido = valorSugerido(base, n.percentual)
    const atual = tarifa(n.noite)
    if (atual >= sugerido) continue
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.nome === n.nome && ultimo.percentual === n.percentual && addDays(ultimo.noites.at(-1)!, 1) === n.noite) {
      ultimo.noites.push(n.noite)
      ultimo.atual.push(atual)
    } else {
      grupos.push({ nome: n.nome, dataEspecialId: n.dataEspecialId, percentual: n.percentual, noites: [n.noite], atual: [atual], sugerido })
    }
  }
  return grupos
}

export async function gerarAlertasTarifa(hoje = todayISO()) {
  const ate = addDays(hoje, JANELA_DIAS)
  const anos = [...new Set([Number(hoje.slice(0, 4)), Number(ate.slice(0, 4))])]
  const garantias = []
  for (const ano of anos) garantias.push(await garantirAno(ano))

  const percentuais = await carregarPercentuais()
  const imoveis = await prisma.property.findMany({
    where: { active: true, ratePlan: { isNot: null } },
    select: { id: true, city: true, state: true, ibgeCode: true, ratePlan: { select: { baseCents: true } } },
  })

  let abertos = 0
  let atualizados = 0
  let superados = 0
  for (const p of imoveis) {
    const base = p.ratePlan!.baseCents
    const [especiais, overrides] = await Promise.all([
      noitesEspeciaisDoImovel(p, hoje, ate, percentuais),
      prisma.agendaNightRate.findMany({
        where: { propertyId: p.id, night: { gte: isoToDate(hoje), lte: isoToDate(ate) } },
        select: { night: true, cents: true },
      }),
    ])
    const porNoite = new Map(overrides.map((o) => [dateToISO(o.night), o.cents]))
    const tarifa = (n: string) => porNoite.get(n) ?? base
    const grupos = agrupar([...especiais.values()].sort((a, b) => a.noite.localeCompare(b.noite)), tarifa, base)

    const vivos = new Set<string>()
    for (const g of grupos) {
      const chave = { propertyId: p.id, nome: g.nome, noiteInicio: isoToDate(g.noites[0]) }
      vivos.add(`${g.nome}|${g.noites[0]}`)
      const existente = await prisma.alertaTarifa.findUnique({ where: { propertyId_nome_noiteInicio: chave } })
      const dados = {
        noiteFim: isoToDate(g.noites.at(-1)!),
        percentual: g.percentual,
        valorAtualCents: Math.min(...g.atual),
        valorSugeridoCents: g.sugerido,
        cidade: p.city,
        dataEspecialId: g.dataEspecialId,
      }
      if (!existente) {
        await prisma.alertaTarifa.create({ data: { ...chave, nome: g.nome, ...dados } })
        abertos++
      } else if (existente.status === 'ABERTO' || existente.status === 'SUPERADO') {
        // Ignorado e aplicado ficam como o anfitrião decidiu; aberto acompanha os valores de hoje
        await prisma.alertaTarifa.update({ where: { id: existente.id }, data: { ...dados, status: 'ABERTO' } })
        atualizados++
      }
    }
    // Alertas abertos que deixaram de valer (tarifa já subiu ou data passou)
    const abertosDoImovel = await prisma.alertaTarifa.findMany({ where: { propertyId: p.id, status: 'ABERTO' } })
    for (const a of abertosDoImovel) {
      if (!vivos.has(`${a.nome}|${dateToISO(a.noiteInicio)}`)) {
        await prisma.alertaTarifa.update({ where: { id: a.id }, data: { status: 'SUPERADO', resolvidoEm: new Date() } })
        superados++
      }
    }
  }
  return { imoveis: imoveis.length, abertos, atualizados, superados, garantias }
}

/** Grava a sugestão como TarifaDia (origem SUGESTAO) nas noites abaixo do sugerido e chama o ChannelRateAdapter */
export async function aplicarSugestao(alertaId: string, userId: string) {
  const a = await prisma.alertaTarifa.findUnique({ where: { id: alertaId } })
  if (!a || a.status !== 'ABERTO') return { ok: false as const, error: 'Alerta não está mais aberto.' }
  const plan = await prisma.agendaRatePlan.findUnique({ where: { propertyId: a.propertyId } })
  const base = plan?.baseCents ?? 0
  const de = dateToISO(a.noiteInicio)
  const ate = dateToISO(a.noiteFim)
  const atuais = await prisma.agendaNightRate.findMany({
    where: { propertyId: a.propertyId, night: { gte: a.noiteInicio, lte: a.noiteFim } },
  })
  const porNoite = new Map(atuais.map((r) => [dateToISO(r.night), r.cents]))
  const datas: string[] = []
  for (let n = de; n <= ate; n = addDays(n, 1)) if ((porNoite.get(n) ?? base) < a.valorSugeridoCents) datas.push(n)

  await prisma.$transaction([
    ...datas.map((n) =>
      prisma.agendaNightRate.upsert({
        where: { propertyId_night: { propertyId: a.propertyId, night: isoToDate(n) } },
        update: { cents: a.valorSugeridoCents, origem: 'SUGESTAO' },
        create: { propertyId: a.propertyId, night: isoToDate(n), cents: a.valorSugeridoCents, origem: 'SUGESTAO' },
      }),
    ),
    prisma.alertaTarifa.update({ where: { id: a.id }, data: { status: 'APLICADO', resolvidoEm: new Date(), resolvidoPorId: userId } }),
  ])
  const canais = await getChannelRateAdapter()
    .pushRates(a.propertyId, datas, datas.map(() => a.valorSugeridoCents))
    .catch(() => null)
  return { ok: true as const, noites: datas.length, canais }
}

export async function ignorarAlerta(alertaId: string, userId: string) {
  await prisma.alertaTarifa.updateMany({
    where: { id: alertaId, status: 'ABERTO' },
    data: { status: 'IGNORADO', resolvidoEm: new Date(), resolvidoPorId: userId },
  })
}

export type AlertaView = {
  id: string
  propertyId: string
  propertyName: string
  texto: string
  periodo: string
  noiteInicio: string
  noiteFim: string
}

const dm = (d: Date) => dateToISO(d).slice(5).split('-').reverse().join('/')

export function textoAlerta(a: { nome: string; cidade: string; valorSugeridoCents: number; valorAtualCents: number }) {
  return `📈 ${a.nome} em ${a.cidade} — a procura costuma subir. Sugestão: ${formatRate(a.valorSugeridoCents)} (hoje ${formatRate(a.valorAtualCents)})`
}

export async function alertasAbertos(propertyIds: string[], limite = 20): Promise<AlertaView[]> {
  if (propertyIds.length === 0) return []
  const rows = await prisma.alertaTarifa.findMany({
    where: { propertyId: { in: propertyIds }, status: 'ABERTO', noiteFim: { gte: isoToDate(todayISO()) } },
    include: { property: { select: { name: true } } },
    orderBy: { noiteInicio: 'asc' },
    take: limite,
  })
  return rows.map((a) => ({
    id: a.id,
    propertyId: a.propertyId,
    propertyName: a.property.name,
    texto: textoAlerta(a),
    periodo: a.noiteInicio.getTime() === a.noiteFim.getTime() ? `noite de ${dm(a.noiteInicio)}` : `noites de ${dm(a.noiteInicio)} a ${dm(a.noiteFim)}`,
    noiteInicio: dateToISO(a.noiteInicio),
    noiteFim: dateToISO(a.noiteFim),
  }))
}
