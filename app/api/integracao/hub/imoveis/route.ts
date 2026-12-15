import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autenticarHub } from '@/lib/integracao-hub/auth'

// GET /api/integracao/hub/imoveis — imóveis da conta, com o estado do agente (o Hub só atende os com agenteAtivo)
export async function GET(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const rows = await prisma.property.findMany({
    where: { id: { in: ctx.propertyIds } },
    select: { id: true, name: true, city: true, state: true, whatsapp: { select: { agenteAtivo: true } } },
    orderBy: { name: 'asc' },
  })
  return NextResponse.json(rows.map((p) => ({ id: p.id, nome: p.name, cidade: p.city, uf: p.state, agenteAtivo: p.whatsapp?.agenteAtivo ?? false })))
}
