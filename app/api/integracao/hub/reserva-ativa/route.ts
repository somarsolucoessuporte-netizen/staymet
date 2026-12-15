import { NextResponse } from 'next/server'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { reservaAtivaPorTelefone } from '@/lib/integracao-hub/dados'
import { digitos } from '@/lib/telefone'

// GET /api/integracao/hub/reserva-ativa?telefone=5588999990000 — reserva do hóspede (só imóveis com agente ligado)
export async function GET(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const telefone = new URL(req.url).searchParams.get('telefone') ?? ''
  if (digitos(telefone).length < 8) return erro(400, 'telefone_invalido')
  const reserva = await reservaAtivaPorTelefone(await imoveisComAgente(ctx), telefone)
  return NextResponse.json({ reserva })
}
