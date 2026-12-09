import { getCurrentDbUser } from '@/lib/guia-access'
import { propertyScope } from '@/lib/occurrence-access'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'

const schema = z.object({
  reservationId: z.string(),
  type: z.enum(['LIMPEZA', 'MANUTENCAO', 'INFORMACAO', 'REPOSICAO', 'SUPORTE', 'OUTRO']),
  message: z.string().min(1),
  guestId: z.string().optional(),
  magicToken: z.string().optional(),
})

export async function POST(request: NextRequest) {
  const body = await request.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  if (parsed.data.magicToken) {
    const valid = await prisma.magicLink.count({ where: {
      token: parsed.data.magicToken, type: 'HOSPEDE', reservationId: parsed.data.reservationId,
      active: true, revokedAt: null, expiresAt: { gt: new Date() },
    } })
    if (!valid) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })
  } else {
    const caller = await getCurrentDbUser()
    const scope = caller && propertyScope(caller)
    if (!scope || !await prisma.reservation.count({ where: { id: parsed.data.reservationId, property: scope } })) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })
  }
  const guestRequest = await prisma.guestRequest.create({
    data: parsed.data,
  })

  return NextResponse.json(guestRequest, { status: 201 })
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const reservationId = searchParams.get('reservationId')
  if (!reservationId) return NextResponse.json({ error: 'reservationId required' }, { status: 400 })

  const caller = await getCurrentDbUser()
  const scope = caller && propertyScope(caller)
  if (!scope) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })

  const requests = await prisma.guestRequest.findMany({
    where: { reservationId, reservation: { property: scope } },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json(requests)
}
