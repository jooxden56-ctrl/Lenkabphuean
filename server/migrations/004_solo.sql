-- ผลของเกมเล่นคนเดียว หนึ่งแถวต่อหนึ่งรอบที่เซิร์ฟเวอร์คิดคะแนนแล้ว
create table lenkabphuean.solo_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references lenkabphuean.users (id) on delete cascade,
  game_id text not null,
  score integer not null,
  detail text not null,
  ended_at timestamptz not null default now()
);
create index solo_runs_top on lenkabphuean.solo_runs (game_id, score desc);
create index solo_runs_user on lenkabphuean.solo_runs (user_id, game_id, score desc);
alter table lenkabphuean.solo_runs enable row level security;
