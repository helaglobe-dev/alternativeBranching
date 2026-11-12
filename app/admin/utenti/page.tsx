import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import stories from '@/public/stories.json'
import { aggiungiPersona, aggiornaPersona, revocaPersona, soloSuper } from './actions'

export const dynamic = 'force-dynamic'

interface Persona {
  user_id: string | null; email: string; nome: string | null; ultimo_accesso: string | null
  is_admin: boolean; is_super_admin: boolean; storie: string[]
}

const STORIE = stories as { slug: string; title: string }[]
const titolo = (slug: string) => STORIE.find(s => s.slug === slug)?.title ?? `${slug} (nascosta)`

const MESSAGGI: Record<string, [string, boolean]> = {
  creato: ['Account creato. Per il primo accesso la persona va sulla pagina di login, clicca "Password dimenticata?" e riceve un codice via email per scegliere la password.', true],
  aggiunto: ['Persona abilitata: ha già un account, accede con le sue credenziali.', true],
  salvato: ['Permessi aggiornati.', true],
  revocato: ["Accesso revocato. L'account resta, ma non vede più nessuna storia.", true],
  email: ['Email non valida.', false],
  storie: ['Per il ruolo Referente seleziona almeno una storia.', false],
  crea: ['Operazione non riuscita: riprova (hai eseguito la migration?).', false],
  'se-stesso': ['Non puoi cambiare i tuoi permessi.', false],
}

const C = { ink: '#0c2a38', accent: '#0e88a5', muted: '#6b9aaa', line: '#c4e0e9' }
const campo = { padding: '10px 13px', borderRadius: 9, fontSize: 14, border: `1.5px solid ${C.line}`, fontFamily: 'inherit', color: C.ink, background: 'white' } as const
const bottone = { padding: '10px 18px', borderRadius: 9, background: C.accent, color: 'white', border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer' } as const
const card = { background: 'white', borderRadius: 14, padding: 20, boxShadow: '0 2px 10px rgba(0,0,0,0.06)' } as const

function SceltaRuolo({ valore }: { valore: string }) {
  return (
    <select name="ruolo" defaultValue={valore} style={campo} aria-label="Ruolo">
      <option value="referente">Referente (solo storie assegnate)</option>
      <option value="admin">Admin</option>
      <option value="super">Super admin</option>
    </select>
  )
}

function SceltaStorie({ scelte }: { scelte: string[] }) {
  return (
    <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: '6px 16px' }}>
      <legend style={{ fontSize: 12, color: C.muted, marginBottom: 6 }}>Storie visibili (solo per il ruolo Referente)</legend>
      {STORIE.map(s => (
        <label key={s.slug} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: C.ink }}>
          <input type="checkbox" name="storie" value={s.slug} defaultChecked={scelte.includes(s.slug)} /> {s.title}
        </label>
      ))}
    </fieldset>
  )
}

export default async function UtentiPage({ searchParams }: { searchParams: Promise<{ ok?: string; errore?: string; email?: string }> }) {
  const io = await soloSuper()
  const { ok, errore, email } = await searchParams
  const { data, error } = await createAdminClient().rpc('persone_con_accesso')
  const persone = (data ?? []) as Persona[]
  const msg = MESSAGGI[ok ?? errore ?? '']

  return (
    <div style={{ minHeight: '100vh', background: '#f5f0eb', fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ maxWidth: 860, margin: '0 auto', padding: '32px 16px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <Link href="/admin" style={{ fontSize: 12, color: C.muted, textDecoration: 'none' }}>← Sessioni live</Link>
          <h1 style={{ margin: '8px 0 4px', fontSize: 26, fontWeight: 900, color: C.ink }}>Persone e permessi</h1>
          <p style={{ margin: 0, fontSize: 14, color: C.muted, maxWidth: 680 }}>
            <strong>Referente</strong>: vede e gioca solo le storie assegnate. <strong>Admin</strong>: vede tutte le storie e gestisce le sessioni live.
            <strong> Super admin</strong>: in più gestisce le persone ed elimina le sessioni.
          </p>
        </div>

        {msg && (
          <p role={msg[1] ? 'status' : 'alert'} style={{ margin: 0, padding: '10px 14px', borderRadius: 10, fontSize: 14, background: msg[1] ? '#f0fdf4' : '#fef2f2', color: msg[1] ? '#166534' : '#b91c1c' }}>
            {msg[0]}{email ? ` (${email})` : ''}
          </p>
        )}
        {error && <p role="alert" style={{ margin: 0, color: '#b91c1c', fontSize: 14 }}>Impossibile leggere l&apos;elenco: esegui la sezione 9 di migrations.sql su Supabase.</p>}

        <section style={card} aria-labelledby="nuova">
          <h2 id="nuova" style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800, color: C.ink }}>Abilita una persona</h2>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: C.muted }}>Se ha già un account si usa quello, altrimenti viene creato.</p>
          <form action={aggiungiPersona} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <input name="nome" placeholder="Nome e cognome" aria-label="Nome e cognome" autoComplete="off" style={{ ...campo, flex: '1 1 200px' }} />
              <input name="email" type="email" required placeholder="email@esempio.it" aria-label="Email" autoComplete="off" style={{ ...campo, flex: '1 1 220px' }} />
              <SceltaRuolo valore="referente" />
            </div>
            <SceltaStorie scelte={[]} />
            <div><button style={bottone}>Abilita</button></div>
          </form>
        </section>

        <section aria-labelledby="elenco" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 id="elenco" style={{ margin: '8px 0 0', fontSize: 17, fontWeight: 800, color: C.ink }}>Persone abilitate ({persone.length})</h2>
          {persone.map(p => {
            const ruolo = p.is_super_admin ? 'super' : p.is_admin ? 'admin' : 'referente'
            const sonoIo = p.email === io
            return (
              <div key={p.email} style={card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
                  <div>
                    <div style={{ fontWeight: 700, color: C.ink }}>{p.nome ?? p.email}{sonoIo && <span style={{ fontWeight: 400, color: C.muted }}> (tu)</span>}</div>
                    {p.nome && <div style={{ fontSize: 12, color: C.muted }}>{p.email}</div>}
                    <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                      {!p.user_id ? 'Nessun account' : p.ultimo_accesso ? `Ultimo accesso ${new Date(p.ultimo_accesso).toLocaleDateString('it-IT')}` : 'Mai entrato'}
                    </div>
                  </div>
                  {!sonoIo && (
                    <form action={revocaPersona}>
                      <input type="hidden" name="email" value={p.email} />
                      <input type="hidden" name="user_id" value={p.user_id ?? ''} />
                      <button style={{ padding: '6px 12px', borderRadius: 8, background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', fontSize: 12, cursor: 'pointer' }}>Revoca accesso</button>
                    </form>
                  )}
                </div>
                {sonoIo ? (
                  <div style={{ fontSize: 13, color: C.ink }}>Super admin</div>
                ) : (
                  <form action={aggiornaPersona} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <input type="hidden" name="email" value={p.email} />
                    <input type="hidden" name="user_id" value={p.user_id ?? ''} />
                    <div><SceltaRuolo valore={ruolo} /></div>
                    <SceltaStorie scelte={p.storie} />
                    {p.storie.filter(s => !STORIE.some(x => x.slug === s)).length > 0 && (
                      <div style={{ fontSize: 12, color: C.muted }}>
                        Anche su storie nascoste: {p.storie.filter(s => !STORIE.some(x => x.slug === s)).map(titolo).join(', ')}
                      </div>
                    )}
                    <div><button style={{ ...bottone, padding: '8px 14px', fontSize: 12 }}>Salva</button></div>
                  </form>
                )}
              </div>
            )
          })}
        </section>
      </div>
    </div>
  )
}
