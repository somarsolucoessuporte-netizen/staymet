'use client'

import { useEffect, useState } from 'react'
import { UFS, toUF } from '@/lib/ufs'

type Municipio = { id: string; nome: string }

/**
 * UF + município pela lista oficial do IBGE. Envia no formulário: state (UF), city (nome) e ibgeCode.
 * Cadastros antigos com cidade/estado em texto livre continuam valendo até o anfitrião escolher na lista.
 */
export function MunicipioSelect({
  defaultState,
  defaultCity,
  defaultIbge,
  className = '',
  labelClassName = 'block text-sm font-medium',
}: {
  defaultState?: string | null
  defaultCity?: string | null
  defaultIbge?: string | null
  className?: string
  labelClassName?: string
}) {
  const [uf, setUf] = useState(toUF(defaultState) || '')
  const [lista, setLista] = useState<Municipio[] | null>(null)
  const [erro, setErro] = useState(false)
  const [ibge, setIbge] = useState(defaultIbge ?? '')
  const [cidade, setCidade] = useState(defaultCity ?? '')

  useEffect(() => {
    if (!uf) return
    let vivo = true
    setLista(null)
    setErro(false)
    fetch(`/api/ibge/municipios/${uf}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((l: Municipio[]) => {
        if (!vivo) return
        setLista(l)
        // cadastro antigo: tenta casar o nome digitado com a lista oficial
        if (!ibge && cidade) {
          const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
          const achou = l.find((m) => n(m.nome) === n(cidade))
          if (achou) setIbge(achou.id)
        }
      })
      .catch(() => vivo && setErro(true))
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uf])

  return (
    <div className="grid grid-cols-[6rem_1fr] gap-3">
      <label className={labelClassName}>
        UF*
        <select
          name="state"
          required
          value={uf}
          onChange={(e) => {
            setUf(e.target.value)
            setIbge('')
          }}
          className={className}
        >
          <option value="">—</option>
          {UFS.map(([sigla, nome]) => (
            <option key={sigla} value={sigla} title={nome}>{sigla}</option>
          ))}
        </select>
      </label>
      <label className={labelClassName}>
        Município*
        {erro || !lista ? (
          // IBGE fora do ar (ou carregando): aceita o nome digitado, sem código
          <input
            name="city"
            required
            value={cidade}
            onChange={(e) => setCidade(e.target.value)}
            placeholder={uf && !erro ? 'Carregando lista do IBGE…' : 'Cidade'}
            className={className}
          />
        ) : (
          <select
            name="city"
            required
            value={lista.find((m) => m.id === ibge)?.nome ?? ''}
            onChange={(e) => {
              const m = lista.find((x) => x.nome === e.target.value)
              setIbge(m?.id ?? '')
              setCidade(m?.nome ?? '')
            }}
            className={className}
          >
            <option value="">{cidade && !ibge ? `${cidade} (escolha na lista)` : 'Escolha o município'}</option>
            {lista.map((m) => (
              <option key={m.id} value={m.nome}>{m.nome}</option>
            ))}
          </select>
        )}
      </label>
      <input type="hidden" name="ibgeCode" value={ibge} />
    </div>
  )
}
