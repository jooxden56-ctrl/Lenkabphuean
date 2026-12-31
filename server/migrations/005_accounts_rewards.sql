alter table lenkabphuean.users
  -- sha256 ของรหัสกู้บัญชีที่สุ่มให้ ตัวรหัสจริงแสดงให้เจ้าของเห็นครั้งเดียว
  add column recovery_hash text,
  add column suspended_at timestamptz,
  add column coins integer not null default 0 check (coins >= 0),
  add column equipped jsonb not null default '{}',
  add column streak integer not null default 0,
  add column streak_day date;

create table lenkabphuean.blocks (
  blocker_id uuid not null references lenkabphuean.users (id) on delete cascade,
  blocked_id uuid not null references lenkabphuean.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on lenkabphuean.blocks (blocked_id);

create table lenkabphuean.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references lenkabphuean.users (id) on delete cascade,
  target_id uuid not null references lenkabphuean.users (id) on delete cascade,
  reason text not null,
  note text not null default '',
  -- ข้อความล่าสุดของผู้ถูกรายงานในห้องเดียวกัน ณ เวลาที่รายงาน
  evidence jsonb not null default '[]',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index reports_open on lenkabphuean.reports (created_at) where resolved_at is null;
create index reports_reporter on lenkabphuean.reports (reporter_id);
create index reports_target on lenkabphuean.reports (target_id);

create table lenkabphuean.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references lenkabphuean.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user on lenkabphuean.push_subscriptions (user_id);

-- ค่าที่เซิร์ฟเวอร์สร้างเองครั้งแรก เช่น กุญแจแจ้งเตือน
create table lenkabphuean.server_config (key text primary key, value jsonb not null);

-- ตัวนับของผู้เล่น แยกรายวัน และยอดรวมตลอดกาลเก็บที่วัน 1970-01-01
create table lenkabphuean.progress (
  user_id uuid not null references lenkabphuean.users (id) on delete cascade,
  day date not null,
  metric text not null,
  value integer not null,
  primary key (user_id, day, metric)
);
create table lenkabphuean.mission_claims (
  user_id uuid not null references lenkabphuean.users (id) on delete cascade,
  day date not null,
  mission_id text not null,
  primary key (user_id, day, mission_id)
);
create table lenkabphuean.user_achievements (
  user_id uuid not null references lenkabphuean.users (id) on delete cascade,
  achievement_id text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);
create table lenkabphuean.user_items (
  user_id uuid not null references lenkabphuean.users (id) on delete cascade,
  item_id text not null,
  bought_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table lenkabphuean.challenges (
  code text primary key,
  user_id uuid not null references lenkabphuean.users (id) on delete cascade,
  game_id text not null,
  seed integer not null,
  score integer not null,
  detail text not null,
  created_at timestamptz not null default now()
);
create index challenges_user on lenkabphuean.challenges (user_id);
alter table lenkabphuean.solo_runs
  add column seed integer,
  add column daily date,
  add column challenge_code text references lenkabphuean.challenges (code) on delete set null;
create index solo_runs_daily on lenkabphuean.solo_runs (daily, score desc) where daily is not null;
create index solo_runs_challenge on lenkabphuean.solo_runs (challenge_code, score desc) where challenge_code is not null;

-- ให้คนที่เล่นมาก่อนได้ยอดสะสมเดิม
insert into lenkabphuean.progress (user_id, day, metric, value)
  select user_id, date '1970-01-01', 'play', sum(played)::int from lenkabphuean.player_stats group by user_id having sum(played) > 0
  union all select user_id, date '1970-01-01', 'win', sum(wins)::int from lenkabphuean.player_stats group by user_id having sum(wins) > 0
  union all select user_id, date '1970-01-01', 'solo', count(*)::int from lenkabphuean.solo_runs group by user_id;

alter table lenkabphuean.blocks enable row level security;
alter table lenkabphuean.reports enable row level security;
alter table lenkabphuean.push_subscriptions enable row level security;
alter table lenkabphuean.server_config enable row level security;
alter table lenkabphuean.progress enable row level security;
alter table lenkabphuean.mission_claims enable row level security;
alter table lenkabphuean.user_achievements enable row level security;
alter table lenkabphuean.user_items enable row level security;
alter table lenkabphuean.challenges enable row level security;
