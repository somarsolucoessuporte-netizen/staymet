import { getCurrentDbUser } from '@/lib/guia-access'
import { propertyScope } from '@/lib/occurrence-access'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'

const schema = z.object({
  title: z.string().min(2),
  description: z.string().optional(),
  type: z.enum(['LIMPEZA', 'MANUTENCAO', 'VISTORIA_ENTRADA', 'VISTORIA_SAIDA', 'OUTRO']),
  propertyId: z.string(),
  reservationId: z.string().optional(),
  assigneeId: z.string().optional(),
  scheduledFor: z.string().datetime().optional(),
  notes: z.string().optional(),
})

export async function GET(request: NextRequest) {
  const caller = await getCurrentDbUser()
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const scope = propertyScope(caller)
  if (!scope) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })

  const { searchParams } = new URL(request.url)
  const propertyId = searchParams.get('propertyId')
  const status = searchParams.get('status')
  const assigneeId = searchParams.get('assigneeId')

  const tasks = await prisma.task.findMany({
    where: {
      property: scope,
      ...(propertyId ? { propertyId } : {}),
      ...(status ? { status: status as 'PENDENTE' | 'EM_ANDAMENTO' | 'CONCLUIDA' | 'CANCELADA' } : {}),
      ...(assigneeId ? { assigneeId } : {}),
      ...(caller.role === 'PRESTADOR' ? { assigneeId: caller.id } : {}),
    },
    include: {
      property: { select: { name: true } },
      assignee: { select: { name: true } },
    },
    orderBy: { scheduledFor: 'asc' },
    take: 100,
  })

  return NextResponse.json(tasks)
}

export async function POST(request: NextRequest) {
  const caller = await getCurrentDbUser()
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const scope = propertyScope(caller)
  if (!scope) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })
  const { propertyId } = parsed.data
  if (!await prisma.property.count({ where: { id: propertyId, ...scope } })) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })
  if (parsed.data.reservationId && !await prisma.reservation.count({ where: { id: parsed.data.reservationId, propertyId } })) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })
  if (caller?.role === 'ANFITRIAO' && parsed.data.assigneeId && parsed.data.assigneeId !== caller.id &&
      !await prisma.propertyUser.count({ where: { propertyId, userId: parsed.data.assigneeId, active: true } })) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })

  const task = await prisma.task.create({
    data: {
      ...parsed.data,
      creatorId: caller.id,
      scheduledFor: parsed.data.scheduledFor ? new Date(parsed.data.scheduledFor) : undefined,
    },
  })

  return NextResponse.json(task, { status: 201 })
}
