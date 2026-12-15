import { NextResponse } from 'next/server'
import { autenticarHub, erro, imoveisComAgente } from '@/lib/integracao-hub/auth'
import { dadosImovel } from '@/lib/integracao-hub/dados'

// GET /api/integracao/hub/imoveis/:id — dados do imóvel e do guia (só imóvel com agente ligado)
export async function GET(req: Request, ctx2: { params: Promise<{ id: string }> }) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const { id } = await ctx2.params
  if (!(await imoveisComAgente(ctx)).includes(id)) return erro(403, 'agente_desligado_ou_sem_acesso')
  const dados = await dadosImovel(id)
  return dados ? NextResponse.json(dados) : erro(404, 'nao_encontrado')
}
