// Autenticação das rotas /api/integracao/hub/*: Authorization: Bearer <token da conta> (gerado na tela WhatsApp).
import { createHash, randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { listAgendaProperties } from '@/lib/agenda-server'

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')

export function novoToken() {
  const token = `amh_${randomBytes(32).toString('base64url')}`
  return { token, hash: hashToken(token), prefixo: token.slice(0, 10) }
}

export type ContextoHub = {
  integracaoId: string
  userId: string
  /** todos os imóveis que a conta gerencia */
  propertyIds: string[]
}

// Limite simples por token (por instância): 120 req/min
const hits = new Map<string, { start: number; count: number }>()
function limitado(chave: string) {
  const agora = Date.now()
  const h = hits.get(chave)
  if (!h || agora - h.start > 60_000) {
    hits.set(chave, { start: agora, count: 1 })
    return false
  }
  return ++h.count > 120
}

export async function autenticarHub(req: Request): Promise<ContextoHub | NextResponse> {
  const header = req.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token.startsWith('amh_') || token.length < 20) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const hash = hashToken(token)
  if (limitado(hash)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 })
  const integ = await prisma.integracaoHub.findUnique({ where: { tokenHash: hash }, include: { user: true } })
  if (!integ || !integ.ativo || integ.revogadoEm) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const props = await listAgendaProperties(integ.user)
  // marca o uso no máximo 1x por minuto
  if (!integ.ultimoUsoEm || Date.now() - integ.ultimoUsoEm.getTime() > 60_000) {
    await prisma.integracaoHub.update({ where: { id: integ.id }, data: { ultimoUsoEm: new Date() } }).catch(() => null)
  }
  return { integracaoId: integ.id, userId: integ.userId, propertyIds: props.map((p) => p.id) }
}

/** Imóveis da conta com o agente ligado (o agente só pode usar estes) */
export async function imoveisComAgente(ctx: ContextoHub) {
  const rows = await prisma.imovelWhatsapp.findMany({
    where: { propertyId: { in: ctx.propertyIds }, agenteAtivo: true },
    select: { propertyId: true },
  })
  return rows.map((r) => r.propertyId)
}

export const erro = (status: number, error: string) => NextResponse.json({ error }, { status })
