import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { REVIEW_TOPIC, SUGGESTION_CATEGORY, SUGGESTION_TITLE_PREFIX } from '@/lib/occurrences'

const schema = z.object({
  propertyId: z.string().min(1),
  texto: z.string().trim().min(2).max(4000),
  nota: z.number().int().min(1).max(5).optional(),
  nome: z.string().trim().max(120).optional(),
  telefone: z.string().trim().max(40).optional(),
})

// POST /api/integracao/hub/sugestoes — sugestão ou avaliação (nota 1–5) do hóspede pelo WhatsApp (caixinha de sugestões)
export async function POST(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return erro(400, parsed.error.issues[0]?.message ?? 'dados_invalidos')
  const d = parsed.data
  if (!(await imoveisComAgente(ctx)).includes(d.propertyId)) return erro(403, 'agente_desligado_ou_sem_acesso')
  const titulo = d.nota
    ? `${SUGGESTION_TITLE_PREFIX}${REVIEW_TOPIC} ${'★'.repeat(d.nota)}${'☆'.repeat(5 - d.nota)} (${d.nota}/5)`
    : `${SUGGESTION_TITLE_PREFIX}WhatsApp`
  const occ = await prisma.$transaction(async (tx) => {
    const o = await tx.occurrence.create({
      data: {
        propertyId: d.propertyId, title: titulo, description: d.texto, category: SUGGESTION_CATEGORY, source: 'HOSPEDE',
        priority: d.nota && d.nota <= 2 ? 'MEDIA' : 'BAIXA', status: 'ABERTA', reporterName: d.nome ?? null,
        reporterContact: d.telefone ? `WhatsApp ${d.telefone}` : 'WhatsApp',
      },
      select: { id: true },
    })
    await tx.occurrenceEvent.create({
      data: { occurrenceId: o.id, type: 'CRIADA', toValue: 'Nova', message: d.nota ? `${REVIEW_TOPIC} ${d.nota}/5` : 'WhatsApp', actorLabel: `Hóspede via WhatsApp${d.nome ? ` – ${d.nome}` : ''}` },
    })
    return o
  })
  return NextResponse.json({ ok: true, id: occ.id }, { status: 201 })
}
