'use client'

import { useState } from 'react'
import { saveAgendaRates } from '@/lib/actions/agenda-rates'
import { rateChannels, channelCents, formatRate, type RatePlan } from '@/lib/agenda-rates'

const field = 'block rounded-lg border px-2 py-1.5 w-full'
const button = 'rounded-lg bg-blue-700 px-3 py-2 text-white disabled:opacity-50'

export function RateEditor({ propertyId, day, plan, override }: {
  propertyId: string; day: string; plan: RatePlan | null; override?: number
}) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const cents = override ?? plan?.baseCents
  async function save(form: FormData) {
    setBusy(true)
    try { setMessage(await saveAgendaRates(propertyId, form)) }
    catch { setMessage('Falha de conexão ao salvar.') }
    finally { setBusy(false) }
  }
  return <section className="space-y-3 rounded-3xl bg-white p-4 text-sm ring-1 ring-black/5">
    <h3 className="font-bold">Tarifas do imóvel</h3>
    {cents !== undefined && <div>Diária de {day.split('-').reverse().join('/')} · {formatRate(cents)}
      <ul className="grid grid-cols-2 gap-1">{rateChannels.map(channel =>
        <li key={channel}>{channel} · {formatRate(channelCents(cents, plan?.adjustments[channel] ?? 0))}</li>)}</ul>
    </div>}
    <details open={!plan || undefined}><summary className="cursor-pointer font-semibold">Diária base e ajustes por plataforma</summary>
      <form action={save} className="mt-3 grid grid-cols-2 gap-2">
        <input type="hidden" name="operation" value="plan" />
        <label className="col-span-2">Diária base (R$)<input required className={field} type="number" min=".01" max="1000000" step=".01" name="base" defaultValue={plan ? plan.baseCents / 100 : ''}/></label>
        {rateChannels.map(channel => <label key={channel}>{channel} (%)<input required className={field} type="number" min="-99.99" max="1000" step=".01" name={channel} defaultValue={plan?.adjustments[channel] ?? 0}/></label>)}
        <button className={button} disabled={busy}>Salvar ajustes</button>
      </form>
    </details>
    <details><summary className="cursor-pointer font-semibold">Editar diária por período</summary>
      <form action={save} className="mt-3 grid grid-cols-2 gap-2">
        <label>Primeira noite<input required className={field} type="date" name="start" defaultValue={day}/></label>
        <label>Última noite<input required className={field} type="date" name="end" defaultValue={day}/></label>
        <label className="col-span-2">Diária do período (R$)<input className={field} type="number" step=".01" min=".01" max="1000000" name="price" defaultValue={cents === undefined ? '' : cents / 100}/></label>
        <button className={button} name="operation" value="period" disabled={busy}>Salvar período</button>
        <button className="rounded-lg border" name="operation" value="reset" disabled={busy}>Restaurar diária base</button>
      </form>
    </details>
    <p className="text-xs text-slate-600">Tarifas locais. A distribuição depende da conexão por API com cada plataforma.</p>
    <p role="status">{message}</p>
  </section>
}
