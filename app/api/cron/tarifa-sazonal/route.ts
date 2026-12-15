import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { gerarAlertasTarifa } from '@/lib/alertas-tarifa'

// Chamado 1x por dia pelo pg_cron do Supabase (pg_net) com Authorization: Bearer {CRON_SECRET} — mesmo padrão do ical-sync.
// Desligar: TARIFA_SAZONAL_DESLIGADO=1 na Vercel (a rota responde sem fazer nada).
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
  if (process.env.TARIFA_SAZONAL_DESLIGADO === '1') return NextResponse.json({ ok: true, desligado: true })
  const r = await gerarAlertasTarifa()
  return NextResponse.json({ ok: true, ...r })
}
