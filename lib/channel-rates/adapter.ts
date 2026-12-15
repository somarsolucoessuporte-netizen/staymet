// Envio de tarifas para os canais (Airbnb, Booking, Vrbo...).
// Hoje: NoOp — o valor vale no Anfitrião Manage e nas reservas diretas. iCal não carrega preço.
// Implementação real prevista: Channex (channel manager com API de ARI — availability, rates, inventory).
// Para trocar: criar ChannexChannelRateAdapter implementando a interface e escolher por CHANNEL_RATE_ADAPTER=channex.

export type PushRatesResult = {
  ok: boolean
  enviados: number
  /** por que não enviou (ex.: sem integração) */
  motivo?: string
}

export interface ChannelRateAdapter {
  readonly nome: string
  /** valores em centavos, um por data (ISO yyyy-mm-dd), mesma ordem de `datas` */
  pushRates(imovelId: string, datas: string[], valores: number[]): Promise<PushRatesResult>
}

export class NoOpChannelRateAdapter implements ChannelRateAdapter {
  readonly nome = 'noop'
  async pushRates(_imovelId: string, datas: string[], valores: number[]): Promise<PushRatesResult> {
    if (datas.length !== valores.length) return { ok: false, enviados: 0, motivo: 'datas e valores com tamanhos diferentes' }
    return { ok: true, enviados: 0, motivo: 'Integração de canais ainda não contratada (Channex).' }
  }
}

export function getChannelRateAdapter(): ChannelRateAdapter {
  switch (process.env.CHANNEL_RATE_ADAPTER) {
    // case 'channex': return new ChannexChannelRateAdapter(...)  — pendente de contrato/credenciais
    default:
      return new NoOpChannelRateAdapter()
  }
}

export const AVISO_TARIFA_CANAIS =
  'Por enquanto o valor vale no Anfitrião Manage e nas reservas diretas. A atualização automática nos canais chega com a integração de canais.'
