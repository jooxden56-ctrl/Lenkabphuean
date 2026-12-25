create table lenkabphuean.users (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  display_name text not null,
  password_hash text not null,
  avatar_face smallint not null default 0,
  avatar_color smallint not null default 0,
  xp integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index users_username_key on lenkabphuean.users (lower(username));

create table lenkabphuean.player_stats (
  user_id uuid not null references lenkabphuean.users (id) on delete cascade,
  game_id text not null,
  rating integer not null default 1000,
  played integer not null default 0,
  wins integer not null default 0,
  primary key (user_id, game_id)
);
create index player_stats_rank on lenkabphuean.player_stats (game_id, rating desc);

create table lenkabphuean.matches (
  id uuid primary key,
  game_id text not null,
  room_code text not null,
  options jsonb not null default '{}',
  started_at timestamptz not null,
  ended_at timestamptz not null default now()
);
create index matches_recent on lenkabphuean.matches (ended_at desc);

create table lenkabphuean.match_players (
  match_id uuid not null references lenkabphuean.matches (id) on delete cascade,
  user_id uuid not null references lenkabphuean.users (id) on delete cascade,
  placement smallint not null,
  score integer not null,
  detail text,
  rating_before integer not null,
  rating_after integer not null,
  xp_gained integer not null,
  primary key (match_id, user_id)
);
create index match_players_user on lenkabphuean.match_players (user_id);

-- เก็บคู่เพื่อนเพียงแถวเดียว โดย user_a < user_b เสมอ
create table lenkabphuean.friendships (
  user_a uuid not null references lenkabphuean.users (id) on delete cascade,
  user_b uuid not null references lenkabphuean.users (id) on delete cascade,
  requested_by uuid not null references lenkabphuean.users (id) on delete cascade,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friendships_b on lenkabphuean.friendships (user_b);

create table lenkabphuean.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references lenkabphuean.users (id) on delete cascade,
  recipient_id uuid not null references lenkabphuean.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index direct_messages_pair on lenkabphuean.direct_messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);
create index direct_messages_unread on lenkabphuean.direct_messages (recipient_id) where read_at is null;

create table lenkabphuean.quiz_questions (
  id integer generated always as identity primary key,
  category text not null,
  question text not null unique,
  -- คำตอบที่ถูกคือช่องแรกเสมอ เกมจะสลับลำดับก่อนแสดง
  choices jsonb not null check (jsonb_array_length(choices) = 4)
);
