import type { User } from '@supabase/supabase-js'
import { prisma } from '@/lib/prisma'

export async function getLoginProfile(user: User) {
  const profile = await prisma.user.findUnique({
    where: { supabaseId: user.id },
    select: {
      id: true, name: true, email: true, role: true, avatarUrl: true, language: true,
      managedProperties: {
        where: { active: true, role: 'ANFITRIAO', property: { active: true } },
        take: 1,
        select: { id: true },
      },
    },
  })

  if (!profile) return { profile: null, needsInvite: true }
  const { managedProperties, ...account } = profile
  const googleAccount = user.app_metadata.provider === 'google' ||
    user.identities?.some(identity => identity.provider === 'google')
  const needsInvite = (account.role === 'HOSPEDE' && Boolean(googleAccount)) ||
    (account.role === 'ANFITRIAO' && managedProperties.length === 0)
  return { profile: account, needsInvite }
}
