import type { Tx } from './db.ts';
import type { MeUser, PublicUser } from '../shared/types.ts';

export const USER_COLUMNS = 'u.id, u.username, u.display_name, u.avatar_face, u.avatar_color, u.xp, u.equipped';

export const toPublicUser = (r: any): PublicUser => ({
  id: r.id,
  username: r.username,
  displayName: r.display_name,
  avatar: { face: r.avatar_face, color: r.avatar_color },
  xp: r.xp,
  look: r.equipped ?? {},
});

export async function findUser(db: Tx, id: string): Promise<PublicUser | null> {
  const { rows } = await db.query(`select ${USER_COLUMNS} from lenkabphuean.users u where u.id = $1`, [id]);
  return rows[0] ? toPublicUser(rows[0]) : null;
}

/** ข้อมูลที่เห็นได้เฉพาะเจ้าของบัญชี */
export async function findMe(db: Tx, id: string): Promise<MeUser | null> {
  const { rows } = await db.query(`select ${USER_COLUMNS}, u.coins, u.recovery_hash is not null as recovery from lenkabphuean.users u where u.id = $1 and u.suspended_at is null`, [id]);
  return rows[0] ? { ...toPublicUser(rows[0]), coins: rows[0].coins, hasRecovery: rows[0].recovery } : null;
}

/** มีฝ่ายใดฝ่ายหนึ่งบล็อกอีกฝ่ายอยู่หรือไม่ */
export async function blockedWith(db: Tx, id: string): Promise<Set<string>> {
  const { rows } = await db.query('select case when blocker_id = $1::uuid then blocked_id else blocker_id end as id from lenkabphuean.blocks where blocker_id = $1::uuid or blocked_id = $1::uuid', [id]);
  return new Set(rows.map((r) => r.id));
}

export const areFriends = async (db: Tx, a: string, b: string) => {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const { rows } = await db.query(
    'select 1 from lenkabphuean.friendships where user_a = $1 and user_b = $2 and accepted_at is not null', [lo, hi]);
  return rows.length > 0;
};

export async function friendIds(db: Tx, id: string): Promise<string[]> {
  const { rows } = await db.query(
    `select case when user_a = $1::uuid then user_b else user_a end as id
     from lenkabphuean.friendships where (user_a = $1::uuid or user_b = $1::uuid) and accepted_at is not null`, [id]);
  return rows.map((r) => r.id);
}

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
