// Datas reais com fonte. Feriados nacionais vêm da BrasilAPI (não estão aqui).
// Cruz (IBGE 2304251): nenhum feriado municipal confirmado em fonte pública na pesquisa de dez/2026 —
// cadastrar pela tela Admin > Datas especiais quando a prefeitura confirmar.
import { addDays } from '@/lib/agenda'
import { pascoa } from './calendario'

export const IBGE = {
  FORTALEZA: '2304400',
  JIJOCA_DE_JERICOACOARA: '2307254',
  CRUZ: '2304251',
} as const

type Regra = {
  nome: string
  tipo: 'ESTADUAL' | 'MUNICIPAL' | 'EVENTO_FIXO'
  uf: string
  codigoIbge: string
  categoria: 'FERIADO' | 'REVEILLON_CARNAVAL' | 'EVENTO_GRANDE'
  fonte: string
  link?: string
  /** dia fixo [mês, dia] */
  dia?: [number, number]
  /** deslocamentos (em dias) a partir do domingo de Páscoa */
  pascoa?: number[]
  /** só nestes anos (lei de efeito único) */
  anos?: number[]
  /** dias fixos [mês, dia][] */
  dias?: [number, number][]
}

export const CATALOGO: Regra[] = [
  {
    nome: 'Data Magna do Ceará',
    tipo: 'ESTADUAL', uf: 'CE', codigoIbge: '', categoria: 'FERIADO', dia: [3, 25],
    fonte: 'Feriado estadual do Ceará (abolição da escravatura no CE, 1884)',
    link: 'https://diariodonordeste.verdesmares.com.br/opiniao/colunistas/germano-ribeiro/dia-19-de-marco-e-feriado-ou-ponto-facultativo-entenda-a-regra-para-feriados-religiosos-1.3490281',
  },
  {
    nome: 'Dia de São José',
    tipo: 'MUNICIPAL', uf: 'CE', codigoIbge: IBGE.FORTALEZA, categoria: 'FERIADO', dia: [3, 19],
    fonte: 'Lei Municipal de Fortaleza nº 8.796/2003',
    link: 'https://diariodonordeste.verdesmares.com.br/opiniao/colunistas/germano-ribeiro/dia-19-de-marco-e-feriado-ou-ponto-facultativo-entenda-a-regra-para-feriados-religiosos-1.3490281',
  },
  {
    nome: 'Nossa Senhora da Assunção',
    tipo: 'MUNICIPAL', uf: 'CE', codigoIbge: IBGE.FORTALEZA, categoria: 'FERIADO', dia: [8, 15],
    fonte: 'Feriado municipal de Fortaleza (padroeira)',
    link: 'https://www.opovo.com.br/noticias/fortaleza/2025/08/01/15-de-agosto-e-feriado-em-fortaleza-saiba-o-que-o-dia-significa.html',
  },
  {
    nome: '300 anos de Fortaleza',
    tipo: 'MUNICIPAL', uf: 'CE', codigoIbge: IBGE.FORTALEZA, categoria: 'FERIADO', dia: [4, 13], anos: [2026],
    fonte: 'Lei Municipal de Fortaleza nº 11.649/2026 (somente 2026)',
    link: 'https://diariodonordeste.verdesmares.com.br/pontopoder/camara-de-fortaleza-aprova-feriado-de-13-de-abril-em-comemoracao-aos-300-anos-da-capital-1.3755584',
  },
  {
    nome: 'Santa Luzia (padroeira)',
    tipo: 'MUNICIPAL', uf: 'CE', codigoIbge: IBGE.JIJOCA_DE_JERICOACOARA, categoria: 'FERIADO', dia: [12, 13],
    fonte: 'Lei Municipal de Jijoca de Jericoacoara nº 535/2018',
    link: 'https://www.jijocadejericoacoara.ce.gov.br/informa/889/hoje-13-de-dezembro-feriado-municipal-em-comemora-',
  },
  {
    nome: 'Aniversário de Jijoca de Jericoacoara',
    tipo: 'MUNICIPAL', uf: 'CE', codigoIbge: IBGE.JIJOCA_DE_JERICOACOARA, categoria: 'FERIADO', dia: [3, 6],
    fonte: 'Calendário de feriados municipais (iFeriados) — conferir lei municipal',
    link: 'https://www.iferiados.com.br/feriados/2025/regionais/ce/jijoca-de-jericoaroara',
  },
  {
    nome: 'Réveillon',
    tipo: 'EVENTO_FIXO', uf: '', codigoIbge: '', categoria: 'REVEILLON_CARNAVAL', dias: [[12, 30], [12, 31]],
    fonte: 'Data fixa (virada do ano, 31/12)',
  },
  {
    nome: 'Período de Carnaval',
    tipo: 'EVENTO_FIXO', uf: '', codigoIbge: '', categoria: 'REVEILLON_CARNAVAL', pascoa: [-51, -50, -49, -48, -47],
    fonte: 'Calendário móvel: sexta a terça de Carnaval (Páscoa − 47 dias)',
  },
]

export type LinhaCatalogo = Omit<Regra, 'dia' | 'dias' | 'pascoa' | 'anos'> & { data: string; ano: number }

export function catalogoDoAno(ano: number): LinhaCatalogo[] {
  const out: LinhaCatalogo[] = []
  for (const { dia, dias, pascoa: offsets, anos, ...r } of CATALOGO) {
    if (anos && !anos.includes(ano)) continue
    const datas = [
      ...(dia ? [dia] : []),
      ...(dias ?? []),
    ].map(([m, d]) => `${ano}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
    if (offsets) datas.push(...offsets.map((o) => addDays(pascoa(ano), o)))
    for (const data of datas) out.push({ ...r, data, ano })
  }
  return out
}
