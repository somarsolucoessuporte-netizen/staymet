import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { reservaAtivaPorTelefone } from '@/lib/integracao-hub/dados'

export const dynamic = 'force-dynamic'

type Pessoa = { nome: string; documentoTipo: string | null; documentoNumero: string | null; nascimento: string | null; nacionalidade: string | null }
const txt = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

// POST: dados do pré-check-in enviados pelo hóspede (horário de chegada, placa, pessoas, acompanhantes) — salvos na reserva.
// Campos dos acompanhantes preparados para a FNRH. Não sobrescreve pessoa já registrada com o mesmo nome.
export async function POST(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const telefone = txt(b?.telefone, 30)
  if (!telefone) return erro(400, 'invalid_body')
  const reserva = await reservaAtivaPorTelefone(await imoveisComAgente(ctx), telefone)
  if (!reserva) return NextResponse.json({ ok: false, motivo: 'sem_reserva' })
  const atual = await prisma.booking.findUnique({ where: { id: reserva.id }, select: { acompanhantes: true } })
  const lista = (Array.isArray(atual?.acompanhantes) ? atual!.acompanhantes : []) as Pessoa[]
  const p = b?.pessoa as Record<string, unknown> | undefined
  const nome = txt(p?.nome, 120)
  if (nome && !lista.some((x) => x.nome.toLowerCase() === nome.toLowerCase()) && lista.length < 30) {
    const nasc = txt(p?.nascimento, 10)
    lista.push({
      nome,
      documentoTipo: txt(p?.documentoTipo, 30),
      documentoNumero: txt(p?.documentoNumero, 40),
      nascimento: nasc && /^\d{4}-\d{2}-\d{2}$/.test(nasc) ? nasc : null,
      nacionalidade: txt(p?.nacionalidade, 60),
    })
  }
  const chegada = txt(b?.horarioChegada, 5)
  const pessoas = typeof b?.pessoas === 'number' && b.pessoas > 0 && b.pessoas < 100 ? Math.floor(b.pessoas) : null
  await prisma.booking.update({
    where: { id: reserva.id },
    data: {
      acompanhantes: lista,
      fichaAtualizadaEm: new Date(),
      ...(chegada && /^\d{1,2}:\d{2}$/.test(chegada) ? { horarioChegada: chegada } : {}),
      ...(txt(b?.placa, 10) ? { placaVeiculo: txt(b?.placa, 10)!.toUpperCase() } : {}),
      ...(pessoas ? { guestsCount: pessoas } : {}),
    },
  })
  return NextResponse.json({ ok: true, pessoasRegistradas: lista.length })
}
