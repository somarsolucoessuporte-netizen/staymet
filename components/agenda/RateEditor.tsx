'use client'

import { useState } from 'react'
import { Info } from '@phosphor-icons/react/ssr'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { saveAgendaRates } from '@/lib/actions/agenda-rates'
import { rateChannels, channelCents, formatRate, type RatePlan } from '@/lib/agenda-rates'
import { AVISO_TARIFA_CANAIS } from '@/lib/channel-rates/adapter'

const field = 'mt-1 block h-10 w-full rounded-xl border border-[#E2E8F0] px-2.5 text-sm'
const button = 'h-10 rounded-xl bg-[#1A56DB] px-3 text-sm font-semibold text-white disabled:opacity-50'
const dmy = (iso: string) => iso.split('-').reverse().join('/')

export type RateRange = { start: string; end: string }

/** Modal da tarifa: um dia ou um intervalo (primeira e última noite), mais a diária base e ajustes por canal */
export function RateDialog({
  propertyId,
  range,
  plan,
  rates,
  onClose,
}: {
  propertyId: string
  range: RateRange | null
  plan: RatePlan | null
  rates: Record<string, number>
  onClose: () => void
}) {
  return (
    <Dialog open={!!range} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="font-display max-h-[90dvh] max-w-md gap-3 overflow-y-auto rounded-3xl p-5 text-[#0F172A]">
        {range && <RateForm key={`${range.start}-${range.end}`} propertyId={propertyId} range={range} plan={plan} rates={rates} />}
      </DialogContent>
    </Dialog>
  )
}

function RateForm({ propertyId, range, plan, rates }: { propertyId: string; range: RateRange; plan: RatePlan | null; rates: Record<string, number> }) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const cents = rates[range.start] ?? plan?.baseCents
  const single = range.start === range.end
  async function save(form: FormData) {
    setBusy(true)
    try { setMessage(await saveAgendaRates(propertyId, form)) }
    catch { setMessage('Falha de conexão ao salvar.') }
    finally { setBusy(false) }
  }
  return <div className="space-y-4 text-sm">
    <DialogHeader>
      <DialogTitle className="text-lg font-extrabold">{single ? `Diária de ${dmy(range.start)}` : `Diárias de ${dmy(range.start)} a ${dmy(range.end)}`}</DialogTitle>
      <DialogDescription className="text-xs text-[#64748B]">
        {cents !== undefined ? <>Hoje: <strong>{formatRate(cents)}</strong>{rates[range.start] === undefined && ' (diária base)'}</> : 'Defina a diária base do imóvel primeiro.'}
      </DialogDescription>
    </DialogHeader>

    <p className="flex gap-2 rounded-2xl bg-amber-50 p-3 text-xs text-amber-900"><Info size={16} className="mt-px shrink-0" /> {AVISO_TARIFA_CANAIS}</p>

    <form action={save} className="grid grid-cols-2 gap-2">
      <label className="text-xs font-semibold text-[#475569]">Primeira noite<input required className={field} type="date" name="start" defaultValue={range.start}/></label>
      <label className="text-xs font-semibold text-[#475569]">Última noite<input required className={field} type="date" name="end" defaultValue={range.end}/></label>
      <label className="col-span-2 text-xs font-semibold text-[#475569]">Valor da diária (R$)<input className={field} type="number" step=".01" min=".01" max="1000000" name="price" defaultValue={cents === undefined ? '' : cents / 100} autoFocus/></label>
      <button className={button} name="operation" value="period" disabled={busy}>Salvar valor</button>
      <button className="h-10 rounded-xl border text-sm font-semibold" name="operation" value="reset" disabled={busy}>Voltar à diária base</button>
    </form>

    {cents !== undefined && plan && <div>
      <p className="text-xs font-semibold text-[#475569]">Equivalente por canal (ajustes abaixo)</p>
      <ul className="mt-1 grid grid-cols-2 gap-1 text-xs">{rateChannels.map(channel =>
        <li key={channel}>{channel} · {formatRate(channelCents(cents, plan.adjustments[channel] ?? 0))}</li>)}</ul>
    </div>}

    <details open={!plan || undefined}><summary className="cursor-pointer font-semibold">Diária base e ajustes por plataforma</summary>
      <form action={save} className="mt-3 grid grid-cols-2 gap-2">
        <input type="hidden" name="operation" value="plan" />
        <label className="col-span-2 text-xs font-semibold text-[#475569]">Diária base (R$)<input required className={field} type="number" min=".01" max="1000000" step=".01" name="base" defaultValue={plan ? plan.baseCents / 100 : ''}/></label>
        {rateChannels.map(channel => <label key={channel} className="text-xs font-semibold text-[#475569]">{channel} (%)<input required className={field} type="number" min="-99.99" max="1000" step=".01" name={channel} defaultValue={plan?.adjustments[channel] ?? 0}/></label>)}
        <button className={`${button} col-span-2`} disabled={busy}>Salvar diária base</button>
      </form>
    </details>
    <p role="status" className="text-sm font-semibold text-[#1A56DB]">{message}</p>
  </div>
}
