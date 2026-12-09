import { getCurrentDbUser } from '@/lib/guia-access'
import { propertyScope } from '@/lib/occurrence-access'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'

const schema = z.object({
  status: z.enum(['CONFIRMADA', 'EM_ANDAMENTO', 'ENCERRADA', 'CANCELADA']).optional(),
  checkedInById: z.string().optional(),
  checkedOutById: z.string().optional(),
  notes: z.string().optional(),
})

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = await getCurrentDbUser()
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const scope = propertyScope(caller)
  if (!scope) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })

  const reservation = await prisma.reservation.update({
    where: { id, property: scope },
    data: parsed.data,
  })

  return NextResponse.json(reservation)
}
