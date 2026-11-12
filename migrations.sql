-- ============================================================
-- Helaglobe Learning Lab — Migration completa
-- Aggiornata: 2026-05-11
-- ============================================================

-- ── Extensions ────────────────────────────────────────────────────────────────
create extension if not exists "uuid-ossp";

-- ── 1. USER PROFILES ──────────────────────────────────────────────────────────
-- Profili utente con flag admin, collegati a auth.users

create table if not exists user_profiles (
  id       uuid primary key references auth.users(id) on delete cascade,
  is_admin boolean default false
);

alter table user_profiles enable row level security;

create policy "utente legge proprio profilo"
  on user_profiles for select to authenticated
  using (id = auth.uid());

create policy "insert libero per trigger"
  on user_profiles for insert
  with check (true);

-- Trigger: crea profilo automaticamente alla registrazione
create or replace function handle_new_user()
returns trigger as $$
begin
  insert into user_profiles (id, is_admin)
  values (new.id, false)
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ── 2. UCB SESSIONS ───────────────────────────────────────────────────────────
-- Sessioni di navigazione individuale dei casi clinici

create table if not exists ucb_sessions (
  id         uuid primary key default gen_random_uuid(),
  username   text not null,
  story_slug text not null,
  started_at timestamptz not null default now(),
  ended_at   timestamptz,
  completed  boolean not null default false,
  user_id    uuid references auth.users(id)   -- nullable, aggiunto in seguito
);

alter table ucb_sessions enable row level security;

create policy "authenticated può gestire proprie sessioni ucb"
  on ucb_sessions for all to authenticated
  using (true) with check (true);

-- ── 3. UCB EVENTS ─────────────────────────────────────────────────────────────
-- Eventi di navigazione per ogni scena visitata

create table if not exists ucb_events (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references ucb_sessions(id) on delete cascade,
  scene_id      text not null,
  scene_type    text,
  choice_text   text,
  entered_at    timestamptz not null default now(),
  time_on_scene integer
);

alter table ucb_events enable row level security;

create policy "authenticated può gestire propri eventi ucb"
  on ucb_events for all to authenticated
  using (true) with check (true);

-- ── 4. LIVE SESSIONS ──────────────────────────────────────────────────────────
-- Sessioni live di voto gestite dagli admin durante presentazioni

create table if not exists live_sessions (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  story_slug    text not null,
  scene_id      text,                        -- scena decisionale corrente
  voting_open   boolean default false,       -- voto aperto/chiuso
  revealed      boolean default false,       -- risultati rivelati
  created_at    timestamptz default now(),
  created_by    uuid references auth.users(id),
  current_round integer default 1,          -- round corrente (per storico)
  reset_at      timestamptz                 -- timestamp dell'ultimo reset voti
);

alter table live_sessions enable row level security;

create policy "admin gestisce sessioni live"
  on live_sessions for all to authenticated
  using (exists (
    select 1 from user_profiles
    where id = auth.uid() and is_admin = true
  ))
  with check (exists (
    select 1 from user_profiles
    where id = auth.uid() and is_admin = true
  ));

create policy "tutti leggono sessioni live"
  on live_sessions for select to anon, authenticated
  using (true);

-- Abilita realtime
alter publication supabase_realtime add table live_sessions;

-- ── 5. LIVE VOTES ─────────────────────────────────────────────────────────────
-- Voti dei partecipanti per ogni domanda della sessione live.
-- I voti NON vengono mai cancellati — il reset usa reset_key per distinguere i cicli.
-- In modalità hybrid+multi ogni scelta selezionata genera una riga separata
-- (stesso user_id, stesso reset_key, choice_id diverso).

create table if not exists live_votes (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid references live_sessions(id) on delete cascade,
  scene_id         text,
  user_id          uuid references auth.users(id),
  participant_name text not null,
  choice_id        text not null,
  choice_text      text not null,
  voted_at         timestamptz default now(),
  round            integer default 1,
  reset_key        text                       -- reset_at ISO string o 'initial'
);

alter table live_votes enable row level security;

create policy "autenticati inseriscono voto"
  on live_votes for insert to authenticated
  with check (true);

create policy "autenticati leggono voti"
  on live_votes for select to authenticated
  using (true);

create policy "admin cancella voti"
  on live_votes for delete to authenticated
  using (exists (
    select 1 from user_profiles
    where id = auth.uid() and is_admin = true
  ));

-- Indice unique: un voto per utente per scena per ciclo PER scelta
-- (include choice_id per supportare selezione multipla in modalità hybrid+multi)
create unique index live_votes_session_scene_user_resetkey_unique
  on live_votes (session_id, scene_id, user_id, reset_key, choice_id);

-- Indici di performance
create index idx_live_votes_session_scene on live_votes (session_id, scene_id);
create index idx_live_votes_user_session  on live_votes (user_id, session_id);

-- Abilita realtime
alter publication supabase_realtime add table live_votes;

-- ── 6. LIVE OPEN ANSWERS ──────────────────────────────────────────────────────
-- Risposte libere per modalità "open" e campo "Altro" in modalità "hybrid".
-- Usate anche per la word cloud nel pannello moderatore.

create table if not exists live_open_answers (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid references live_sessions(id) on delete cascade,
  scene_id         text not null,
  user_id          uuid references auth.users(id),
  participant_name text,
  answer           text not null,
  submitted_at     timestamptz default now(),
  round            integer default 1
);

alter table live_open_answers enable row level security;

create policy "autenticati inseriscono risposta"
  on live_open_answers for insert to authenticated
  with check (true);

create policy "autenticati leggono risposte"
  on live_open_answers for select to authenticated
  using (true);

-- Abilita realtime
alter publication supabase_realtime add table live_open_answers;

-- ── 7. FORM SUBMISSIONS ───────────────────────────────────────────────────────

create table if not exists form_submissions (
  id         uuid primary key default gen_random_uuid(),
  form_name  text not null,
  page       text not null,
  data       jsonb,
  created_at timestamptz default now()
);

-- ── 8. PAGE VIEWS ─────────────────────────────────────────────────────────────

create table if not exists page_views (
  id         uuid primary key default gen_random_uuid(),
  page       text not null,
  created_at timestamptz default now(),
  user_agent text,
  referrer   text
);

-- ── Popolamento profili utenti esistenti ──────────────────────────────────────
-- Da eseguire una sola volta dopo la migration per utenti già presenti
insert into user_profiles (id, is_admin)
select id, false from auth.users
on conflict (id) do nothing;

-- ── Flag admin ────────────────────────────────────────────────────────────────
-- Personalizzare con le email reali prima di eseguire:
-- update user_profiles set is_admin = true
-- where id = (select id from auth.users where email = 'admin@esempio.it');

-- ── 9. PERMESSI: STORY ACCESS E SUPER ADMIN ─────────────────────────────────
-- Ruoli:
--   super admin  user_profiles.is_super_admin: gestisce le persone (/admin/utenti)
--   admin        user_profiles.is_admin: vede tutte le storie e gestisce le sessioni live
--   referente    righe in story_access: vede e gioca solo le storie assegnate
-- story_access e user_profiles si modificano solo lato server (service role,
-- /admin/utenti): nessuna policy di scrittura per gli utenti.
-- Idempotente: si può rieseguire.

alter table user_profiles add column if not exists is_super_admin boolean default false;

create table if not exists story_access (
  email      text not null,
  story_slug text not null,
  created_at timestamptz default now(),
  primary key (email, story_slug)
);

alter table story_access enable row level security;

drop policy if exists "utente legge i propri accessi storia" on story_access;
create policy "utente legge i propri accessi storia"
  on story_access for select to authenticated
  using (email = auth.jwt()->>'email');

drop policy if exists "admin gestisce accessi storia" on story_access;

-- Le sessioni live e il reset voti restano solo agli admin
-- (annulla l'estensione a story_access di una versione precedente).
drop policy if exists "admin o accesso storia gestisce sessioni live" on live_sessions;
drop policy if exists "admin gestisce sessioni live" on live_sessions;
create policy "admin gestisce sessioni live"
  on live_sessions for all to authenticated
  using (exists (select 1 from user_profiles where id = auth.uid() and is_admin = true))
  with check (exists (select 1 from user_profiles where id = auth.uid() and is_admin = true));

drop policy if exists "admin o accesso storia cancella voti" on live_votes;
drop policy if exists "admin cancella voti" on live_votes;
create policy "admin cancella voti"
  on live_votes for delete to authenticated
  using (exists (select 1 from user_profiles where id = auth.uid() and is_admin = true));

-- Elenco per /admin/utenti: admin + chi ha storie assegnate (anche senza account).
-- Solo service role: il controllo super admin lo fa il server prima di chiamarla.
create or replace function persone_con_accesso()
returns table (user_id uuid, email text, nome text, ultimo_accesso timestamptz,
               is_admin boolean, is_super_admin boolean, storie text[])
language sql stable security definer set search_path = public as $$
  with e as (
    select lower(u.email) as email from user_profiles p join auth.users u on u.id = p.id where p.is_admin
    union
    select lower(email) from story_access
  )
  select u.id, e.email,
         coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'),
         u.last_sign_in_at,
         coalesce(p.is_admin, false), coalesce(p.is_super_admin, false),
         coalesce((select array_agg(sa.story_slug order by sa.story_slug)
                   from story_access sa where lower(sa.email) = e.email), '{}')
  from e
  left join auth.users u on lower(u.email) = e.email
  left join user_profiles p on p.id = u.id
  order by 3 nulls last, 2;
$$;
revoke execute on function persone_con_accesso() from public, anon, authenticated;
grant execute on function persone_con_accesso() to service_role;
