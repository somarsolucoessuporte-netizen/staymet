'use client'

import { useTransition } from 'react'
import Link from 'next/link'
import { CircleNotch, TrendUp } from '@phosphor-icons/react/ssr'
import { useToast } from '@/components/ui/toast'
import { aplicarSugestaoAction, ignorarAlertaAction } from '@/lib/actions/alertas-tarifa'
import type { AlertaView } from '@/lib/alertas-tarifa'

/** Banner de alertas de tarifa sazonal (dashboard do anfitrião e Agenda) */
export function AlertasTarifa({ alertas, agendaHref, showProperty }: { alertas: AlertaView[]; agendaHref?: string; showProperty?: boolean }) {
  if (alertas.length === 0) return null
  return (
    <section className="mb-3 space-y-2">
      {alertas.map((a) => <AlertaItem key={a.id} alerta={a} agendaHref={agendaHref} showProperty={showProperty} />)}
    </section>
  )
}

function AlertaItem({ alerta: a, agendaHref, showProperty }: { alerta: AlertaView; agendaHref?: string; showProperty?: boolean }) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  const run = (fn: (id: string) => Promise<{ ok: boolean; message: string }>) =>
    start(async () => {
      const r = await fn(a.id)
      toast({ title: r.message, variant: r.ok ? 'success' : 'error' })
    })
  return (
    <div className="rounded-3xl bg-emerald-50 p-4 text-sm text-emerald-950 ring-1 ring-emerald-200">
      <p className="flex items-start gap-2 font-semibold">
        <TrendUp size={18} weight="bold" className="mt-0.5 shrink-0 text-emerald-700" />
        <span>{a.texto.replace(/^📈\s*/, '')}</span>
      </p>
      <p className="mt-1 pl-6 text-xs text-emerald-800">
        {showProperty && <>{a.propertyName} · </>}
        {agendaHref ? (
          <Link href={`${agendaHref}?propertyId=${a.propertyId}&mes=${a.noiteInicio.slice(0, 7)}`} className="underline">{a.periodo}</Link>
        ) : a.periodo}
      </p>
      <div className="mt-3 flex gap-2 pl-6">
        <button
          type="button"
          disabled={busy}
          onClick={() => run(aplicarSugestaoAction)}
          className="inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white disabled:opacity-60"
        >
          {busy && <CircleNotch size={12} className="animate-spin" />} Aplicar sugestão
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(ignorarAlertaAction)}
          className="h-9 rounded-xl bg-white px-3 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200 disabled:opacity-60"
        >
          Ignorar
        </button>
      </div>
    </div>
  )
}
