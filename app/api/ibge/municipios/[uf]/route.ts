import { NextResponse } from 'next/server'
import { UFS } from '@/lib/ufs'

// Lista oficial de municípios do IBGE por UF (pública, muda raramente): cache em memória + CDN por 30 dias.
const memoria = new Map<string, { id: string; nome: string }[]>()

export async function GET(_req: Request, ctx: { params: Promise<{ uf: string }> }) {
  const uf = (await ctx.params).uf.toUpperCase()
  if (!UFS.some(([sigla]) => sigla === uf)) return NextResponse.json({ error: 'UF inválida' }, { status: 400 })
  let lista = memoria.get(uf)
  if (!lista) {
    const res = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`, {
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    })
    if (!res.ok) return NextResponse.json({ error: 'IBGE indisponível' }, { status: 502 })
    lista = ((await res.json()) as { id: number; nome: string }[]).map((m) => ({ id: String(m.id), nome: m.nome }))
    memoria.set(uf, lista)
  }
  return NextResponse.json(lista, { headers: { 'Cache-Control': 'public, s-maxage=2592000, stale-while-revalidate=86400' } })
}
