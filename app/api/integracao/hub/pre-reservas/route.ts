import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { criarPreReserva, situacaoPorTelefone } from '@/lib/reserva-direta'

export const dynamic = 'force-dynamic'

// GET ?telefone= : pré-reservas e pedidos de extras recentes do hóspede (com dados do Pix quando o dono já confirmou)
export async function GET(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const telefone = new URL(req.url).searchParams.get('telefone') ?? ''
  if (telefone.replace(/\D/g, '').length < 10) return erro(400, 'telefone_invalido')
  return NextResponse.json(await situacaoPorTelefone(await imoveisComAgente(ctx), telefone))
}

// POST: o agente cria a pré-reserva (segura as datas por X horas; o dono confirma no painel)
export async function POST(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const iso = /^\d{4}-\d{2}-\d{2}$/
  const propertyId = typeof b?.propertyId === 'string' ? b.propertyId : ''
  const checkin = typeof b?.checkin === 'string' && iso.test(b.checkin) ? b.checkin : ''
  const checkout = typeof b?.checkout === 'string' && iso.test(b.checkout) ? b.checkout : ''
  const telefone = typeof b?.telefone === 'string' ? b.telefone : ''
  if (!propertyId || !checkin || !checkout || !telefone) return erro(400, 'invalid_body')
  if (!(await imoveisComAgente(ctx)).includes(propertyId)) return erro(403, 'agente_desligado')
  const hospedes = typeof b?.hospedes === 'number' && b.hospedes > 0 && b.hospedes < 100 ? Math.floor(b.hospedes) : null
  const r = await criarPreReserva({
    propertyId,
    checkin,
    checkout,
    telefone,
    hospedes,
    nome: typeof b?.nome === 'string' ? b.nome : null,
    conversaRef: typeof b?.conversaRef === 'string' ? b.conversaRef : null,
  })
  if (!r.ok) return NextResponse.json({ ok: false, motivo: r.motivo })
  // aviso no painel do dono
  await prisma.alertaAtendimento.create({
    data: {
      tipo: 'PRE_RESERVA',
      resumo: `Pré-reserva ${checkin.split('-').reverse().join('/')} a ${checkout.split('-').reverse().join('/')} aguardando sua confirmação.`,
      hospedeNome: typeof b?.nome === 'string' ? b.nome.slice(0, 120) : null,
      hospedeTelefone: telefone.replace(/\D/g, ''),
      propertyId,
      integracaoId: ctx.integracaoId,
    },
  })
  return NextResponse.json({ ok: true, ...r.dados })
}
