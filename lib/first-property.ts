import type { User } from '@supabase/supabase-js'
import { prisma } from '@/lib/prisma'
import { firstPropertySchema } from '@/lib/property-schema'

export function canRegisterWithGoogle(user: User) {
  return Boolean(user.email && user.email_confirmed_at &&
    (user.app_metadata.provider === 'google' || user.identities?.some(i => i.provider === 'google')))
}

export async function registerFirstProperty(user: User, input: unknown) {
  if (!canRegisterWithGoogle(user)) throw new Error('Use uma conta Google confirmada.')
  const property = firstPropertySchema.parse(input)
  const email = user.email!

  return prisma.$transaction(async tx => {
    // Serializa a primeira criação por identidade, inclusive antes de existir um User.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${user.id}::text, 0))`
    const profile = await tx.user.findUnique({
      where: { supabaseId: user.id },
      include: { managedProperties: { where: { active: true, role: 'ANFITRIAO' }, take: 1 } },
    })
    const link = profile?.managedProperties[0]
    if (profile?.role === 'ANFITRIAO' && link) return link.propertyId
    if (profile && (link || !['HOSPEDE', 'ANFITRIAO'].includes(profile.role))) {
      throw new Error('Confira o vínculo da conta com o gestor.')
    }
    // O e-mail nunca identifica a linha a promover. Uma colisão cancela a transação.
    const account = profile
      ? await tx.user.update({ where: { id: profile.id, role: profile.role }, data: { role: 'ANFITRIAO' } })
      : await tx.user.create({ data: {
          supabaseId: user.id, email, role: 'ANFITRIAO',
          name: String(user.user_metadata.full_name || email.split('@')[0]),
        } })
    const created = await tx.property.create({
      data: { ...property, ownerId: account.id, users: { create: { userId: account.id, role: 'ANFITRIAO' } } },
      select: { id: true },
    })
    return created.id
  })
}
