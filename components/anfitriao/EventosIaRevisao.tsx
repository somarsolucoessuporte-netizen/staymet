'use client'

import { useTransition } from 'react'
import { useToast } from '@/components/ui/toast'
import { revisarEventoIA } from '@/lib/actions/eventos-ia'

export type EventoPendente = { id: string; nome: string; periodo: string; cidade: string; fonte: string; link: string | null }

/** Eventos encontrados pela IA (EVENTO_IA, PENDENTE_REVISAO) — só aparecem quando a flag EVENTOS_IA_ATIVO estiver ligada */
export function EventosIaRevisao({ eventos }: { eventos: EventoPendente[] }) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  if (eventos.length === 0) return null
  const run = (id: string, ok: boolean) => start(async () => toast({ title: await revisarEventoIA(id, ok) }))
  return (
    <section className="mb-3 space-y-2">
      {eventos.map((e) => (
        <div key={e.id} className="rounded-3xl bg-violet-50 p-4 text-sm text-violet-950 ring-1 ring-violet-200">
          <p className="font-semibold">Evento encontrado: {e.nome} em {e.cidade}</p>
          <p className="text-xs">{e.periodo} · fonte: {e.link ? <a href={e.link} target="_blank" rel="noopener noreferrer" className="underline">{e.fonte}</a> : e.fonte}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={() => run(e.id, true)} className="h-9 rounded-xl bg-violet-700 px-3 text-xs font-semibold text-white">Confirmar</button>
            <button type="button" disabled={busy} onClick={() => run(e.id, false)} className="h-9 rounded-xl bg-white px-3 text-xs font-semibold ring-1 ring-violet-200">Descartar</button>
          </div>
        </div>
      ))}
    </section>
  )
}
