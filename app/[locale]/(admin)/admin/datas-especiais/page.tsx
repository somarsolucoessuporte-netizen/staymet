import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { prisma } from '@/lib/prisma'
import { addDays, dateToISO, isoToDate, todayISO } from '@/lib/agenda'
import { UFS } from '@/lib/ufs'
import { carregarPercentuais, noitesEspeciaisDoImovel } from '@/lib/datas-especiais/server'
import { IBGE } from '@/lib/datas-especiais/catalogo'
import { AlternarDataButton, ImportarAnoButton, NovaDataForm, PercentuaisForm } from '@/components/admin/DatasEspeciaisForms'

const TIPO_LABEL: Record<string, string> = {
  NACIONAL: 'Nacional', ESTADUAL: 'Estadual', MUNICIPAL: 'Municipal', EVENTO_FIXO: 'Evento', EVENTO_IA: 'Evento (IA)',
}
const fmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })

export default async function DatasEspeciaisPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ ano?: string; uf?: string; ibge?: string }>
}) {
  const { locale } = await params
  const sp = await searchParams
  const hoje = todayISO()
  const ano = Number(sp.ano) >= 2020 && Number(sp.ano) <= 2100 ? Number(sp.ano) : Number(hoje.slice(0, 4))
  const uf = UFS.some(([s]) => s === sp.uf) ? sp.uf! : ''
  const ibge = /^\d{7}$/.test(sp.ibge ?? '') ? sp.ibge! : ''

  const [rows, mult, imoveis] = await Promise.all([
    prisma.dataEspecial.findMany({
      where: {
        ano,
        ...(uf ? { OR: [{ uf: '' }, { uf, codigoIbge: '' }, ...(ibge ? [{ uf, codigoIbge: ibge }] : [{ uf }])] } : {}),
      },
      orderBy: [{ data: 'asc' }, { nome: 'asc' }],
    }),
    prisma.multiplicadorSazonal.findMany({ orderBy: { percentual: 'asc' } }),
    prisma.property.findMany({ where: { active: true, ibgeCode: { not: null } }, select: { city: true, state: true, ibgeCode: true } }),
  ])
  const nomeMunicipio = new Map<string, string>([
    [IBGE.FORTALEZA, 'Fortaleza'], [IBGE.JIJOCA_DE_JERICOACOARA, 'Jijoca de Jericoacoara'], [IBGE.CRUZ, 'Cruz'],
    ...imoveis.map((p) => [p.ibgeCode!, p.city] as [string, string]),
  ])
  const municipiosComImovel = [...new Map(imoveis.map((p) => [p.ibgeCode!, p])).values()]

  const preview = uf && ibge
    ? [...(await noitesEspeciaisDoImovel({ state: uf, ibgeCode: ibge }, hoje, addDays(hoje, 120), await carregarPercentuais())).values()]
        .sort((a, b) => a.noite.localeCompare(b.noite))
    : []

  const base = `/${locale}/admin/datas-especiais`
  return (
    <div className="font-display min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
        <Link href={`/${locale}/admin/dashboard`} className="inline-flex items-center gap-1.5 text-sm text-[#64748B] hover:text-[#1A56DB]">
          <ArrowLeft size={16} /> Painel
        </Link>
        <div>
          <h1 className="text-2xl font-extrabold">Feriados e eventos</h1>
          <p className="text-sm text-[#64748B]">
            Base das sugestões de tarifa: feriados nacionais (BrasilAPI), estaduais, municipais e eventos, por município (IBGE).
          </p>
        </div>

        <form className="flex flex-wrap items-end gap-2 rounded-3xl bg-white p-4 text-sm ring-1 ring-black/5">
          <label>Ano<input name="ano" type="number" defaultValue={ano} className="mt-1 block w-24 rounded-lg border px-2 py-2" /></label>
          <label>UF
            <select name="uf" defaultValue={uf} className="mt-1 block rounded-lg border px-2 py-2">
              <option value="">Todas</option>
              {UFS.map(([s]) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label>Município (dos imóveis)
            <select name="ibge" defaultValue={ibge} className="mt-1 block rounded-lg border px-2 py-2">
              <option value="">Todos</option>
              {[...nomeMunicipio].map(([code, nome]) => <option key={code} value={code}>{nome}</option>)}
            </select>
          </label>
          <button className="rounded-xl bg-[#0F172A] px-4 py-2 font-semibold text-white">Filtrar</button>
          <span className="text-xs text-[#94A3B8]">{municipiosComImovel.length} município(s) com imóvel cadastrado no IBGE</span>
        </form>

        <ImportarAnoButton ano={ano} />

        {preview.length > 0 && (
          <section className="rounded-3xl bg-white p-4 ring-1 ring-black/5">
            <h2 className="text-base font-extrabold">Próximos 120 dias em {nomeMunicipio.get(ibge) ?? ibge}</h2>
            <p className="text-xs text-[#64748B]">Noites com procura maior (feriado prolongado inclui fim de semana e emenda).</p>
            <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              {preview.map((n) => (
                <li key={n.noite} className="flex justify-between gap-2 border-b border-gray-50 py-1">
                  <span>{fmt.format(isoToDate(n.noite))} · {n.nome}{n.prolongado ? ' (prolongado)' : ''}</span>
                  <span className="font-bold text-emerald-700">+{n.percentual}%</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="overflow-hidden rounded-3xl bg-white ring-1 ring-black/5">
          <h2 className="px-4 pt-4 text-base font-extrabold">{rows.length} datas em {ano}</h2>
          <div className="divide-y divide-gray-100">
            {rows.map((r) => {
              const ativo = r.status === 'ATIVO'
              const local = r.uf ? (r.codigoIbge ? `${nomeMunicipio.get(r.codigoIbge) ?? r.codigoIbge}/${r.uf}` : r.uf) : 'Brasil'
              return (
                <div key={r.id} className={`flex items-start gap-3 px-4 py-2.5 text-sm ${ativo ? '' : 'opacity-50'}`}>
                  <span className="w-32 shrink-0 tabular-nums text-[#475569]">{fmt.format(r.data)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{r.nome}</span>
                    <span className="block text-xs text-[#64748B]">
                      {TIPO_LABEL[r.tipo]} · {local}
                      {r.multiplicadorSugerido !== null && ` · +${Number(r.multiplicadorSugerido)}%`}
                      {r.status === 'PENDENTE_REVISAO' && ' · aguardando revisão'}
                      {' · '}
                      {r.link ? <a href={r.link} target="_blank" rel="noopener noreferrer" className="text-[#1A56DB] underline">{r.fonte}</a> : r.fonte}
                    </span>
                  </span>
                  <AlternarDataButton id={r.id} ativo={ativo} pendente={r.status === 'PENDENTE_REVISAO'} />
                </div>
              )
            })}
            {rows.length === 0 && <p className="px-4 py-6 text-sm text-[#64748B]">Nenhuma data. Use “Importar” acima.</p>}
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          <NovaDataForm />
          <PercentuaisForm valores={mult.map((m) => ({ chave: m.chave, rotulo: m.rotulo, percentual: Number(m.percentual) }))} />
        </div>
        <p className="text-xs text-[#94A3B8]">Hoje: {dateToISO(isoToDate(hoje))}. <Link href={base} className="underline">Limpar filtros</Link></p>
      </div>
    </div>
  )
}
