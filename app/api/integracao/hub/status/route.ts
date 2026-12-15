import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { autenticarHub, erro } from '@/lib/integracao-hub/auth'

const schema = z.object({
  hubTenantId: z.string().trim().max(80).optional(),
  numero: z.string().trim().max(40).nullable().optional(),
  status: z.enum(['CONECTADO', 'DESCONECTADO', 'PENDENTE']),
  propertyIds: z.array(z.string()).max(200).optional(),
})

// POST /api/integracao/hub/status — o Hub informa o status do número conectado (aparece na tela WhatsApp do imóvel)
export async function POST(req: Request) {
  const ctx = await autenticarHub(req)
  if (ctx instanceof NextResponse) return ctx
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return erro(400, parsed.error.issues[0]?.message ?? 'dados_invalidos')
  const d = parsed.data
  const alvo = (d.propertyIds ?? ctx.propertyIds).filter((id) => ctx.propertyIds.includes(id))
  for (const propertyId of alvo) {
    await prisma.imovelWhatsapp.upsert({
      where: { propertyId },
      update: { numeroConectado: d.numero ?? null, statusConexao: d.status, statusAtualizadoEm: new Date() },
      create: { propertyId, numeroConectado: d.numero ?? null, statusConexao: d.status, statusAtualizadoEm: new Date() },
    })
  }
  if (d.hubTenantId) await prisma.integracaoHub.update({ where: { id: ctx.integracaoId }, data: { hubTenantId: d.hubTenantId } })
  return NextResponse.json({ ok: true, imoveis: alvo.length })
}
