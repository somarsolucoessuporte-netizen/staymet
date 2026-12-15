import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { ETAPAS_REGISTRAVEIS, idiomaPorTelefone, pendentesJornada, pendentesLimpeza } from '@/lib/jornada'

export const dynamic = 'force-dynamic'

// GET: mensagens da jornada que vencem hoje (etapas ligadas, imóveis com agente ligado), com o modelo e as variáveis.
// O Hub envia SÓ por modelo APROVADO pela Meta e registra o resultado no POST. Sem telefone: o Hub registra SEM_TELEFONE
// e o anfitrião recebe na tela WhatsApp o texto com link wa.me para colar no chat do canal.
export async function GET(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const ids = await imoveisComAgente(ctx)
  const pendentes = [...(await pendentesJornada(ids)), ...(await pendentesLimpeza(ids))]
  const modelos = await prisma.modeloMensagem.findMany()
  return NextResponse.json(
    pendentes.map((p) => {
      const idioma = p.etapa === 'AVISO_LIMPEZA' ? 'pt_BR' : idiomaPorTelefone(p.telefone)
      const m = modelos.find((x) => x.etapa === p.etapa && x.idioma === idioma) ?? modelos.find((x) => x.etapa === p.etapa && x.idioma === 'pt_BR')
      const vars = (m?.variaveis as string[] | undefined) ?? []
      return {
        bookingId: p.bookingId,
        propertyId: p.propertyId,
        etapa: p.etapa,
        telefone: p.telefone,
        origem: p.origem,
        modelo: m ? { nome: m.nomeMeta, idioma: m.idioma, status: m.status, parametros: vars.map((v) => p.variaveis[v] ?? '') } : null,
      }
    }),
  )
}

// POST: registra o resultado de uma etapa (idempotente por reserva + etapa)
export async function POST(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const b = (await req.json().catch(() => null)) as { bookingId?: string; etapa?: string; status?: string; detalhe?: string } | null
  const status = ['ENVIADO', 'SEM_TELEFONE', 'FALHOU'].includes(b?.status ?? '') ? b!.status! : null
  if (!b?.bookingId || !ETAPAS_REGISTRAVEIS.includes(b.etapa ?? '') || !status) return erro(400, 'invalid_body')
  const ids = await imoveisComAgente(ctx)
  const booking = await prisma.booking.findFirst({ where: { id: b.bookingId, propertyId: { in: ids } }, select: { id: true } })
  if (!booking) return erro(404, 'not_found')
  const detalhe = b.detalhe?.slice(0, 500) ?? null
  await prisma.jornadaEnvio.upsert({
    where: { bookingId_etapa: { bookingId: booking.id, etapa: b.etapa! } },
    update: { status, detalhe },
    create: { bookingId: booking.id, etapa: b.etapa!, status, detalhe },
  })
  return NextResponse.json({ ok: true })
}
