// Reserva direta pelo agente: pré-reserva que segura as datas por X horas até o dono confirmar; extras por imóvel.
// Nada é confirmado sem o dono. A cobrança é por Pix (copia e cola gerado no Hub com a chave cadastrada aqui).
import { prisma } from '@/lib/prisma'
import { dateToISO, isoToDate, nightsBetween } from '@/lib/agenda'
import { disponibilidade } from '@/lib/integracao-hub/dados'
import { mesmoTelefone, digitos } from '@/lib/telefone'

export const TIPOS_EXTRA = [
  { value: 'ENTRADA_ANTECIPADA', label: 'Entrada antecipada' },
  { value: 'SAIDA_TARDIA', label: 'Saída tardia' },
  { value: 'TRANSFER', label: 'Transfer' },
  { value: 'PASSEIO', label: 'Passeio' },
  { value: 'CAFE_DA_MANHA', label: 'Café da manhã' },
  { value: 'OUTRO', label: 'Outro' },
] as const

/** PENDENTE com prazo vencido = expirada (sem cron: calculado na leitura) */
export const preReservaVigente = (p: { status: string; expiraEm: Date }) => p.status === 'PENDENTE' && p.expiraEm > new Date()
export const statusPreReserva = (p: { status: string; expiraEm: Date }) =>
  p.status === 'PENDENTE' && p.expiraEm <= new Date() ? 'EXPIRADA' : p.status

/** Pré-reservas que ainda seguram datas no período (exceto `exceto`) */
export async function preReservasNoPeriodo(propertyId: string, checkin: string, checkout: string, exceto?: string) {
  const rows = await prisma.preReserva.findMany({
    where: {
      propertyId,
      status: 'PENDENTE',
      expiraEm: { gt: new Date() },
      entrada: { lt: isoToDate(checkout) },
      saida: { gt: isoToDate(checkin) },
      ...(exceto ? { id: { not: exceto } } : {}),
    },
    select: { id: true, entrada: true, saida: true },
  })
  return rows.map((r) => ({ id: r.id, entrada: dateToISO(r.entrada), saida: dateToISO(r.saida) }))
}

type Resultado<T> = { ok: true; dados: T } | { ok: false; motivo: string }

export async function criarPreReserva(input: {
  propertyId: string
  checkin: string
  checkout: string
  telefone: string
  nome?: string | null
  hospedes?: number | null
  conversaRef?: string | null
}): Promise<Resultado<{ id: string; totalCentavos: number; expiraEm: string; horas: number }>> {
  const cfg = await prisma.imovelWhatsapp.findUnique({ where: { propertyId: input.propertyId }, include: { property: { select: { maxGuests: true } } } })
  if (!cfg?.agenteAtivo || !cfg.reservaDiretaAtiva) return { ok: false, motivo: 'reserva_direta_desligada' }
  if (digitos(input.telefone).length < 10) return { ok: false, motivo: 'telefone_invalido' }
  if (input.hospedes && cfg.property.maxGuests && input.hospedes > cfg.property.maxGuests) return { ok: false, motivo: 'acima_da_capacidade' }
  const d = await disponibilidade(input.propertyId, input.checkin, input.checkout)
  if ('erro' in d) return { ok: false, motivo: 'periodo_invalido' }
  if (!d.disponivel) return { ok: false, motivo: 'indisponivel' }
  if (d.totalCentavos === null) return { ok: false, motivo: 'sem_tarifa' }
  // uma pré-reserva vigente por telefone e imóvel
  const vigentes = await prisma.preReserva.findMany({ where: { propertyId: input.propertyId, status: 'PENDENTE', expiraEm: { gt: new Date() } } })
  if (vigentes.some((v) => mesmoTelefone(v.hospedeTelefone, input.telefone))) return { ok: false, motivo: 'ja_existe_pre_reserva' }
  const horas = Math.min(Math.max(cfg.preReservaHoras, 1), 72)
  const expiraEm = new Date(Date.now() + horas * 3_600_000)
  const pr = await prisma.preReserva.create({
    data: {
      propertyId: input.propertyId,
      entrada: isoToDate(input.checkin),
      saida: isoToDate(input.checkout),
      hospedeTelefone: digitos(input.telefone),
      hospedeNome: input.nome?.slice(0, 120) || null,
      hospedes: input.hospedes ?? null,
      totalCentavos: d.totalCentavos,
      expiraEm,
      conversaRef: input.conversaRef?.slice(0, 120) || null,
    },
  })
  return { ok: true, dados: { id: pr.id, totalCentavos: pr.totalCentavos, expiraEm: expiraEm.toISOString(), horas } }
}

/** Dono confirma: vira reserva DIRETO na agenda (entra na exportação iCal existente e bloqueia os canais). */
export async function confirmarPreReserva(id: string, userId: string): Promise<Resultado<{ bookingId: string }>> {
  const pr = await prisma.preReserva.findUnique({ where: { id } })
  if (!pr || pr.status !== 'PENDENTE') return { ok: false, motivo: 'Pré-reserva não está pendente.' }
  const checkin = dateToISO(pr.entrada)
  const checkout = dateToISO(pr.saida)
  const conflito = await prisma.booking.count({
    where: { propertyId: pr.propertyId, status: 'CONFIRMADA', startDate: { lt: pr.saida }, endDate: { gt: pr.entrada } },
  })
  if (conflito > 0) return { ok: false, motivo: 'As datas já foram ocupadas por outra reserva.' }
  const outras = await preReservasNoPeriodo(pr.propertyId, checkin, checkout, pr.id)
  if (outras.length > 0 && pr.expiraEm <= new Date()) return { ok: false, motivo: 'A pré-reserva expirou e outra pré-reserva segura essas datas.' }
  const booking = await prisma.$transaction(async (tx) => {
    const b = await tx.booking.create({
      data: {
        propertyId: pr.propertyId,
        source: 'DIRETO',
        startDate: pr.entrada,
        endDate: pr.saida,
        guestName: pr.hospedeNome,
        guestContact: pr.hospedeTelefone,
        guestsCount: pr.hospedes,
        amount: pr.totalCentavos / 100,
        notes: `Reserva direta pelo WhatsApp (${nightsBetween(checkin, checkout)} noites). Pagamento por Pix.`,
        createdById: userId,
      },
    })
    await tx.preReserva.update({ where: { id: pr.id }, data: { status: 'CONFIRMADA', bookingId: b.id, decididoEm: new Date() } })
    return b
  })
  return { ok: true, dados: { bookingId: booking.id } }
}

/** Pedidos e pré-reservas recentes do telefone (o agente informa o status e entrega o Pix quando o dono confirmou) */
export async function situacaoPorTelefone(propertyIds: string[], telefone: string) {
  const desde = new Date(Date.now() - 30 * 86_400_000)
  const [pres, pedidos, cfgs] = await Promise.all([
    prisma.preReserva.findMany({ where: { propertyId: { in: propertyIds }, createdAt: { gte: desde } }, orderBy: { createdAt: 'desc' } }),
    prisma.pedidoExtra.findMany({ where: { propertyId: { in: propertyIds }, createdAt: { gte: desde } }, include: { extra: { select: { nome: true } } }, orderBy: { createdAt: 'desc' } }),
    prisma.imovelWhatsapp.findMany({ where: { propertyId: { in: propertyIds } } }),
  ])
  const pix = (propertyId: string) => {
    const c = cfgs.find((x) => x.propertyId === propertyId)
    return c?.pixTipo && c.pixChave && c.pixTitular && c.pixCidade ? { tipo: c.pixTipo, chave: c.pixChave, titular: c.pixTitular, cidade: c.pixCidade } : null
  }
  return {
    preReservas: pres
      .filter((p) => mesmoTelefone(p.hospedeTelefone, telefone))
      .slice(0, 5)
      .map((p) => {
        const status = statusPreReserva(p)
        return {
          id: p.id,
          propertyId: p.propertyId,
          entrada: dateToISO(p.entrada),
          saida: dateToISO(p.saida),
          totalCentavos: p.totalCentavos,
          status,
          expiraEm: p.expiraEm.toISOString(),
          pix: status === 'CONFIRMADA' ? pix(p.propertyId) : null,
        }
      }),
    pedidosExtras: pedidos
      .filter((p) => mesmoTelefone(p.hospedeTelefone, telefone))
      .slice(0, 10)
      .map((p) => ({
        id: p.id,
        propertyId: p.propertyId,
        extra: p.extra.nome,
        precoCentavos: p.precoCentavos,
        status: p.status,
        pix: p.status === 'CONFIRMADO' ? pix(p.propertyId) : null,
      })),
  }
}

export async function criarPedidoExtra(input: {
  propertyId: string
  extraId: string
  telefone: string
  nome?: string | null
  observacao?: string | null
}): Promise<Resultado<{ id: string; extra: string; precoCentavos: number }>> {
  const extra = await prisma.extraImovel.findFirst({ where: { id: input.extraId, propertyId: input.propertyId, ativo: true } })
  if (!extra) return { ok: false, motivo: 'extra_inexistente' }
  if (digitos(input.telefone).length < 10) return { ok: false, motivo: 'telefone_invalido' }
  const reservas = await prisma.booking.findMany({
    where: { propertyId: input.propertyId, status: 'CONFIRMADA', guestContact: { not: null }, endDate: { gte: new Date(Date.now() - 86_400_000) } },
    orderBy: { startDate: 'asc' },
    select: { id: true, guestContact: true },
  })
  const reserva = reservas.find((r) => mesmoTelefone(r.guestContact, input.telefone)) ?? null
  const pedido = await prisma.pedidoExtra.create({
    data: {
      extraId: extra.id,
      propertyId: input.propertyId,
      bookingId: reserva?.id ?? null,
      hospedeTelefone: digitos(input.telefone),
      hospedeNome: input.nome?.slice(0, 120) || null,
      precoCentavos: extra.precoCentavos,
      observacao: input.observacao?.slice(0, 500) || null,
    },
  })
  return { ok: true, dados: { id: pedido.id, extra: extra.nome, precoCentavos: extra.precoCentavos } }
}
