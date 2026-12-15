import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { criarPedidoExtra } from '@/lib/reserva-direta'

export const dynamic = 'force-dynamic'

// POST: hóspede pediu um extra cadastrado (o dono confirma no painel e cobra por Pix)
export async function POST(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const propertyId = typeof b?.propertyId === 'string' ? b.propertyId : ''
  const extraId = typeof b?.extraId === 'string' ? b.extraId : ''
  const telefone = typeof b?.telefone === 'string' ? b.telefone : ''
  if (!propertyId || !extraId || !telefone) return erro(400, 'invalid_body')
  if (!(await imoveisComAgente(ctx)).includes(propertyId)) return erro(403, 'agente_desligado')
  const r = await criarPedidoExtra({
    propertyId,
    extraId,
    telefone,
    nome: typeof b?.nome === 'string' ? b.nome : null,
    observacao: typeof b?.observacao === 'string' ? b.observacao : null,
  })
  if (!r.ok) return NextResponse.json({ ok: false, motivo: r.motivo })
  await prisma.alertaAtendimento.create({
    data: {
      tipo: 'PEDIDO_EXTRA',
      resumo: `Pedido de extra: ${r.dados.extra}. Confirme para cobrar por Pix.`,
      hospedeNome: typeof b?.nome === 'string' ? b.nome.slice(0, 120) : null,
      hospedeTelefone: telefone.replace(/\D/g, ''),
      propertyId,
      integracaoId: ctx.integracaoId,
    },
  })
  return NextResponse.json({ ok: true, ...r.dados })
}
