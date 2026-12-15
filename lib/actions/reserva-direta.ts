'use server'

import { refresh } from 'next/cache'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { getCurrentDbUser } from '@/lib/guia-access'
import { canManageAgenda } from '@/lib/agenda-server'
import { confirmarPreReserva, TIPOS_EXTRA } from '@/lib/reserva-direta'

async function autorizado(propertyId: string) {
  const user = await getCurrentDbUser()
  if (!user || !(await canManageAgenda(user, propertyId))) return null
  return user
}

const centavos = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? '').replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN
}

export async function salvarConfigReservaDireta(propertyId: string, fd: FormData): Promise<string> {
  if (!(await autorizado(propertyId))) return 'Sem permissão para este imóvel.'
  const parsed = z
    .object({
      ativa: z.boolean(),
      horas: z.number().int().min(1).max(72),
      pixTipo: z.enum(['', 'cpf', 'cnpj', 'email', 'phone', 'random']),
      pixChave: z.string().trim().max(77),
      pixTitular: z.string().trim().max(25),
      pixCidade: z.string().trim().max(15),
    })
    .safeParse({
      ativa: fd.get('ativa') === 'on',
      horas: Number(fd.get('horas')),
      pixTipo: String(fd.get('pixTipo') ?? ''),
      pixChave: String(fd.get('pixChave') ?? ''),
      pixTitular: String(fd.get('pixTitular') ?? ''),
      pixCidade: String(fd.get('pixCidade') ?? ''),
    })
  if (parsed.success && parsed.data.pixChave && !parsed.data.pixTipo) return 'Escolha o tipo da chave Pix.'
  if (!parsed.success) return 'Confira os campos (prazo de 1 a 72 horas; titular até 25 letras; cidade até 15).'
  const d = parsed.data
  const dados = { reservaDiretaAtiva: d.ativa, preReservaHoras: d.horas, pixTipo: d.pixTipo || null, pixChave: d.pixChave || null, pixTitular: d.pixTitular || null, pixCidade: d.pixCidade || null }
  await prisma.imovelWhatsapp.upsert({ where: { propertyId }, update: dados, create: { propertyId, ...dados } })
  refresh()
  return 'Configuração salva.'
}

export async function salvarExtra(propertyId: string, fd: FormData): Promise<string> {
  if (!(await autorizado(propertyId))) return 'Sem permissão para este imóvel.'
  const tipo = String(fd.get('tipo') ?? '')
  const nome = String(fd.get('nome') ?? '').trim()
  const preco = centavos(fd.get('preco'))
  const partnerId = String(fd.get('partnerId') ?? '') || null
  if (!TIPOS_EXTRA.some((t) => t.value === tipo) || !nome || nome.length > 80 || !Number.isFinite(preco) || preco <= 0) return 'Informe tipo, nome e preço.'
  if (partnerId) {
    const vinculado = await prisma.propertyPartner.findUnique({ where: { propertyId_partnerId: { propertyId, partnerId } } })
    if (!vinculado) return 'Parceiro não está no guia deste imóvel.'
  }
  await prisma.extraImovel.create({
    data: { propertyId, tipo, nome, descricao: String(fd.get('descricao') ?? '').trim().slice(0, 300) || null, precoCentavos: preco, partnerId },
  })
  refresh()
  return 'Extra cadastrado.'
}

export async function alternarExtra(id: string, ativo: boolean): Promise<string> {
  const extra = await prisma.extraImovel.findUnique({ where: { id } })
  if (!extra || !(await autorizado(extra.propertyId))) return 'Sem permissão.'
  await prisma.extraImovel.update({ where: { id }, data: { ativo } })
  refresh()
  return ativo ? 'Extra ativo: o agente pode oferecer.' : 'Extra pausado.'
}

export async function decidirPreReserva(id: string, decisao: 'CONFIRMAR' | 'RECUSAR' | 'PAGA'): Promise<string> {
  const pr = await prisma.preReserva.findUnique({ where: { id } })
  const user = pr ? await autorizado(pr.propertyId) : null
  if (!pr || !user) return 'Sem permissão.'
  if (decisao === 'CONFIRMAR') {
    const r = await confirmarPreReserva(id, user.id)
    refresh()
    return r.ok ? 'Reserva confirmada e lançada na agenda (bloqueia os canais pela exportação do calendário).' : r.motivo
  }
  if (decisao === 'PAGA') {
    if (pr.status !== 'CONFIRMADA') return 'Confirme a reserva antes.'
    await prisma.preReserva.update({ where: { id }, data: { status: 'PAGA' } })
  } else {
    if (pr.status !== 'PENDENTE') return 'Pré-reserva já decidida.'
    await prisma.preReserva.update({ where: { id }, data: { status: 'RECUSADA', decididoEm: new Date() } })
  }
  refresh()
  return decisao === 'PAGA' ? 'Pagamento registrado.' : 'Pré-reserva recusada: as datas foram liberadas.'
}

export async function decidirPedidoExtra(id: string, status: 'CONFIRMADO' | 'RECUSADO' | 'PAGO'): Promise<string> {
  const p = await prisma.pedidoExtra.findUnique({ where: { id } })
  if (!p || !(await autorizado(p.propertyId))) return 'Sem permissão.'
  if (status === 'PAGO' ? p.status !== 'CONFIRMADO' : p.status !== 'PENDENTE') return 'Pedido já decidido.'
  await prisma.pedidoExtra.update({ where: { id }, data: { status, decididoEm: new Date() } })
  refresh()
  return status === 'CONFIRMADO' ? 'Extra confirmado: o agente envia o Pix quando o hóspede falar de novo.' : status === 'PAGO' ? 'Pagamento registrado.' : 'Pedido recusado.'
}
