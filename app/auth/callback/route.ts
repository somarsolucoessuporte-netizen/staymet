import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getLoginProfile } from '@/lib/login-profile'
import { prisma } from '@/lib/prisma'
import { routing } from '@/i18n/routing'
import { getRoleDashboard } from '@/lib/utils'

/** Só aceita caminhos internos (evita open redirect via ?next=//site-externo) */
function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : null
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const hostSignup = searchParams.get('intent') === 'host-signup'
  const next = safeNext(searchParams.get('next'))
  const localeParam = searchParams.get('locale')
  const locale = routing.locales.includes(localeParam as (typeof routing.locales)[number])
    ? localeParam!
    : routing.defaultLocale

  const loginError = (reason: string) => NextResponse.redirect(`${origin}/${locale}/login?error=${reason}`)

  // Com ?next= é um link de e-mail (ex: recuperação de senha); sem, é login OAuth
  const failReason = next ? 'link_invalido' : 'oauth'
  if (!code) return loginError(failReason)

  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  let authUser = data?.user ?? null
  if (error || !authUser) {
    if (hostSignup) return loginError('oauth')
    // O retorno do Google às vezes chega duas vezes (ou o código já foi trocado):
    // se a sessão já existe, entra normalmente em vez de mostrar erro
    const { data: current } = await supabase.auth.getUser()
    authUser = current.user
    if (!authUser) {
      console.error('[auth/callback] exchangeCodeForSession falhou:', error?.message)
      return loginError(failReason)
    }
  }
  if (next && !hostSignup) return NextResponse.redirect(`${origin}${next}`)

  const { profile, needsInvite } = await getLoginProfile(authUser)
  if (!profile && authUser.email) {
    const existing = await prisma.user.findUnique({
      where: { email: authUser.email },
      select: { id: true },
    })
    if (existing) {
      await supabase.auth.signOut({ scope: 'local' })
      return loginError('oauth_conflict')
    }
  }

  if (hostSignup && (!profile || needsInvite)) {
    return NextResponse.redirect(`${origin}/${locale}/register/imovel`)
  }
  if (!profile || needsInvite) return loginError('convite')
  const destination = getRoleDashboard(profile.role).replace('/pt-BR', `/${locale}`)
  return NextResponse.redirect(`${origin}${destination}`)
}
