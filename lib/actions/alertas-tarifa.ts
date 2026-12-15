'use server'

import { refresh } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { getCurrentDbUser } from '@/lib/guia-access'
import { canManageAgenda } from '@/lib/agenda-server'
import { aplicarSugestao, ignorarAlerta } from '@/lib/alertas-tarifa'

async function autorizar(alertaId: string) {
  const user = await getCurrentDbUser()
  if (!user) return null
  const a = await prisma.alertaTarifa.findUnique({ where: { id: alertaId }, select: { propertyId: true } })
  if (!a || !(await canManageAgenda(user, a.propertyId))) return null
  return user
}

export async function aplicarSugestaoAction(alertaId: string): Promise<{ ok: boolean; message: string }> {
  const user = await autorizar(alertaId)
  if (!user) return { ok: false, message: 'Sem permissão para este imóvel.' }
  const r = await aplicarSugestao(alertaId, user.id)
  if (!r.ok) return { ok: false, message: r.error }
  refresh()
  return { ok: true, message: `Sugestão aplicada em ${r.noites} noite(s). Vale no Anfitrião Manage e nas reservas diretas.` }
}

export async function ignorarAlertaAction(alertaId: string): Promise<{ ok: boolean; message: string }> {
  const user = await autorizar(alertaId)
  if (!user) return { ok: false, message: 'Sem permissão para este imóvel.' }
  await ignorarAlerta(alertaId, user.id)
  refresh()
  return { ok: true, message: 'Alerta ignorado.' }
}
