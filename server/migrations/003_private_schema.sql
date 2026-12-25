-- มีเพียงเซิร์ฟเวอร์เกม (เจ้าของตาราง) ที่อ่านเขียนได้ ถึงจะมีคนเปิด schema นี้ให้ Data API ภายหลังก็ตาม
revoke all on schema lenkabphuean from public;
alter table lenkabphuean.schema_migrations enable row level security;
alter table lenkabphuean.users enable row level security;
alter table lenkabphuean.player_stats enable row level security;
alter table lenkabphuean.matches enable row level security;
alter table lenkabphuean.match_players enable row level security;
alter table lenkabphuean.friendships enable row level security;
alter table lenkabphuean.direct_messages enable row level security;
alter table lenkabphuean.quiz_questions enable row level security;

-- foreign key ที่ยังไม่มีดัชนี
create index friendships_requested_by on lenkabphuean.friendships (requested_by);
create index direct_messages_sender on lenkabphuean.direct_messages (sender_id);
