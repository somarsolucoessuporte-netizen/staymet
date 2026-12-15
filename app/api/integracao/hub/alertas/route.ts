import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { autenticarHub, erro } from '@/lib/integracao-hub/auth'

const schema = z.object({
  propertyId: z.string().min(1).optional(),
  tipo: z.enum(['HANDOFF', 'RECLAMACAO', 'INSATISFACAO']),
  resumo: z.string().trim().min(3).max(2000),
  nome: z.string().trim().max(120).optional(),
  telefone: z.string().trim().max(40).optional(),
  conversaRef: z.string().trim().max(200).optional(),
})

// POST /api/integracao/hub/alertas — o agente passou para o dono (não soube, reclamação ou insatisfação): alerta no painel
export async function POST(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return erro(400, parsed.error.issues[0]?.message ?? 'dados_invalidos')
  const d = parsed.data
  if (d.propertyId && !ctx.propertyIds.includes(d.propertyId)) return erro(403, 'sem_acesso')
  const a = await prisma.alertaAtendimento.create({
    data: {
      propertyId: d.propertyId ?? null, integracaoId: ctx.integracaoId, tipo: d.tipo, resumo: d.resumo,
      hospedeNome: d.nome ?? null, hospedeTelefone: d.telefone ?? null, conversaRef: d.conversaRef ?? null,
    },
    select: { id: true },
  })
  return NextResponse.json({ ok: true, id: a.id }, { status: 201 })
}
