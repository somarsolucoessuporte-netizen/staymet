'use server'

import { refresh } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { getCurrentDbUser } from '@/lib/guia-access'
import { canManageAgenda } from '@/lib/agenda-server'
import { novoToken } from '@/lib/integracao-hub/auth'

export async function alternarAgente(propertyId: string, ativo: boolean): Promise<string> {
  const user = await getCurrentDbUser()
  if (!user || !(await canManageAgenda(user, propertyId))) return 'Sem permissão para este imóvel.'
  await prisma.imovelWhatsapp.upsert({
    where: { propertyId },
    update: { agenteAtivo: ativo },
    create: { propertyId, agenteAtivo: ativo },
  })
  refresh()
  return ativo ? 'Agente ligado para este imóvel.' : 'Agente desligado para este imóvel.'
}

/** Gera o token da conta para o Somar Hub. O valor aparece UMA vez; só o hash fica no banco. */
export async function gerarTokenHub(): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const user = await getCurrentDbUser()
  if (!user || !['ADMINISTRADOR', 'GESTOR', 'ANFITRIAO', 'PROPRIETARIO'].includes(user.role)) return { ok: false, error: 'Sem permissão.' }
  const ativos = await prisma.integracaoHub.count({ where: { userId: user.id, ativo: true } })
  if (ativos >= 3) return { ok: false, error: 'Revogue um token antigo antes de gerar outro (máximo 3).' }
  const { token, hash, prefixo } = novoToken()
  await prisma.integracaoHub.create({ data: { nome: 'Somar Hub', tokenHash: hash, tokenPrefixo: prefixo, userId: user.id } })
  refresh()
  return { ok: true, token }
}

export async function revogarTokenHub(id: string): Promise<string> {
  const user = await getCurrentDbUser()
  if (!user) return 'Sem permissão.'
  await prisma.integracaoHub.updateMany({ where: { id, userId: user.id, ativo: true }, data: { ativo: false, revogadoEm: new Date() } })
  refresh()
  return 'Token revogado. O Hub deixa de acessar os dados na hora.'
}

export async function marcarAlertaAtendimentoVisto(id: string): Promise<string> {
  const user = await getCurrentDbUser()
  if (!user) return 'Sem permissão.'
  const a = await prisma.alertaAtendimento.findUnique({ where: { id }, select: { propertyId: true, integracao: { select: { userId: true } } } })
  if (!a) return 'Alerta não encontrado.'
  const ok = a.propertyId ? await canManageAgenda(user, a.propertyId) : a.integracao?.userId === user.id
  if (!ok) return 'Sem permissão.'
  await prisma.alertaAtendimento.update({ where: { id }, data: { status: 'VISTO', vistoEm: new Date(), vistoPorId: user.id } })
  refresh()
  return 'Marcado como visto.'
}

const ETAPAS_VALIDAS = ['CONFIRMACAO', 'PRE_CHECKIN', 'CHEGADA', 'MEIO_ESTADIA', 'VESPERA_CHECKOUT', 'POS_CHECKOUT']

export async function alternarEtapaJornada(propertyId: string, etapa: string, ativo: boolean): Promise<string> {
  const user = await getCurrentDbUser()
  if (!user || !(await canManageAgenda(user, propertyId))) return 'Sem permissão para este imóvel.'
  if (!ETAPAS_VALIDAS.includes(etapa)) return 'Etapa inválida.'
  await prisma.jornadaEtapaConfig.upsert({
    where: { propertyId_etapa: { propertyId, etapa } },
    update: { ativo },
    create: { propertyId, etapa, ativo },
  })
  refresh()
  return ativo ? 'Etapa ligada.' : 'Etapa desligada.'
}

/** O anfitrião colou o texto no chat do canal: tira o item da lista */
export async function marcarEnvioManual(bookingId: string, etapa: string): Promise<string> {
  const user = await getCurrentDbUser()
  const envio = await prisma.jornadaEnvio.findUnique({ where: { bookingId_etapa: { bookingId, etapa } }, include: { booking: { select: { propertyId: true } } } })
  if (!user || !envio || !(await canManageAgenda(user, envio.booking.propertyId))) return 'Sem permissão.'
  await prisma.jornadaEnvio.update({ where: { id: envio.id }, data: { status: 'MANUAL' } })
  refresh()
  return 'Marcado como enviado pelo chat do canal.'
}

export async function salvarAvisoLimpeza(propertyId: string, fd: FormData): Promise<string> {
  const user = await getCurrentDbUser()
  if (!user || !(await canManageAgenda(user, propertyId))) return 'Sem permissão para este imóvel.'
  const ativo = fd.get('ativo') === 'on'
  const prestadorId = String(fd.get('prestadorId') ?? '') || null
  if (prestadorId) {
    const v = await prisma.propertyUser.findFirst({ where: { propertyId, userId: prestadorId, role: 'PRESTADOR', active: true } })
    if (!v) return 'Prestador não está vinculado a este imóvel.'
  }
  if (ativo && !prestadorId) return 'Escolha o prestador de limpeza.'
  const dados = { avisoLimpezaAtivo: ativo, prestadorLimpezaId: prestadorId }
  await prisma.imovelWhatsapp.upsert({ where: { propertyId }, update: dados, create: { propertyId, ...dados } })
  refresh()
  return ativo ? 'Aviso de limpeza ligado.' : 'Aviso de limpeza desligado.'
}
