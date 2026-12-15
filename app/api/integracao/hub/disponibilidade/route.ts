import { NextResponse } from 'next/server'
import { isISODate } from '@/lib/agenda'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { disponibilidade } from '@/lib/integracao-hub/dados'

// GET /api/integracao/hub/disponibilidade?propertyId=..&checkin=2027-01-10&checkout=2027-01-13
export async function GET(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const q = new URL(req.url).searchParams
  const propertyId = q.get('propertyId') ?? ''
  const checkin = q.get('checkin') ?? ''
  const checkout = q.get('checkout') ?? ''
  if (!isISODate(checkin) || !isISODate(checkout)) return erro(400, 'datas_invalidas')
  if (!(await imoveisComAgente(ctx)).includes(propertyId)) return erro(403, 'agente_desligado_ou_sem_acesso')
  const r = await disponibilidade(propertyId, checkin, checkout)
  return 'erro' in r && r.erro ? erro(400, r.erro) : NextResponse.json(r)
}
