// Grava no banco os feriados nacionais (BrasilAPI) e o catálogo real do CE para os anos informados.
// Uso: npx tsx scripts/datas-especiais-garantir.ts 2026 2027   (idempotente; nunca altera linhas existentes)
import { garantirAno } from '@/lib/datas-especiais/server'
import { prisma } from '@/lib/prisma'

async function main() {
  const anos = process.argv.slice(2).map(Number).filter((n) => n >= 2000 && n <= 2100)
  for (const ano of anos) console.log(JSON.stringify(await garantirAno(ano)))
}
main().finally(() => prisma.$disconnect())
