import { z } from 'zod'
import { PropertyType } from '@prisma/client'

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : null))

const time = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido (use HH:MM).')

export const propertySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do imóvel.').max(120),
  description: optionalText,
  type: z.enum(PropertyType, { error: 'Tipo de imóvel inválido.' }),
  ownerId: z.string().min(1, 'Selecione o proprietário.'),
  maxGuests: z.coerce.number().int('Hóspedes deve ser um número inteiro.').min(1, 'Mínimo de 1 hóspede.').max(100),
  address: z.string().trim().min(1, 'Informe o endereço.'),
  city: z.string().trim().min(1, 'Informe a cidade.'),
  state: z.string().trim().min(1, 'Informe o estado.').max(40),
  zipCode: optionalText,
  ibgeCode: optionalText.refine((v) => v === null || /^\d{7}$/.test(v), 'Município inválido (código IBGE).'),
  coverImageUrl: optionalText.refine(
    (v) => v === null || /^https?:\/\//i.test(v),
    'A foto de capa precisa ser um link http(s).',
  ),
  checkInTime: time,
  checkOutTime: time,
  rules: optionalText,
  wifiName: optionalText,
  wifiPassword: optionalText,
  deliveryInstructions: optionalText,
})

export type PropertyInput = z.input<typeof propertySchema>

export const firstPropertySchema = propertySchema.pick({
  name: true, type: true, address: true, city: true, state: true, ibgeCode: true, maxGuests: true,
})
