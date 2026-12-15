// Dados que o agente do Hub pode consultar. Só o que está cadastrado — nada é inventado aqui.
import { prisma } from '@/lib/prisma'
import { addDays, dateToISO, isoToDate, nightsBetween, todayISO } from '@/lib/agenda'
import { PARTNER_CATEGORIES } from '@/lib/guia'
import { formatRate } from '@/lib/agenda-rates'
import { mesmoTelefone } from '@/lib/telefone'

export const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || 'https://staymet.somar.ia.br').replace(/\/$/, '')

const categoriaLabel = (v: string) => PARTNER_CATEGORIES.find((c) => c.value === v)?.label ?? v

export async function dadosImovel(propertyId: string) {
  const p = await prisma.property.findUnique({
    where: { id: propertyId },
    include: {
      partners: { where: { partner: { active: true } }, include: { partner: true } },
      whatsapp: true,
      ratePlan: true,
      extras: { where: { ativo: true }, include: { partner: { select: { name: true } } }, orderBy: { createdAt: 'asc' } },
    },
  })
  if (!p) return null
  const guia = p.slug ? `${appUrl()}/g/${p.slug}` : `${appUrl()}/guia/${p.id}`
  return {
    id: p.id,
    nome: p.name,
    descricao: p.description,
    tipo: p.type,
    endereco: p.address,
    cidade: p.city,
    uf: p.state,
    localizacao: p.locationUrl ?? (p.latitude && p.longitude ? `https://maps.google.com/?q=${p.latitude},${p.longitude}` : null),
    checkIn: p.checkInTime,
    checkOut: p.checkOutTime,
    maxHospedes: p.maxGuests,
    regras: p.rules,
    wifi: p.wifiName ? { rede: p.wifiName, senha: p.wifiPassword } : null,
    instrucoesEntregador: p.deliveryInstructions,
    linkGuia: guia,
    linkAvaliar: `${appUrl()}/guia/${p.id}/avaliar`,
    diariaBase: p.ratePlan ? { centavos: p.ratePlan.baseCents, texto: formatRate(p.ratePlan.baseCents) } : null,
    agenteAtivo: p.whatsapp?.agenteAtivo ?? false,
    reservaDireta: p.whatsapp?.reservaDiretaAtiva
      ? { ativa: true, horasPreReserva: p.whatsapp.preReservaHoras, pix: !!(p.whatsapp.pixChave && p.whatsapp.pixTitular && p.whatsapp.pixCidade) }
      : { ativa: false, horasPreReserva: null, pix: false },
    extras: p.extras.map((e) => ({
      id: e.id,
      tipo: e.tipo,
      nome: e.nome,
      descricao: e.descricao,
      precoCentavos: e.precoCentavos,
      precoTexto: formatRate(e.precoCentavos),
      parceiro: e.partner?.name ?? null,
    })),
    parceiros: p.partners
      .map(({ partner: x }) => ({
        nome: x.name,
        categoria: categoriaLabel(x.category),
        telefone: x.phone,
        whatsapp: x.whatsappUrl,
        link: x.externalUrl,
        descricao: x.description,
        instrucaoEntrega: x.deliveryNote,
        ordem: x.sortOrder,
      }))
      .sort((a, b) => a.ordem - b.ordem),
  }
}

/** Reserva em andamento (ou próxima, até 7 dias antes; ou recém-encerrada, até 2 dias depois) pelo telefone do hóspede */
export async function reservaAtivaPorTelefone(propertyIds: string[], telefone: string) {
  if (propertyIds.length === 0) return null
  const hoje = todayISO()
  const rows = await prisma.booking.findMany({
    where: {
      propertyId: { in: propertyIds },
      status: 'CONFIRMADA',
      source: { not: 'BLOQUEIO' },
      guestContact: { not: null },
      startDate: { lte: isoToDate(addDays(hoje, 7)) },
      endDate: { gte: isoToDate(addDays(hoje, -2)) },
    },
    include: { property: { select: { name: true } }, channel: { select: { platform: true } } },
    orderBy: { startDate: 'asc' },
  })
  const achadas = rows.filter((b) => mesmoTelefone(b.guestContact, telefone))
  if (achadas.length === 0) return null
  // em andamento primeiro; senão a mais próxima
  const b = achadas.find((x) => dateToISO(x.startDate) <= hoje && hoje < dateToISO(x.endDate)) ?? achadas[0]
  const entrada = dateToISO(b.startDate)
  const saida = dateToISO(b.endDate)
  return {
    id: b.id,
    propertyId: b.propertyId,
    imovel: b.property.name,
    origem: b.source,
    canal: b.channel?.platform ?? null,
    hospede: b.guestName,
    hospedes: b.guestsCount,
    entrada,
    saida,
    noites: nightsBetween(entrada, saida),
    fase: hoje < entrada ? 'ANTES_DA_CHEGADA' : hoje < saida ? 'HOSPEDADO' : 'APOS_SAIDA',
  }
}

/** Disponibilidade (calendário multicanal: reservas, bloqueios e pré-reservas) + tarifa por noite e total */
export async function disponibilidade(propertyId: string, checkin: string, checkout: string) {
  const noites = nightsBetween(checkin, checkout)
  if (noites < 1 || noites > 60) return { erro: 'Período inválido (1 a 60 noites).' }
  const [ocupacoes, plan, overrides, preReservas] = await Promise.all([
    prisma.booking.findMany({
      where: { propertyId, status: 'CONFIRMADA', startDate: { lt: isoToDate(checkout) }, endDate: { gt: isoToDate(checkin) } },
      select: { startDate: true, endDate: true, source: true },
    }),
    prisma.agendaRatePlan.findUnique({ where: { propertyId } }),
    prisma.agendaNightRate.findMany({
      where: { propertyId, night: { gte: isoToDate(checkin), lt: isoToDate(checkout) } },
      select: { night: true, cents: true },
    }),
    // pré-reservas vigentes seguram as datas pelo prazo configurado
    prisma.preReserva.findMany({
      where: { propertyId, status: 'PENDENTE', expiraEm: { gt: new Date() }, entrada: { lt: isoToDate(checkout) }, saida: { gt: isoToDate(checkin) } },
      select: { entrada: true, saida: true },
    }),
  ])
  // o filtro do banco já devolve só o que sobrepõe [checkin, checkout)
  const conflitos = [
    ...ocupacoes.map((o) => ({ entrada: dateToISO(o.startDate), saida: dateToISO(o.endDate), tipo: o.source as string })),
    ...preReservas.map((o) => ({ entrada: dateToISO(o.entrada), saida: dateToISO(o.saida), tipo: 'PRE_RESERVA' })),
  ]
  const porNoite = new Map(overrides.map((o) => [dateToISO(o.night), o.cents]))
  const diarias: { noite: string; centavos: number | null }[] = []
  for (let n = checkin; n < checkout; n = addDays(n, 1)) diarias.push({ noite: n, centavos: porNoite.get(n) ?? plan?.baseCents ?? null })
  const semTarifa = diarias.some((d) => d.centavos === null)
  const total = semTarifa ? null : diarias.reduce((s, d) => s + d.centavos!, 0)
  return {
    disponivel: conflitos.length === 0,
    checkin,
    checkout,
    noites,
    diarias,
    totalCentavos: total,
    totalTexto: total === null ? null : formatRate(total),
    observacao: semTarifa ? 'Há noite sem tarifa cadastrada: não informe valor ao hóspede, passe para o anfitrião.' : null,
  }
}
