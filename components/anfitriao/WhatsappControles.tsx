'use client'

import { useState, useTransition } from 'react'
import { useToast } from '@/components/ui/toast'
import { alternarAgente, alternarEtapaJornada, gerarTokenHub, marcarAlertaAtendimentoVisto, marcarEnvioManual, revogarTokenHub, salvarAvisoLimpeza } from '@/lib/actions/whatsapp'

export function AgenteSwitch({ propertyId, ativo }: { propertyId: string; ativo: boolean }) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ativo}
      disabled={busy}
      onClick={() => start(async () => toast({ title: await alternarAgente(propertyId, !ativo) }))}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${ativo ? 'bg-emerald-600' : 'bg-gray-300'} disabled:opacity-60`}
    >
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${ativo ? 'left-[1.375rem]' : 'left-0.5'}`} />
      <span className="sr-only">Agente do WhatsApp</span>
    </button>
  )
}

export function TokenHub({ tokens }: { tokens: { id: string; prefixo: string; criado: string; ultimoUso: string | null }[] }) {
  const [novo, setNovo] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const { toast } = useToast()
  return (
    <div className="space-y-3">
      {tokens.map((t) => (
        <div key={t.id} className="flex items-center justify-between gap-2 rounded-2xl border border-[#E2E8F0] p-3 text-xs">
          <span>
            <span className="font-mono font-semibold">{t.prefixo}…</span> · criado {t.criado}
            {t.ultimoUso ? ` · último uso ${t.ultimoUso}` : ' · nunca usado'}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => start(async () => toast({ title: await revogarTokenHub(t.id) }))}
            className="rounded-lg bg-red-50 px-2 py-1 font-semibold text-red-700"
          >
            Revogar
          </button>
        </div>
      ))}
      {novo ? (
        <div className="space-y-2 rounded-2xl bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-semibold">Copie agora: este token não aparece de novo.</p>
          <code className="block break-all rounded-lg bg-white p-2 font-mono">{novo}</code>
          <button type="button" onClick={() => navigator.clipboard?.writeText(novo).then(() => toast({ title: 'Token copiado' }))} className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white">
            Copiar
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const r = await gerarTokenHub()
              if (r.ok) setNovo(r.token)
              else toast({ title: r.error, variant: 'error' })
            })
          }
          className="h-10 rounded-xl bg-[#0F172A] px-4 text-sm font-semibold text-white"
        >
          Gerar token para o Somar Hub
        </button>
      )}
    </div>
  )
}

export function AlertaAtendimentoVisto({ id }: { id: string }) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => start(async () => toast({ title: await marcarAlertaAtendimentoVisto(id) }))}
      className="h-8 rounded-xl bg-white px-3 text-xs font-semibold ring-1 ring-red-200"
    >
      Marcar como visto
    </button>
  )
}

export function EtapaSwitch({ propertyId, etapa, ativo }: { propertyId: string; etapa: string; ativo: boolean }) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ativo}
      disabled={busy}
      onClick={() => start(async () => toast({ title: await alternarEtapaJornada(propertyId, etapa, !ativo) }))}
      className={`relative h-6 w-10 shrink-0 rounded-full transition ${ativo ? 'bg-emerald-600' : 'bg-gray-300'} disabled:opacity-60`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${ativo ? 'left-[1.125rem]' : 'left-0.5'}`} />
      <span className="sr-only">Ligar etapa</span>
    </button>
  )
}

export function TextoCanal({ texto, bookingId, etapa }: { texto: string; bookingId: string; etapa: string }) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  return (
    <div className="space-y-2">
      <p className="rounded-xl bg-[#F8FAFC] p-2 text-xs">{texto}</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => navigator.clipboard?.writeText(texto).then(() => toast({ title: 'Texto copiado' }))} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
          Copiar texto
        </button>
        <button type="button" disabled={busy} onClick={() => start(async () => toast({ title: await marcarEnvioManual(bookingId, etapa) }))} className="rounded-lg bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold">
          Já colei no chat
        </button>
      </div>
    </div>
  )
}

export function AvisoLimpezaForm({ propertyId, ativo, prestadorId, prestadores }: { propertyId: string; ativo: boolean; prestadorId: string; prestadores: { id: string; nome: string; temTelefone: boolean }[] }) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  if (prestadores.length === 0) return <p className="text-xs text-[#64748B]">Nenhum prestador vinculado a este imóvel. Vincule em Equipe para usar o aviso.</p>
  return (
    <form action={(fd) => start(async () => toast({ title: await salvarAvisoLimpeza(propertyId, fd) }))} className="space-y-2">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="ativo" defaultChecked={ativo} className="h-4 w-4" /> Avisar o prestador no dia do check-out
      </label>
      <select name="prestadorId" defaultValue={prestadorId} className="block w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-sm">
        <option value="">Escolha o prestador</option>
        {prestadores.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.temTelefone ? '' : ' (sem telefone)'}</option>)}
      </select>
      <button disabled={busy} className="rounded-xl bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Salvar</button>
    </form>
  )
}
