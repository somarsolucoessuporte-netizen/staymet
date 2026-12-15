import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { addDays, todayISO } from '@/lib/agenda'
import { buscarEventosIA } from '@/lib/eventos-ia/servico'

// IA de eventos (DESLIGADA: EVENTOS_IA_ATIVO=true para ligar). Não há job agendado chamando esta rota.
export const maxDuration = 60

function authorized(header: string | null) {
  const secret = process.env.CRON_SECRET
  if (!secret || !header) return false
  const a = Buffer.from(header)
  const b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(req: Request) {
  if (!authorized(req.headers.get('authorization'))) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }
  const hoje = todayISO()
  return NextResponse.json({ ok: true, ...(await buscarEventosIA(hoje, addDays(hoje, 120))) })
}
