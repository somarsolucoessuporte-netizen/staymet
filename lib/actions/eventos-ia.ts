'use server'

import { refresh } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { getCurrentDbUser } from '@/lib/guia-access'
import { listAgendaProperties } from '@/lib/agenda-server'

/** Anfitrião confirma (vira ATIVO e passa a gerar alerta) ou descarta um evento encontrado pela IA no município dele */
export async function revisarEventoIA(id: string, confirmar: boolean): Promise<string> {
  const user = await getCurrentDbUser()
  if (!user) return 'Sem permissão.'
  const ev = await prisma.dataEspecial.findUnique({ where: { id } })
  if (!ev || ev.tipo !== 'EVENTO_IA' || ev.status !== 'PENDENTE_REVISAO') return 'Evento já revisado.'
  const ids = (await listAgendaProperties(user)).map((p) => p.id)
  const permitido = await prisma.property.count({ where: { id: { in: ids }, ibgeCode: ev.codigoIbge } })
  if (!permitido) return 'Sem permissão para este município.'
  // confirma todos os dias do mesmo evento
  await prisma.dataEspecial.updateMany({
    where: { tipo: 'EVENTO_IA', status: 'PENDENTE_REVISAO', nome: ev.nome, uf: ev.uf, codigoIbge: ev.codigoIbge },
    data: { status: confirmar ? 'ATIVO' : 'DESCARTADO' },
  })
  refresh()
  return confirmar ? 'Evento confirmado.' : 'Evento descartado.'
}
