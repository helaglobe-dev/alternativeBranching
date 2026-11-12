'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import stories from '@/public/stories.json'

const PAGINA = '/admin/utenti'
const SLUG_VISIBILI = (stories as { slug: string }[]).map(s => s.slug)
type Ruolo = 'referente' | 'admin' | 'super'

/** Solo il super admin; restituisce la sua email. */
export async function soloSuper() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await supabase.from('user_profiles').select('is_super_admin').eq('id', user.id).single()
  if (!data?.is_super_admin) redirect('/admin')
  return user.email!.toLowerCase()
}

const leggiRuolo = (v: FormDataEntryValue | null): Ruolo => (v === 'admin' || v === 'super' ? v : 'referente')
const leggiStorie = (fd: FormData) => fd.getAll('storie').map(String).filter(s => SLUG_VISIBILI.includes(s))

/** Imposta ruolo e storie (solo tra quelle visibili: le assegnazioni a storie nascoste restano). */
async function applica(userId: string | null, email: string, ruolo: Ruolo, storie: string[]) {
  const db = createAdminClient()
  if (userId) {
    const { error } = await db.from('user_profiles')
      .upsert({ id: userId, is_admin: ruolo !== 'referente', is_super_admin: ruolo === 'super' }, { onConflict: 'id' })
    if (error) throw error
  }
  // ponytail: gli admin vedono già tutto, le loro storie assegnate si azzerano
  const daTenere = ruolo === 'referente' ? storie : []
  await db.from('story_access').delete().eq('email', email).in('story_slug', SLUG_VISIBILI)
  if (daTenere.length) {
    const { error } = await db.from('story_access').insert(daTenere.map(story_slug => ({ email, story_slug })))
    if (error) throw error
  }
}

/**
 * Abilita una persona. Se ha già un account si usa quello, altrimenti si crea (email confermata,
 * senza password): per il primo accesso usa "Password dimenticata" nella pagina di login.
 */
export async function aggiungiPersona(fd: FormData) {
  await soloSuper()
  const email = String(fd.get('email') ?? '').trim().toLowerCase()
  const nome = String(fd.get('nome') ?? '').trim()
  const ruolo = leggiRuolo(fd.get('ruolo'))
  const storie = leggiStorie(fd)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) redirect(`${PAGINA}?errore=email`)
  if (ruolo === 'referente' && storie.length === 0) redirect(`${PAGINA}?errore=storie`)

  const auth = createAdminClient().auth.admin
  let nuovo = true
  let { data } = await auth.createUser({ email, email_confirm: true, user_metadata: nome ? { full_name: nome } : {} })
  if (!data.user) {
    // già registrato: recupera l'utente senza inviare email
    nuovo = false
    const link = await auth.generateLink({ type: 'magiclink', email })
    if (link.error || !link.data.user) redirect(`${PAGINA}?errore=crea`)
    data = { user: link.data.user }
    if (nome && !link.data.user.user_metadata?.full_name)
      await auth.updateUserById(link.data.user.id, { user_metadata: { full_name: nome } })
  }

  try { await applica(data.user!.id, email, ruolo, storie) } catch { redirect(`${PAGINA}?errore=crea`) }
  revalidatePath(PAGINA)
  redirect(`${PAGINA}?ok=${nuovo ? 'creato' : 'aggiunto'}&email=${encodeURIComponent(email)}`)
}

/** Cambia ruolo e storie di una persona già in elenco. Non a sé stessi. */
export async function aggiornaPersona(fd: FormData) {
  const io = await soloSuper()
  const email = String(fd.get('email')).toLowerCase()
  const userId = String(fd.get('user_id') ?? '') || null
  const ruolo = leggiRuolo(fd.get('ruolo'))
  if (email === io) redirect(`${PAGINA}?errore=se-stesso`)
  try { await applica(userId, email, ruolo, leggiStorie(fd)) } catch { redirect(`${PAGINA}?errore=crea`) }
  revalidatePath(PAGINA)
  redirect(`${PAGINA}?ok=salvato`)
}

/** Toglie ruolo admin e tutte le storie assegnate. L'account resta. */
export async function revocaPersona(fd: FormData) {
  const io = await soloSuper()
  const email = String(fd.get('email')).toLowerCase()
  const userId = String(fd.get('user_id') ?? '') || null
  if (email === io) redirect(`${PAGINA}?errore=se-stesso`)
  const db = createAdminClient()
  if (userId) await db.from('user_profiles').update({ is_admin: false, is_super_admin: false }).eq('id', userId)
  await db.from('story_access').delete().eq('email', email)
  revalidatePath(PAGINA)
  redirect(`${PAGINA}?ok=revocato`)
}
