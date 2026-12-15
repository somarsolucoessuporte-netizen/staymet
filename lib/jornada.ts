// Jornada automática da reserva: quais mensagens vencem hoje para cada reserva (o Hub agenda e envia por modelo aprovado).
import { prisma } from '@/lib/prisma'
import { addDays, dateToISO, isoToDate, nightsBetween, todayISO } from '@/lib/agenda'
import { appUrl } from '@/lib/integracao-hub/dados'
import { digitos, mesmoTelefone, waMe } from '@/lib/telefone'

export const ETAPAS = [
  { etapa: 'CONFIRMACAO', label: 'Confirmação da reserva', quando: 'até 2 dias depois de a reserva entrar na agenda', horario: '10:00' },
  { etapa: 'PRE_CHECKIN', label: 'Pré-check-in (D-3)', quando: '3 dias antes da chegada: horário, pessoas, placa e documentos', horario: '10:00' },
  { etapa: 'CHEGADA', label: 'Dia da chegada', quando: 'no dia da entrada: instruções, localização e link do guia', horario: '09:00' },
  { etapa: 'MEIO_ESTADIA', label: 'Meio da estadia', quando: '"Tudo certo?" no meio de estadias de 3 noites ou mais', horario: '11:00' },
  { etapa: 'VESPERA_CHECKOUT', label: 'Véspera do check-out', quando: 'na véspera da saída: horário e orientações', horario: '18:00' },
  { etapa: 'POS_CHECKOUT', label: 'Pós check-out', quando: 'no dia da saída, à tarde: pedido de avaliação no canal de origem', horario: '15:00' },
] as const
export type Etapa = (typeof ETAPAS)[number]['etapa'] | 'AVISO_LIMPEZA'
export const ETAPAS_REGISTRAVEIS = [...ETAPAS.map((e) => e.etapa), 'AVISO_LIMPEZA'] as string[]

/** A etapa vence hoje para esta reserva? */
export function etapaVence(etapa: Etapa, b: { entrada: string; saida: string; criadaEm: string }, hoje: string) {
  const noites = nightsBetween(b.entrada, b.saida)
  switch (etapa) {
    case 'CONFIRMACAO':
      return b.criadaEm >= addDays(hoje, -2) && b.entrada > hoje
    case 'PRE_CHECKIN':
      return addDays(b.entrada, -3) === hoje
    case 'CHEGADA':
      return b.entrada === hoje
    case 'MEIO_ESTADIA':
      return noites >= 3 && addDays(b.entrada, Math.floor(noites / 2)) === hoje
    case 'VESPERA_CHECKOUT':
      return noites >= 2 && addDays(b.saida, -1) === hoje
    case 'POS_CHECKOUT':
    case 'AVISO_LIMPEZA':
      return b.saida === hoje
  }
}

const dmy = (iso: string) => iso.split('-').reverse().join('/')

export type MensagemPendente = {
  bookingId: string
  propertyId: string
  etapa: Etapa
  horario: string
  telefone: string | null
  origem: string
  variaveis: Record<string, string>
}

/** Mensagens da jornada que vencem hoje (etapas ligadas, imóveis com agente ligado, ainda não registradas) */
export async function pendentesJornada(propertyIds: string[], hoje = todayISO()): Promise<MensagemPendente[]> {
  if (propertyIds.length === 0) return []
  const configs = await prisma.jornadaEtapaConfig.findMany({ where: { propertyId: { in: propertyIds }, ativo: true } })
  if (configs.length === 0) return []
  const props = [...new Set(configs.map((c) => c.propertyId))]
  const reservas = await prisma.booking.findMany({
    where: {
      propertyId: { in: props },
      status: 'CONFIRMADA',
      source: { not: 'BLOQUEIO' },
      startDate: { lte: isoToDate(addDays(hoje, 30)) },
      endDate: { gte: isoToDate(hoje) },
    },
    include: {
      property: { select: { name: true, checkInTime: true, checkOutTime: true, slug: true, locationUrl: true, latitude: true, longitude: true, address: true, city: true } },
      jornadaEnvios: { select: { etapa: true } },
    },
  })
  // hóspede que reclamou/ficou insatisfeito não recebe pedido de avaliação automático (o dono resolve antes)
  const queixas = await prisma.alertaAtendimento.findMany({
    where: { propertyId: { in: props }, tipo: { in: ['INSATISFACAO', 'RECLAMACAO'] }, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } },
    select: { propertyId: true, hospedeTelefone: true },
  })
  const reclamou = (propertyId: string, tel: string | null) => queixas.some((q) => q.propertyId === propertyId && mesmoTelefone(q.hospedeTelefone, tel))
  const out: MensagemPendente[] = []
  for (const r of reservas) {
    const b = { entrada: dateToISO(r.startDate), saida: dateToISO(r.endDate), criadaEm: dateToISO(r.createdAt) }
    const feitas = new Set(r.jornadaEnvios.map((e) => e.etapa))
    const p = r.property
    const guia = p.slug ? `${appUrl()}/g/${p.slug}` : `${appUrl()}/guia/${r.propertyId}`
    const local = p.locationUrl ?? (p.latitude && p.longitude ? `https://maps.google.com/?q=${p.latitude},${p.longitude}` : `${p.address}, ${p.city}`)
    for (const c of configs.filter((x) => x.propertyId === r.propertyId)) {
      const etapa = c.etapa as Etapa
      if (feitas.has(etapa) || !etapaVence(etapa, b, hoje)) continue
      if (etapa === 'POS_CHECKOUT' && reclamou(r.propertyId, r.guestContact)) continue
      const tel = digitos(r.guestContact)
      out.push({
        bookingId: r.id,
        propertyId: r.propertyId,
        etapa,
        horario: c.horario,
        telefone: tel.length >= 10 ? tel : null,
        origem: r.source,
        variaveis: {
          nome: (r.guestName ?? '').split(' ')[0] || 'hóspede',
          imovel: p.name,
          entrada: dmy(b.entrada),
          saida: dmy(b.saida),
          checkin: p.checkInTime,
          checkout: p.checkOutTime,
          localizacao: local,
          guia,
          avaliar: `${appUrl()}/guia/${r.propertyId}/avaliar`,
        },
      })
    }
  }
  return out
}

/**
 * Reserva sem telefone (veio do Airbnb/Booking): texto curto para o anfitrião colar no chat do canal,
 * com link wa.me para o hóspede chamar o WhatsApp do anfitrião.
 */
export function textoChatCanal(input: { hospede: string | null; imovel: string; whatsappAnfitriao: string | null }) {
  const nome = (input.hospede ?? '').split(' ')[0]
  const link = waMe(input.whatsappAnfitriao, `Olá! Sou ${nome || 'hóspede'} da reserva na ${input.imovel}.`)
  if (!link) return null
  return `Olá${nome ? `, ${nome}` : ''}! Para receber as instruções de chegada, o guia da casa e falar com a gente mais rápido, chame no WhatsApp: ${link}`
}

const ES = ['54', '56', '57', '51', '52', '58', '591', '593', '595', '598', '34', '506', '507', '503', '502', '504', '505', '809']
/** Idioma do modelo pelo DDI do telefone (o hóspede pode responder em outro idioma: o agente acompanha). */
export function idiomaPorTelefone(tel: string | null): 'pt_BR' | 'en' | 'es' {
  const d = digitos(tel)
  if (!d || d.length <= 11 || d.startsWith('55')) return 'pt_BR'
  if (ES.some((c) => d.startsWith(c))) return 'es'
  return 'en'
}

/** Aviso ao prestador de limpeza no dia do check-out (imóveis com aviso ligado e prestador com telefone) */
export async function pendentesLimpeza(propertyIds: string[], hoje = todayISO()): Promise<MensagemPendente[]> {
  if (propertyIds.length === 0) return []
  const cfgs = await prisma.imovelWhatsapp.findMany({
    where: { propertyId: { in: propertyIds }, avisoLimpezaAtivo: true, prestadorLimpezaId: { not: null } },
    include: { prestadorLimpeza: { select: { name: true, phone: true } }, property: { select: { name: true, checkOutTime: true } } },
  })
  const out: MensagemPendente[] = []
  for (const c of cfgs) {
    const tel = digitos(c.prestadorLimpeza?.phone)
    const saidas = await prisma.booking.findMany({
      where: { propertyId: c.propertyId, status: 'CONFIRMADA', source: { not: 'BLOQUEIO' }, endDate: isoToDate(hoje) },
      include: { jornadaEnvios: { select: { etapa: true } } },
    })
    for (const r of saidas) {
      if (r.jornadaEnvios.some((e) => e.etapa === 'AVISO_LIMPEZA')) continue
      const proxima = await prisma.booking.findFirst({
        where: { propertyId: c.propertyId, status: 'CONFIRMADA', source: { not: 'BLOQUEIO' }, startDate: { gte: isoToDate(hoje) }, id: { not: r.id } },
        orderBy: { startDate: 'asc' },
        select: { startDate: true },
      })
      out.push({
        bookingId: r.id,
        propertyId: c.propertyId,
        etapa: 'AVISO_LIMPEZA',
        horario: '11:00',
        telefone: tel.length >= 10 ? tel : null,
        origem: r.source,
        variaveis: {
          prestador: (c.prestadorLimpeza?.name ?? '').split(' ')[0] || 'tudo bem',
          imovel: c.property.name,
          checkout: c.property.checkOutTime,
          proxima: proxima ? dmy(dateToISO(proxima.startDate)) : 'sem entrada marcada',
        },
      })
    }
  }
  return out
}
