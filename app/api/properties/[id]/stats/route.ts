import { getCurrentDbUser } from '@/lib/guia-access'
import { propertyScope } from '@/lib/occurrence-access'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = await getCurrentDbUser()
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params

  const scope = propertyScope(caller)
  if (!scope) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })
  if (!await prisma.property.count({ where: { id, ...scope } })) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })

  const [activeReservations, pendingTasks, openOccurrences] = await Promise.all([
    prisma.reservation.count({
      where: { propertyId: id, status: { in: ['CONFIRMADA', 'EM_ANDAMENTO'] } },
    }),
    prisma.task.count({
      where: { propertyId: id, status: { in: ['PENDENTE', 'EM_ANDAMENTO'] } },
    }),
    prisma.occurrence.count({
      where: { propertyId: id, status: { in: ['ABERTA', 'EM_ANDAMENTO'] } },
    }),
  ])

  return NextResponse.json({ activeReservations, pendingTasks, openOccurrences })
}
