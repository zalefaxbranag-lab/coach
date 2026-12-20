-- Notifications de Coach : tables de la fonction coach-push, dans un schéma privé (pas exposé par l'API REST).
-- Ce qui est gardé : l'adresse push du téléphone, l'empreinte de son jeton, et des notifications CHIFFRÉES avec leur heure.
create schema if not exists coach_push;
revoke all on schema coach_push from public;
create table if not exists coach_push.devices (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null,               -- empreinte SHA-256 du jeton de l'appareil (le jeton reste sur le téléphone)
  endpoint text not null,                 -- adresse du service push (Apple pour un iPhone)
  owner boolean not null default false,   -- inscrit avec le code de 5 mots
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  dead_at timestamptz,                    -- le service push a dit que l'abonnement n'existe plus
  test_at timestamptz,
  last_status int,
  last_reason text
);
create table if not exists coach_push.jobs (
  id bigint generated always as identity primary key,
  device_id uuid not null references coach_push.devices(id) on delete cascade,
  due_at timestamptz not null,
  body text not null,                     -- chiffré pour le téléphone (aes128gcm) : illisible ici
  ttl int not null default 3600,
  urgency text not null default 'normal',
  topic text,
  lock_at timestamptz,
  retry_at timestamptz,
  tries int not null default 0,
  sent_at timestamptz,
  status int
);
create index if not exists coach_push_jobs_due on coach_push.jobs (due_at) where sent_at is null;
create index if not exists coach_push_jobs_dev on coach_push.jobs (device_id);
alter table coach_push.devices enable row level security;
alter table coach_push.jobs enable row level security;
revoke all on all tables in schema coach_push from public;
-- Secret de réveil (pg_cron → fonction) : né ici, jamais affiché.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'coach_push_tick', 'Réveil de coach-push par pg_cron')
  where not exists (select 1 from vault.secrets where name = 'coach_push_tick');
