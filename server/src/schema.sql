-- Bol Khata schema. Idempotent: safe to run on every boot.

create table if not exists shop (
  id           integer primary key default 1 check (id = 1),  -- one shop per install
  name         text not null default '',
  language     text not null default 'hi',
  upi_id       text,
  owner_phone  text,
  setup_done   boolean not null default false,
  created_at   timestamptz not null default now()
);

create table if not exists customers (
  id          serial primary key,
  name        text not null,                 -- as the shopkeeper says it: "Sharma ji"
  nickname    text,                          -- tells two Sharmas apart: "gali wale"
  phone       text,
  pay_token   text unique,                   -- public link /p/<token> used in reminders
  created_at  timestamptz not null default now()
);

create table if not exists audio_clips (
  id          serial primary key,
  mime        text not null,
  data        bytea not null,
  duration_ms integer,
  created_at  timestamptz not null default now()
);

create table if not exists entries (
  id               serial primary key,
  customer_id      integer not null references customers(id),
  type             text not null check (type in ('credit', 'payment')),
  amount           integer not null check (amount > 0),
  item             text,
  transcript       text,                      -- exactly what was heard
  audio_url        text,                      -- /api/audio/<id>, the proof in a dispute
  confidence       real,
  status           text not null default 'saved' check (status in ('saved', 'pending')),
  source           text not null default 'voice' check (source in ('voice', 'keypad', 'offline', 'seed')),
  original_amount  integer,                   -- set when "nahi, 420 tha" corrected it
  created_at       timestamptz not null default now(),
  edited_at        timestamptz,
  deleted_at       timestamptz                -- undo is a soft delete: nothing is ever lost
);

create index if not exists entries_customer_idx on entries (customer_id) where deleted_at is null;
create index if not exists entries_created_idx on entries (created_at) where deleted_at is null;

create table if not exists reminders (
  id           serial primary key,
  customer_id  integer not null references customers(id),
  balance      integer not null,
  message      text not null,
  link         text not null,
  channel      text not null,                 -- sms | whatsapp | preview
  status       text not null,                 -- sent | ready | failed
  created_at   timestamptz not null default now()
);

insert into shop (id) values (1) on conflict (id) do nothing;
