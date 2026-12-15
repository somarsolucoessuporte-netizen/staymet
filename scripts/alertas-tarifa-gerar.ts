// Roda a rotina diária dos alertas de tarifa uma vez (mesmo código do cron /api/cron/tarifa-sazonal).
// Uso: npx tsx scripts/alertas-tarifa-gerar.ts
import { gerarAlertasTarifa } from '@/lib/alertas-tarifa'
import { prisma } from '@/lib/prisma'

gerarAlertasTarifa().then((r) => console.log(JSON.stringify(r))).finally(() => prisma.$disconnect())
