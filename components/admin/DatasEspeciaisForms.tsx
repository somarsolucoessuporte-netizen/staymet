'use client'

import { useState, useTransition } from 'react'
import { criarDataEspecial, alternarDataEspecial, importarAno, salvarPercentuais } from '@/lib/actions/datas-especiais'
import { MunicipioSelect } from '@/components/shared/MunicipioSelect'

const field = 'mt-1 block w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-sm'
const button = 'rounded-xl bg-[#1A56DB] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50'

function useAction() {
  const [msg, setMsg] = useState('')
  const [busy, start] = useTransition()
  const run = (fn: () => Promise<string | void>) =>
    start(async () => {
      try {
        setMsg((await fn()) ?? '')
      } catch {
        setMsg('Falha de conexão.')
      }
    })
  return { msg, busy, run }
}

export function NovaDataForm() {
  const { msg, busy, run } = useAction()
  const [tipo, setTipo] = useState('MUNICIPAL')
  return (
    <form
      action={(fd) => run(() => criarDataEspecial(fd))}
      className="grid gap-3 rounded-3xl bg-white p-4 text-sm ring-1 ring-black/5 sm:grid-cols-2"
    >
      <h2 className="text-base font-extrabold sm:col-span-2">Cadastrar feriado ou evento</h2>
      <label>Nome<input name="nome" required maxLength={120} className={field} placeholder="Ex.: Festa de Nossa Senhora do Rosário" /></label>
      <label>Tipo
        <select name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className={field}>
          <option value="MUNICIPAL">Feriado municipal</option>
          <option value="ESTADUAL">Feriado estadual</option>
          <option value="NACIONAL">Feriado nacional</option>
          <option value="EVENTO_FIXO">Evento (show, festa, jogo)</option>
        </select>
      </label>
      <label>Primeiro dia<input type="date" name="inicio" required className={field} /></label>
      <label>Último dia<input type="date" name="fim" required className={field} /></label>
      {tipo !== 'NACIONAL' && (
        <div className="sm:col-span-2">
          <MunicipioSelect className={field} labelClassName="block text-sm" />
          {tipo !== 'MUNICIPAL' && <p className="mt-1 text-xs text-[#64748B]">Para valer no estado todo (ou evento sem cidade), escolha só a UF e deixe o município em branco.</p>}
        </div>
      )}
      <label>Categoria do aumento
        <select name="categoria" className={field} defaultValue="FERIADO">
          <option value="FERIADO">Feriado</option>
          <option value="REVEILLON_CARNAVAL">Réveillon / Carnaval</option>
          <option value="EVENTO_GRANDE">Evento grande</option>
        </select>
      </label>
      <label>Percentual próprio (opcional)<input name="percentual" inputMode="decimal" className={field} placeholder="vazio = padrão da categoria" /></label>
      <label className="sm:col-span-2">Fonte (obrigatória)<input name="fonte" required maxLength={300} className={field} placeholder="Ex.: Lei Municipal nº 123/2020" /></label>
      <label className="sm:col-span-2">Link da fonte<input name="link" type="url" className={field} placeholder="https://" /></label>
      <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="recorrente" /> Repete todo ano no mesmo dia</label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className={button} disabled={busy}>Salvar</button>
        <span role="status" className="text-sm text-[#475569]">{msg}</span>
      </div>
    </form>
  )
}

export function PercentuaisForm({ valores }: { valores: { chave: string; rotulo: string; percentual: number }[] }) {
  const { msg, busy, run } = useAction()
  return (
    <form action={(fd) => run(() => salvarPercentuais(fd))} className="space-y-3 rounded-3xl bg-white p-4 text-sm ring-1 ring-black/5">
      <h2 className="text-base font-extrabold">Aumento sugerido (padrão)</h2>
      <div className="grid grid-cols-2 gap-3">
        {valores.map((v) => (
          <label key={v.chave}>{v.rotulo} (+%)
            <input name={v.chave} required inputMode="decimal" defaultValue={v.percentual} className={field} />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button className={button} disabled={busy}>Salvar percentuais</button>
        <span role="status" className="text-sm text-[#475569]">{msg}</span>
      </div>
    </form>
  )
}

export function ImportarAnoButton({ ano }: { ano: number }) {
  const { msg, busy, run } = useAction()
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={busy} onClick={() => run(() => importarAno(ano))} className={button}>
        {busy ? 'Importando…' : `Importar feriados nacionais de ${ano} (BrasilAPI)`}
      </button>
      <span role="status" className="text-sm text-[#475569]">{msg}</span>
    </div>
  )
}

export function AlternarDataButton({ id, ativo, pendente }: { id: string; ativo: boolean; pendente?: boolean }) {
  const { busy, run } = useAction()
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => run(() => alternarDataEspecial(id, !ativo))}
      className={`rounded-lg px-2 py-1 text-xs font-semibold ${ativo ? 'bg-gray-100 text-gray-700' : 'bg-emerald-50 text-emerald-700'}`}
    >
      {ativo ? 'Desativar' : pendente ? 'Confirmar' : 'Reativar'}
    </button>
  )
}
