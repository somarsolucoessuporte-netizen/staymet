import { WhatsappLogo, Robot, Key, WarningCircle, Path, CalendarCheck, Broom } from '@phosphor-icons/react/ssr'
import { prisma } from '@/lib/prisma'
import { getCurrentDbUser } from '@/lib/guia-access'
import { listAgendaProperties } from '@/lib/agenda-server'
import { PropertyChips } from '@/components/agenda/PropertyChips'
import { AgenteSwitch, AlertaAtendimentoVisto, AvisoLimpezaForm, EtapaSwitch, TextoCanal, TokenHub } from '@/components/anfitriao/WhatsappControles'
import { ETAPAS, textoChatCanal } from '@/lib/jornada'

const dataHora = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Fortaleza' })
const TITULO_ALERTA: Record<string, string> = {
  HANDOFF: 'O agente passou a conversa para você',
  RECLAMACAO: 'Reclamação de hóspede',
  INSATISFACAO: 'Hóspede insatisfeito',
  PRE_RESERVA: 'Pré-reserva aguardando você',
  PEDIDO_EXTRA: 'Pedido de extra',
  OCORRENCIA_WHATSAPP: 'Relato recebido pelo WhatsApp',
}
const STATUS: Record<string, { label: string; cls: string }> = {
  CONECTADO: { label: 'Conectado', cls: 'bg-emerald-50 text-emerald-700' },
  PENDENTE: { label: 'Conexão pendente', cls: 'bg-amber-50 text-amber-700' },
  DESCONECTADO: { label: 'Desconectado', cls: 'bg-red-50 text-red-700' },
}

export default async function WhatsappPage({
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
  if (properties.length === 0) {
    return <div className="p-4 pt-6 text-sm text-[#64748B]">Você ainda não está vinculado a nenhum imóvel.</div>
  }
  const selected = properties.find((p) => p.id === propertyId) ?? properties[0]
  const [cfg, alertas, tokens, etapasCfg, semTelefone, modelos, prestadores] = await Promise.all([
    prisma.imovelWhatsapp.findUnique({ where: { propertyId: selected.id } }),
    prisma.alertaAtendimento.findMany({ where: { propertyId: selected.id, status: 'ABERTO' }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.integracaoHub.findMany({ where: { userId: dbUser.id, ativo: true }, orderBy: { createdAt: 'desc' } }),
    prisma.jornadaEtapaConfig.findMany({ where: { propertyId: selected.id } }),
    prisma.jornadaEnvio.findMany({
      where: { status: 'SEM_TELEFONE', etapa: { not: 'AVISO_LIMPEZA' }, booking: { propertyId: selected.id } },
      include: { booking: { select: { guestName: true, source: true, startDate: true } } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
    prisma.modeloMensagem.findMany({ orderBy: [{ etapa: 'asc' }, { idioma: 'asc' }] }),
    prisma.propertyUser.findMany({ where: { propertyId: selected.id, role: 'PRESTADOR', active: true }, include: { user: { select: { id: true, name: true, phone: true } } } }),
  ])
  const ligada = (etapa: string) => etapasCfg.some((c) => c.etapa === etapa && c.ativo)
  const whatsappAnfitriao = cfg?.numeroConectado ?? dbUser.phone ?? null
  const status = cfg?.statusConexao ? STATUS[cfg.statusConexao] : null
  const base = `/${locale}/anfitriao/whatsapp`

  return (
    <div className="font-display space-y-5 p-4 pt-6 text-[#0F172A]">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-extrabold"><WhatsappLogo size={24} className="text-emerald-600" /> WhatsApp</h1>
        <p className="text-sm text-[#64748B]">Seu número no WhatsApp e o agente que responde os hóspedes com os dados do imóvel.</p>
      </div>

      <PropertyChips properties={properties} selectedId={selected.id} hrefFor={(id) => `${base}?propertyId=${id}`} />

      {alertas.length > 0 && (
        <section className="space-y-2">
          {alertas.map((a) => (
            <div key={a.id} className="rounded-3xl bg-red-50 p-4 text-sm text-red-950 ring-1 ring-red-200">
              <p className="flex items-start gap-2 font-semibold">
                <WarningCircle size={18} weight="fill" className="mt-0.5 shrink-0 text-red-600" />
                {TITULO_ALERTA[a.tipo] ?? 'Atendimento'}
              </p>
              <p className="mt-1 pl-6">{a.resumo}</p>
              <p className="mt-1 pl-6 text-xs text-red-800">
                {[a.hospedeNome, a.hospedeTelefone].filter(Boolean).join(' · ')} · {dataHora.format(a.createdAt)}
              </p>
              <div className="mt-2 pl-6"><AlertaAtendimentoVisto id={a.id} /></div>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2 rounded-3xl bg-white p-4 ring-1 ring-black/5">
        <h2 className="text-base font-extrabold">Conexão do número</h2>
        {status ? (
          <p className="text-sm">
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${status.cls}`}>{status.label}</span>
            {cfg?.numeroConectado && <span className="ml-2 font-semibold">{cfg.numeroConectado}</span>}
            {cfg?.statusAtualizadoEm && <span className="ml-2 text-xs text-[#94A3B8]">atualizado {dataHora.format(cfg.statusAtualizadoEm)}</span>}
          </p>
        ) : (
          <p className="text-sm text-[#64748B]">Nenhum número conectado ainda.</p>
        )}
        <p className="text-xs text-[#64748B]">
          A conexão do seu número com a Meta é feita no Somar Hub (botão “Conectar WhatsApp”), com o seu próprio número. O status aparece aqui
          automaticamente depois que o Hub estiver vinculado com o token abaixo.
        </p>
      </section>

      <section className="space-y-3 rounded-3xl bg-white p-4 ring-1 ring-black/5">
        <h2 className="flex items-center gap-2 text-base font-extrabold"><Broom size={20} /> Aviso de limpeza</h2>
        <p className="text-xs text-[#64748B]">
          No dia do check-out o prestador recebe pelo WhatsApp o horário de saída e a próxima entrada (modelo am_aviso_limpeza, precisa de
          aprovação da Meta). Fotos e relatos que o prestador mandar viram ocorrência.
        </p>
        <AvisoLimpezaForm
          propertyId={selected.id}
          ativo={cfg?.avisoLimpezaAtivo ?? false}
          prestadorId={cfg?.prestadorLimpezaId ?? ''}
          prestadores={prestadores.map((p) => ({ id: p.user.id, nome: p.user.name, temTelefone: !!p.user.phone }))}
        />
      </section>

      <a href={`${base}/reservas?propertyId=${selected.id}`} className="flex items-center justify-between rounded-3xl bg-white p-4 text-sm font-bold ring-1 ring-black/5">
        <span className="flex items-center gap-2"><CalendarCheck size={20} /> Reserva direta, extras e Pix</span>
        <span aria-hidden>›</span>
      </a>

      <section className="flex items-start justify-between gap-4 rounded-3xl bg-white p-4 ring-1 ring-black/5">
        <span>
          <span className="flex items-center gap-2 text-base font-extrabold"><Robot size={20} /> Agente para {selected.name}</span>
          <span className="mt-1 block text-xs text-[#64748B]">
            Responde só com o que está cadastrado (guia, regras, horários, Wi-Fi, parceiros, disponibilidade e tarifas), no idioma do hóspede.
            Se não souber ou se houver reclamação, passa para você e avisa aqui. Desligado, o agente não acessa nenhum dado deste imóvel.
          </span>
        </span>
        <AgenteSwitch propertyId={selected.id} ativo={cfg?.agenteAtivo ?? false} />
      </section>

      <section className="space-y-3 rounded-3xl bg-white p-4 ring-1 ring-black/5">
        <h2 className="flex items-center gap-2 text-base font-extrabold"><Path size={20} /> Jornada automática da reserva</h2>
        <p className="text-xs text-[#64748B]">
          Mensagens automáticas para cada reserva deste imóvel. Cada etapa começa desligada. Só são enviadas com o agente ligado e com
          o modelo de mensagem aprovado pela Meta (hoje todos estão em rascunho: nada é enviado).
        </p>
        <ul className="divide-y divide-[#F1F5F9]">
          {ETAPAS.map((e) => (
            <li key={e.etapa} className="flex items-center justify-between gap-3 py-2">
              <span>
                <span className="block text-sm font-semibold">{e.label}</span>
                <span className="block text-xs text-[#64748B]">{e.quando}</span>
              </span>
              <EtapaSwitch propertyId={selected.id} etapa={e.etapa} ativo={ligada(e.etapa)} />
            </li>
          ))}
        </ul>
        {semTelefone.length > 0 && (
          <div className="space-y-3 rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-200">
            <p className="text-sm font-semibold text-amber-900">Reservas sem telefone: cole no chat do canal</p>
            {semTelefone.map((s) => {
              const texto = textoChatCanal({ hospede: s.booking.guestName, imovel: selected.name, whatsappAnfitriao })
              return (
                <div key={s.id} className="text-xs">
                  <p className="font-semibold">{s.booking.guestName ?? 'Hóspede'} · {s.booking.source} · {ETAPAS.find((e) => e.etapa === s.etapa)?.label}</p>
                  {texto ? <TextoCanal texto={texto} bookingId={s.bookingId} etapa={s.etapa} /> : <p>Cadastre seu WhatsApp no perfil para gerar o link.</p>}
                </div>
              )
            })}
          </div>
        )}
        <details className="text-xs">
          <summary className="cursor-pointer font-semibold">Modelos de mensagem (pt-BR, en, es)</summary>
          <ul className="mt-2 space-y-2">
            {modelos.map((m) => (
              <li key={m.id} className="rounded-xl bg-[#F8FAFC] p-2">
                <span className="font-mono font-semibold">{m.nomeMeta}</span> · {m.idioma} ·{' '}
                <span className={m.status === 'APROVADO' ? 'text-emerald-700' : 'text-amber-700'}>{m.status === 'RASCUNHO' ? 'Rascunho (não enviado à Meta)' : m.status}</span>
                <p className="mt-1 text-[#334155]">{m.corpo}</p>
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className="space-y-3 rounded-3xl bg-white p-4 ring-1 ring-black/5">
        <h2 className="flex items-center gap-2 text-base font-extrabold"><Key size={20} /> Vínculo com o Somar Hub</h2>
        <p className="text-xs text-[#64748B]">
          O token dá ao Hub acesso de leitura aos imóveis que você gerencia (e permite registrar ocorrências, sugestões e alertas).
          Cole-o no Hub em Anfitrião Manage. Revogar corta o acesso na hora.
        </p>
        <TokenHub
          tokens={tokens.map((t) => ({
            id: t.id,
            prefixo: t.tokenPrefixo,
            criado: dataHora.format(t.createdAt),
            ultimoUso: t.ultimoUsoEm ? dataHora.format(t.ultimoUsoEm) : null,
          }))}
        />
      </section>
    </div>
  )
}
