import { CalendarCheck, Gift, IdentificationCard } from '@phosphor-icons/react/ssr'
import { prisma } from '@/lib/prisma'
import { getCurrentDbUser } from '@/lib/guia-access'
import { listAgendaProperties } from '@/lib/agenda-server'
import { dateToISO } from '@/lib/agenda'
import { formatRate } from '@/lib/agenda-rates'
import { PropertyChips } from '@/components/agenda/PropertyChips'
import { BotaoAcao, ConfigReservaDireta, NovoExtra } from '@/components/anfitriao/ReservaDiretaControles'
import { alternarExtra, decidirPedidoExtra, decidirPreReserva } from '@/lib/actions/reserva-direta'
import { statusPreReserva, TIPOS_EXTRA } from '@/lib/reserva-direta'

const dm = (d: Date) => dateToISO(d).split('-').reverse().slice(0, 2).join('/')
const dataHora = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Fortaleza' })
const ROTULO: Record<string, string> = { PENDENTE: 'Aguardando você', CONFIRMADA: 'Confirmada · aguardando Pix', PAGA: 'Paga', RECUSADA: 'Recusada', EXPIRADA: 'Expirada', CONFIRMADO: 'Confirmado · aguardando Pix', PAGO: 'Pago', RECUSADO: 'Recusado' }

export default async function ReservasWhatsappPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ propertyId?: string }>
}) {
  const { locale } = await params
  const { propertyId } = await searchParams
  const dbUser = await getCurrentDbUser()
  if (!dbUser) return null
  const properties = await listAgendaProperties(dbUser)
  if (properties.length === 0) return <div className="p-4 pt-6 text-sm text-[#64748B]">Você ainda não está vinculado a nenhum imóvel.</div>
  const selected = properties.find((p) => p.id === propertyId) ?? properties[0]
  const [cfg, extras, parceiros, preReservas, pedidos, fichas] = await Promise.all([
    prisma.imovelWhatsapp.findUnique({ where: { propertyId: selected.id } }),
    prisma.extraImovel.findMany({ where: { propertyId: selected.id }, include: { partner: { select: { name: true } } }, orderBy: { createdAt: 'asc' } }),
    prisma.propertyPartner.findMany({ where: { propertyId: selected.id, partner: { active: true } }, include: { partner: { select: { id: true, name: true } } } }),
    prisma.preReserva.findMany({ where: { propertyId: selected.id }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.pedidoExtra.findMany({ where: { propertyId: selected.id }, include: { extra: { select: { nome: true } } }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.booking.findMany({
      where: { propertyId: selected.id, status: 'CONFIRMADA', fichaAtualizadaEm: { not: null }, endDate: { gte: new Date(Date.now() - 7 * 86_400_000) } },
      orderBy: { startDate: 'asc' },
      take: 20,
    }),
  ])
  const base = `/${locale}/anfitriao/whatsapp/reservas`

  return (
    <div className="font-display space-y-5 p-4 pt-6 text-[#0F172A]">
      <div>
        <a href={`/${locale}/anfitriao/whatsapp?propertyId=${selected.id}`} className="text-xs font-semibold text-[#64748B]">‹ WhatsApp</a>
        <h1 className="flex items-center gap-2 text-xl font-extrabold"><CalendarCheck size={24} /> Reserva direta e extras</h1>
        <p className="text-sm text-[#64748B]">
          O agente consulta a agenda de todos os canais e as tarifas, monta o orçamento e faz uma pré-reserva. Nada é confirmado sem você.
        </p>
      </div>
      <PropertyChips properties={properties} selectedId={selected.id} hrefFor={(id) => `${base}?propertyId=${id}`} />

      <section className="space-y-3 rounded-3xl bg-white p-4 ring-1 ring-black/5">
        <h2 className="text-base font-extrabold">Pré-reservas</h2>
        {preReservas.length === 0 && <p className="text-sm text-[#64748B]">Nenhuma pré-reserva ainda.</p>}
        {preReservas.map((p) => {
          const st = statusPreReserva(p)
          return (
            <div key={p.id} className="space-y-2 rounded-2xl border border-[#E2E8F0] p-3 text-sm">
              <p className="font-semibold">{dm(p.entrada)} a {dm(p.saida)} · {formatRate(p.totalCentavos)} · {ROTULO[st] ?? st}</p>
              <p className="text-xs text-[#64748B]">
                {[p.hospedeNome, p.hospedeTelefone, p.hospedes ? `${p.hospedes} pessoas` : null].filter(Boolean).join(' · ')}
                {st === 'PENDENTE' && ` · segura até ${dataHora.format(p.expiraEm)}`}
              </p>
              <div className="flex flex-wrap gap-2">
                {(st === 'PENDENTE' || st === 'EXPIRADA') && <BotaoAcao label="Confirmar reserva" tom="ok" acao={decidirPreReserva.bind(null, p.id, 'CONFIRMAR')} />}
                {st === 'PENDENTE' && <BotaoAcao label="Recusar" tom="perigo" acao={decidirPreReserva.bind(null, p.id, 'RECUSAR')} />}
                {st === 'CONFIRMADA' && <BotaoAcao label="Pix recebido" tom="ok" acao={decidirPreReserva.bind(null, p.id, 'PAGA')} />}
              </div>
            </div>
          )
        })}
      </section>

      <section className="space-y-3 rounded-3xl bg-white p-4 ring-1 ring-black/5">
        <h2 className="flex items-center gap-2 text-base font-extrabold"><Gift size={20} /> Extras</h2>
        <p className="text-xs text-[#64748B]">O agente oferece os extras ativos com o preço cadastrado; você confirma cada pedido e o agente envia o Pix.</p>
        {extras.map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-2 rounded-2xl border border-[#E2E8F0] p-3 text-sm">
            <span>
              <span className="font-semibold">{e.nome}</span> · {formatRate(e.precoCentavos)}
              <span className="block text-xs text-[#64748B]">{TIPOS_EXTRA.find((t) => t.value === e.tipo)?.label}{e.partner ? ` · ${e.partner.name}` : ''}{e.ativo ? '' : ' · pausado'}</span>
            </span>
            <BotaoAcao label={e.ativo ? 'Pausar' : 'Ativar'} acao={alternarExtra.bind(null, e.id, !e.ativo)} />
          </div>
        ))}
        <NovoExtra propertyId={selected.id} tipos={TIPOS_EXTRA} parceiros={parceiros.map((p) => ({ id: p.partner.id, nome: p.partner.name }))} />
        {pedidos.length > 0 && <h3 className="pt-2 text-sm font-extrabold">Pedidos</h3>}
        {pedidos.map((p) => (
          <div key={p.id} className="space-y-2 rounded-2xl border border-[#E2E8F0] p-3 text-sm">
            <p className="font-semibold">{p.extra.nome} · {formatRate(p.precoCentavos)} · {ROTULO[p.status] ?? p.status}</p>
            <p className="text-xs text-[#64748B]">{[p.hospedeNome, p.hospedeTelefone, p.observacao].filter(Boolean).join(' · ')}</p>
            <div className="flex flex-wrap gap-2">
              {p.status === 'PENDENTE' && <BotaoAcao label="Confirmar" tom="ok" acao={decidirPedidoExtra.bind(null, p.id, 'CONFIRMADO')} />}
              {p.status === 'PENDENTE' && <BotaoAcao label="Recusar" tom="perigo" acao={decidirPedidoExtra.bind(null, p.id, 'RECUSADO')} />}
              {p.status === 'CONFIRMADO' && <BotaoAcao label="Pix recebido" tom="ok" acao={decidirPedidoExtra.bind(null, p.id, 'PAGO')} />}
            </div>
          </div>
        ))}
      </section>

      <section className="space-y-3 rounded-3xl bg-white p-4 ring-1 ring-black/5">
        <h2 className="flex items-center gap-2 text-base font-extrabold"><IdentificationCard size={20} /> Fichas dos hóspedes</h2>
        <p className="text-xs text-[#64748B]">Dados enviados no pré-check-in pelo WhatsApp (campos prontos para a FNRH). Dados pessoais: use só para a hospedagem.</p>
        {fichas.length === 0 && <p className="text-sm text-[#64748B]">Nenhuma ficha recebida ainda.</p>}
        {fichas.map((b) => {
          const pessoas = (Array.isArray(b.acompanhantes) ? b.acompanhantes : []) as Array<{ nome: string; documentoTipo: string | null; documentoNumero: string | null; nascimento: string | null; nacionalidade: string | null }>
          return (
            <div key={b.id} className="space-y-1 rounded-2xl border border-[#E2E8F0] p-3 text-sm">
              <p className="font-semibold">{b.guestName ?? 'Hóspede'} · {dm(b.startDate)} a {dm(b.endDate)}</p>
              <p className="text-xs text-[#64748B]">
                {[b.horarioChegada && `chegada ${b.horarioChegada}`, b.guestsCount && `${b.guestsCount} pessoas`, b.placaVeiculo && `placa ${b.placaVeiculo}`].filter(Boolean).join(' · ') || 'Sem dados de chegada'}
              </p>
              {pessoas.length > 0 && (
                <ul className="text-xs">
                  {pessoas.map((p, i) => (
                    <li key={i}>{p.nome}{p.documentoNumero ? ` · ${p.documentoTipo ?? 'doc'} ${p.documentoNumero}` : ''}{p.nascimento ? ` · nasc. ${p.nascimento.split('-').reverse().join('/')}` : ''}{p.nacionalidade ? ` · ${p.nacionalidade}` : ''}</li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </section>

      <section className="space-y-3 rounded-3xl bg-white p-4 ring-1 ring-black/5">
        <h2 className="text-base font-extrabold">Configuração</h2>
        <ConfigReservaDireta
          propertyId={selected.id}
          ativa={cfg?.reservaDiretaAtiva ?? false}
          horas={cfg?.preReservaHoras ?? 24}
          pixTipo={cfg?.pixTipo ?? ''}
          pixChave={cfg?.pixChave ?? ''}
          pixTitular={cfg?.pixTitular ?? ''}
          pixCidade={cfg?.pixCidade ?? ''}
        />
      </section>
    </div>
  )
}
