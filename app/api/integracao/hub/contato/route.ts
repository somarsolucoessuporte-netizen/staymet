import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { mesmoTelefone } from '@/lib/telefone'

export const dynamic = 'force-dynamic'

// GET ?telefone= : o número é de um PRESTADOR vinculado a imóveis com agente ligado? (senão o agente trata como hóspede)
export async function GET(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const telefone = new URL(req.url).searchParams.get('telefone') ?? ''
  if (telefone.replace(/\D/g, '').length < 10) return erro(400, 'telefone_invalido')
  const ids = await imoveisComAgente(ctx)
  const vinculos = await prisma.propertyUser.findMany({
    where: { propertyId: { in: ids }, role: 'PRESTADOR', active: true, user: { phone: { not: null } } },
    include: { user: { select: { id: true, name: true, phone: true } } },
  })
  const meus = vinculos.filter((v) => mesmoTelefone(v.user.phone, telefone))
  if (meus.length === 0) return NextResponse.json({ tipo: 'HOSPEDE' })
  return NextResponse.json({ tipo: 'PRESTADOR', nome: meus[0].user.name, propertyIds: [...new Set(meus.map((v) => v.propertyId))] })
}
