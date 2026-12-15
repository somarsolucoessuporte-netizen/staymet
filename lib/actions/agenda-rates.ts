'use server'

import { refresh } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { getCurrentDbUser } from '@/lib/guia-access'
import { canManageAgenda } from '@/lib/agenda-server'
import { isISODate, nightsBetween } from '@/lib/agenda'
import { rateChannels } from '@/lib/agenda-rates'
import { getChannelRateAdapter } from '@/lib/channel-rates/adapter'
import { addDays } from '@/lib/agenda'

function decimal(form: FormData, field: string, min: number, max: number) {
  const raw = String(form.get(field) ?? '').trim().replace(',', '.')
  const value = Number(raw)
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw) || value < min || value > max) {
    throw new Error('Confira os valores informados.')
  }
  return value
}

export async function saveAgendaRates(propertyId: string, form: FormData) {
  const user = await getCurrentDbUser()
  if (!user || !(await canManageAgenda(user, propertyId))) return 'Sem permissão para este imóvel.'
  try {
    if (form.get('operation') === 'plan') {
      const cents = Math.round(decimal(form, 'base', 0.01, 1000000) * 100)
      const adjustments = Object.fromEntries(rateChannels.map(channel =>
        [channel, decimal(form, channel, -99.99, 1000)]))
      await prisma.$executeRaw`INSERT INTO "AgendaRatePlan" ("propertyId", "baseCents", adjustments)
        VALUES (${propertyId}, ${cents}, ${JSON.stringify(adjustments)}::jsonb)
        ON CONFLICT ("propertyId") DO UPDATE SET "baseCents" = EXCLUDED."baseCents", adjustments = EXCLUDED.adjustments`
    } else {
      const start = String(form.get('start'))
      const end = String(form.get('end'))
      if (!isISODate(start) || !isISODate(end) || end < start || nightsBetween(start, end) >= 366) {
        return 'Escolha um período de até 366 noites.'
      }
      if (form.get('operation') === 'reset') {
        await prisma.$executeRaw`DELETE FROM "AgendaNightRate" WHERE "propertyId" = ${propertyId}
          AND night BETWEEN ${start}::date AND ${end}::date`
      } else if (form.get('operation') === 'period') {
        const cents = Math.round(decimal(form, 'price', 0.01, 1000000) * 100)
        await prisma.$executeRaw`INSERT INTO "AgendaNightRate" ("propertyId", night, cents, origem, "updatedAt")
          SELECT ${propertyId}, ${start}::date + offset_day, ${cents}, 'MANUAL', now()
          FROM generate_series(0, ${end}::date - ${start}::date) AS offset_day
          ON CONFLICT ("propertyId", night) DO UPDATE SET cents = EXCLUDED.cents, origem = 'MANUAL', "updatedAt" = now()`
        // Canais: hoje NoOp (ver lib/channel-rates/adapter.ts). Falha aqui nunca desfaz a tarifa local.
        const datas: string[] = []
        for (let d = start; d <= end; d = addDays(d, 1)) datas.push(d)
        await getChannelRateAdapter().pushRates(propertyId, datas, datas.map(() => cents)).catch(() => null)
      } else return 'Operação inválida.'
    }
  } catch (error) {
    return error instanceof Error && error.message === 'Confira os valores informados.'
      ? error.message : 'Falha ao salvar a tarifa. Tente novamente.'
  }
  refresh()
  return 'Tarifas salvas.'
}
