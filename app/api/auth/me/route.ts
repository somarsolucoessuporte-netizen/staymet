import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getLoginProfile } from '@/lib/login-profile'

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user }, error } = await supabase.auth.getUser()

    if (error || !user) {
      return NextResponse.json({ user: null }, { status: 200 })
    }

    const { profile, needsInvite } = await getLoginProfile(user)
    return NextResponse.json({ ...profile, needsInvite })
  } catch {
    return NextResponse.json({ error: 'Perfil indisponível' }, { status: 503 })
  }
}
