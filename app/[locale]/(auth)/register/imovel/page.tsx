import { redirect } from 'next/navigation'
import { AuthCard, authInputClass, authButtonClass } from '@/components/auth/AuthCard'
import { getAuthUser } from '@/lib/supabase/server'
import { getLoginProfile } from '@/lib/login-profile'
import { canRegisterWithGoogle, registerFirstProperty } from '@/lib/first-property'
import { PROPERTY_TYPES } from '@/lib/property-types'
import { MunicipioSelect } from '@/components/shared/MunicipioSelect'
import { getRoleDashboard } from '@/lib/utils'

export default async function FirstPropertyPage({ params, searchParams }: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const { locale } = await params
  const user = await getAuthUser()
  if (!user || !canRegisterWithGoogle(user)) redirect(`/${locale}/login`)
  const { profile, needsInvite } = await getLoginProfile(user)
  if (profile && !needsInvite) redirect(getRoleDashboard(profile.role).replace('/pt-BR', `/${locale}`))

  const accountId = user.id
  async function save(form: FormData) {
    'use server'
    const current = await getAuthUser()
    if (!current || current.id !== accountId) redirect(`/${locale}/login`)
    try {
      await registerFirstProperty(current, Object.fromEntries(form))
    } catch {
      redirect(`/${locale}/register/imovel?error=cadastro`)
    }
    redirect(`/${locale}/anfitriao/dashboard`)
  }

  return <AuthCard title="Cadastre seu primeiro imóvel" subtitle={user.email}>
    <form action={save} className="space-y-4">
      {(['name', 'address'] as const).map((field, i) =>
        <label key={field} className="block text-sm font-medium">
          {['Nome do imóvel', 'Endereço'][i]}
          <input name={field} required maxLength={120} className={`block w-full border px-3 ${authInputClass}`} />
        </label>)}
      <MunicipioSelect className={`block w-full border px-3 ${authInputClass}`} />
      <label className="block text-sm font-medium">Tipo de imóvel
        <select name="type" className={`block w-full border px-3 ${authInputClass}`}>
          {PROPERTY_TYPES.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">Capacidade de hóspedes
        <input name="maxGuests" type="number" required min="1" max="100" defaultValue="4" className={`block w-full border px-3 ${authInputClass}`} />
      </label>
      {(await searchParams).error && <p role="alert">Não foi possível concluir o cadastro. Confira os dados e o vínculo da conta antes de tentar novamente.</p>}
      <button type="submit" className={authButtonClass}>Cadastrar imóvel e abrir painel</button>
    </form>
  </AuthCard>
}
