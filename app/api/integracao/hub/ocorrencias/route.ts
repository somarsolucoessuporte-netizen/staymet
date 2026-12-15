import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { OPERATIONAL_CATEGORY_VALUES } from '@/lib/occurrences'

const schema = z.object({
  propertyId: z.string().min(1),
  titulo: z.string().trim().min(3).max(140),
  descricao: z.string().trim().min(3).max(4000),
  categoria: z.enum(OPERATIONAL_CATEGORY_VALUES).default('OPERACIONAL'),
  prioridade: z.enum(['BAIXA', 'MEDIA', 'ALTA', 'URGENTE']).default('MEDIA'),
  origem: z.enum(['HOSPEDE', 'PRESTADOR']).default('HOSPEDE'),
  nome: z.string().trim().max(120).optional(),
  telefone: z.string().trim().max(40).optional(),
  fotos: z.array(z.string().url().max(1000)).max(10).default([]),
})

// POST /api/integracao/hub/ocorrencias — relato do hóspede ou prestador pelo WhatsApp vira ocorrência
export async function POST(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return erro(400, parsed.error.issues[0]?.message ?? 'dados_invalidos')
  const d = parsed.data
  if (!(await imoveisComAgente(ctx)).includes(d.propertyId)) return erro(403, 'agente_desligado_ou_sem_acesso')
  const label = d.origem === 'PRESTADOR' ? 'Prestador' : 'Hóspede'
  const occ = await prisma.$transaction(async (tx) => {
    const o = await tx.occurrence.create({
      data: {
        propertyId: d.propertyId, title: d.titulo, description: d.descricao, category: d.categoria, priority: d.prioridade,
        source: d.origem, status: 'ABERTA', photos: d.fotos, reporterName: d.nome ?? null,
        reporterContact: d.telefone ? `WhatsApp ${d.telefone}` : 'WhatsApp',
      },
      select: { id: true },
    })
    await tx.occurrenceEvent.create({
      data: { occurrenceId: o.id, type: 'CRIADA', toValue: 'Aberta', message: 'Recebida pelo WhatsApp', actorLabel: `${label} via WhatsApp${d.nome ? ` – ${d.nome}` : ''}` },
    })
    return o
  })
  return NextResponse.json({ ok: true, id: occ.id }, { status: 201 })
}
