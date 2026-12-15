'use server'

import { refresh } from 'next/cache'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { getCurrentDbUser } from '@/lib/guia-access'
import { addDays, isoToDate, nightsBetween } from '@/lib/agenda'
import { UFS } from '@/lib/ufs'
import { CATEGORIAS } from '@/lib/datas-especiais/calendario'
import { garantirAno } from '@/lib/datas-especiais/server'

const MANAGER_ROLES = ['ADMINISTRADOR', 'GESTOR']

async function assertManager() {
  const user = await getCurrentDbUser()
  if (!user || !MANAGER_ROLES.includes(user.role)) throw new Error('Sem permissão.')
  return user
}

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.')
const schema = z.object({
  inicio: iso,
  fim: iso,
  nome: z.string().trim().min(2, 'Informe o nome.').max(120),
  tipo: z.enum(['NACIONAL', 'ESTADUAL', 'MUNICIPAL', 'EVENTO_FIXO']),
  state: z.string().trim().optional().default(''),
  ibgeCode: z.string().trim().optional().default(''),
  categoria: z.enum(CATEGORIAS).exclude(['FERIADO_PROLONGADO']),
  percentual: z.string().trim().optional().default(''),
  fonte: z.string().trim().min(3, 'Informe a fonte (lei, site oficial, organizador).').max(300),
  link: z.string().trim().max(500).optional().default(''),
  recorrente: z.string().optional(),
})

export async function criarDataEspecial(form: FormData): Promise<string> {
  try {
    await assertManager()
    const parsed = schema.safeParse(Object.fromEntries(form))
    if (!parsed.success) return parsed.error.issues[0]?.message ?? 'Dados inválidos.'
    const d = parsed.data
    if (d.fim < d.inicio || nightsBetween(d.inicio, d.fim) > 31) return 'Período inválido (até 31 dias).'
    const uf = d.tipo === 'NACIONAL' ? '' : d.state.toUpperCase()
    if (d.tipo !== 'NACIONAL' && !UFS.some(([s]) => s === uf)) return 'Escolha a UF.'
    const codigoIbge = d.tipo === 'MUNICIPAL' || (d.tipo === 'EVENTO_FIXO' && d.ibgeCode) ? d.ibgeCode : ''
    if (d.tipo === 'MUNICIPAL' && !/^\d{7}$/.test(codigoIbge)) return 'Escolha o município na lista do IBGE.'
    if (d.link && !/^https?:\/\//i.test(d.link)) return 'O link precisa começar com http(s)://'
    const pct = d.percentual ? Number(d.percentual.replace(',', '.')) : null
    if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 500)) return 'Percentual entre 0 e 500.'

    for (let dia = d.inicio; dia <= d.fim; dia = addDays(dia, 1)) {
      await prisma.dataEspecial.upsert({
        where: { data_nome_uf_codigoIbge: { data: isoToDate(dia), nome: d.nome, uf, codigoIbge } },
        update: { status: 'ATIVO' },
        create: {
          data: isoToDate(dia), nome: d.nome, tipo: d.tipo, uf, codigoIbge, categoria: d.categoria,
          multiplicadorSugerido: pct, ano: Number(dia.slice(0, 4)), fonte: d.fonte, link: d.link || null,
          recorrente: d.recorrente === 'on',
        },
      })
    }
  } catch (e) {
    return e instanceof Error ? e.message : 'Falha ao salvar.'
  }
  refresh()
  return 'Data salva.'
}

/** Liga/desliga uma data (nada é apagado; o anfitrião deixa de ver o alerta dela) */
export async function alternarDataEspecial(id: string, ativo: boolean) {
  await assertManager()
  await prisma.dataEspecial.update({ where: { id }, data: { status: ativo ? 'ATIVO' : 'DESCARTADO' } })
  refresh()
}

export async function importarAno(ano: number): Promise<string> {
  try {
    await assertManager()
    if (!Number.isInteger(ano) || ano < 2020 || ano > 2100) return 'Ano inválido.'
    const r = await garantirAno(ano)
    refresh()
    return r.erroBrasilApi
      ? `Catálogo aplicado; BrasilAPI indisponível (${r.erroBrasilApi}). Tente de novo mais tarde.`
      : `Ano ${ano}: ${r.nacionais} feriados nacionais importados, ${r.catalogo} datas do catálogo conferidas.`
  } catch (e) {
    return e instanceof Error ? e.message : 'Falha ao importar.'
  }
}

export async function salvarPercentuais(form: FormData): Promise<string> {
  try {
    await assertManager()
    for (const chave of CATEGORIAS) {
      const raw = String(form.get(chave) ?? '').replace(',', '.')
      const v = Number(raw)
      if (!raw || !Number.isFinite(v) || v < 0 || v > 500) return 'Percentuais entre 0 e 500.'
      await prisma.multiplicadorSazonal.update({ where: { chave }, data: { percentual: v } })
    }
  } catch (e) {
    return e instanceof Error ? e.message : 'Falha ao salvar.'
  }
  refresh()
  return 'Percentuais salvos.'
}
