import { getCurrentDbUser } from '@/lib/guia-access'
import { propertyScope } from '@/lib/occurrence-access'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'

const schema = z.object({
  type: z.enum(['ENTRADA', 'SAIDA']),
  propertyId: z.string(),
  reservationId: z.string(),
  checklist: z.array(z.object({ item: z.string(), ok: z.boolean(), note: z.string().optional() })),
  notes: z.string().optional(),
  photos: z.array(z.string()).optional(),
  signedByGuest: z.boolean().optional(),
})

export async function POST(request: NextRequest) {
  const caller = await getCurrentDbUser()
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const scope = propertyScope(caller)
  if (!scope) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })
  const reservation = await prisma.reservation.findFirst({
    where: { id: parsed.data.reservationId, property: scope }, select: { propertyId: true },
  })
  if (!reservation || (parsed.data.propertyId && parsed.data.propertyId !== reservation.propertyId)) return NextResponse.json({ error: 'Sem acesso ao imóvel' }, { status: 403 })

  const inspection = await prisma.inspection.create({
    data: {
      ...parsed.data,
      propertyId: reservation.propertyId,
      photos: parsed.data.photos ?? [],
      signedByGuest: parsed.data.signedByGuest ?? false,
    },
  })

  return NextResponse.json(inspection, { status: 201 })
}
