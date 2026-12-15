'use client'

import { useTransition } from 'react'
import { useToast } from '@/components/ui/toast'
import { salvarConfigReservaDireta, salvarExtra } from '@/lib/actions/reserva-direta'

const input = 'mt-1 block w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-sm'
const botao = 'rounded-xl bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50'

export function ConfigReservaDireta(props: {
  propertyId: string
  ativa: boolean
  horas: number
  pixTipo: string
  pixChave: string
  pixTitular: string
  pixCidade: string
}) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  return (
    <form action={(fd) => start(async () => toast({ title: await salvarConfigReservaDireta(props.propertyId, fd) }))} className="space-y-3">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="ativa" defaultChecked={props.ativa} className="h-4 w-4" /> Agente pode fazer pré-reservas deste imóvel
      </label>
      <label className="block text-xs font-semibold">Segurar as datas por (horas, até você confirmar)
        <input name="horas" type="number" min={1} max={72} defaultValue={props.horas} className={input} />
      </label>
      <p className="text-xs font-semibold">Pix para receber (reserva direta e extras)</p>
      <div className="grid grid-cols-3 gap-2">
        <label className="block text-xs">Tipo
          <select name="pixTipo" defaultValue={props.pixTipo} className={input}>
            <option value="">—</option><option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="email">E-mail</option><option value="phone">Telefone</option><option value="random">Aleatória</option>
          </select>
        </label>
        <label className="col-span-2 block text-xs">Chave Pix<input name="pixChave" defaultValue={props.pixChave} className={input} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs">Nome do titular<input name="pixTitular" maxLength={25} defaultValue={props.pixTitular} className={input} /></label>
        <label className="block text-xs">Cidade<input name="pixCidade" maxLength={15} defaultValue={props.pixCidade} className={input} /></label>
      </div>
      <button className={botao} disabled={busy}>Salvar</button>
    </form>
  )
}

export function NovoExtra({ propertyId, tipos, parceiros }: { propertyId: string; tipos: readonly { value: string; label: string }[]; parceiros: { id: string; nome: string }[] }) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  return (
    <form
      action={(fd) => start(async () => toast({ title: await salvarExtra(propertyId, fd) }))}
      className="grid grid-cols-2 gap-2 rounded-2xl bg-[#F8FAFC] p-3"
    >
      <label className="col-span-1 block text-xs">Tipo
        <select name="tipo" className={input}>{tipos.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
      </label>
      <label className="col-span-1 block text-xs">Preço (R$)<input name="preco" inputMode="decimal" placeholder="80,00" className={input} /></label>
      <label className="col-span-2 block text-xs">Nome<input name="nome" maxLength={80} placeholder="Ex.: Transfer do aeroporto" className={input} /></label>
      <label className="col-span-2 block text-xs">Descrição (o agente usa para explicar)<input name="descricao" maxLength={300} className={input} /></label>
      {parceiros.length > 0 && (
        <label className="col-span-2 block text-xs">Parceiro do guia (opcional)
          <select name="partnerId" className={input}><option value="">—</option>{parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
        </label>
      )}
      <button className={`${botao} col-span-2`} disabled={busy}>Adicionar extra</button>
    </form>
  )
}

export function BotaoAcao({ label, tom = 'neutro', acao }: { label: string; tom?: 'ok' | 'perigo' | 'neutro'; acao: () => Promise<string> }) {
  const [busy, start] = useTransition()
  const { toast } = useToast()
  const cls = tom === 'ok' ? 'bg-emerald-600 text-white' : tom === 'perigo' ? 'bg-red-50 text-red-700' : 'bg-[#F1F5F9]'
  return (
    <button type="button" disabled={busy} onClick={() => start(async () => toast({ title: await acao() }))} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${cls} disabled:opacity-50`}>
      {label}
    </button>
  )
}

