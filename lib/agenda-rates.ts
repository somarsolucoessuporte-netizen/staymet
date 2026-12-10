export const rateChannels = ['Airbnb', 'Booking', 'Vrbo', 'Decolar'] as const
export type RateChannel = typeof rateChannels[number]
export type RatePlan = { baseCents: number; adjustments: Record<RateChannel, number> }

export function channelCents(cents: number, percent: number) {
  return Math.round(cents * (10000 + Math.round(percent * 100)) / 10000)
}

export const formatRate = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
