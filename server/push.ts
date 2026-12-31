import { createCipheriv, createDecipheriv, createECDH, createPrivateKey, createPublicKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';
import type { Db } from './db.ts';
import { UserError } from './errors.ts';

/** แจ้งเตือนผ่าน Web Push (RFC 8291 เข้ารหัสเนื้อหา, RFC 8292 ยืนยันตัวเซิร์ฟเวอร์) */
export interface PushMessage { title: string; body: string; url: string; tag: string }
interface Subscription { endpoint: string; p256dh: string; auth: string }

/** ส่งได้เฉพาะบริการของเบราว์เซอร์จริง กันคนใส่ที่อยู่อื่นให้เซิร์ฟเวอร์ยิงออกไป */
const SERVICES = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
function allowed(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && SERVICES.some((s) => s.test(u.hostname));
  } catch { return false; }
}

const b64 = (v: Uint8Array | ArrayBuffer) => Buffer.from(v as ArrayBuffer).toString('base64url');
const hkdf = (salt: Buffer, key: Buffer, info: Buffer, length: number) => Buffer.from(hkdfSync('sha256', key, salt, info, length));

function contentKeys(secret: Buffer, auth: Buffer, salt: Buffer, receiver: Buffer, sender: Buffer) {
  const ikm = hkdf(auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), receiver, sender]), 32);
  return { key: hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce: hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12) };
}
export function encrypt(sub: Subscription, text: string): Buffer {
  const receiver = Buffer.from(sub.p256dh, 'base64url'), ecdh = createECDH('prime256v1'), sender = ecdh.generateKeys(), salt = randomBytes(16);
  const { key, nonce } = contentKeys(ecdh.computeSecret(receiver), Buffer.from(sub.auth, 'base64url'), salt, receiver, sender);
  const cipher = createCipheriv('aes-128-gcm', key, nonce), size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([sender.length]), sender, cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
}
/** ฝั่งรับ ใช้ในเทสต์เพื่อตรวจว่าเข้ารหัสถูกมาตรฐาน */
export function decrypt(body: Buffer, receiverKey: ReturnType<typeof createECDH>, auth: Buffer): string {
  const salt = body.subarray(0, 16), n = body[20], sender = body.subarray(21, 21 + n), data = body.subarray(21 + n);
  const { key, nonce } = contentKeys(receiverKey.computeSecret(sender), auth, salt, receiverKey.getPublicKey(), sender);
  const d = createDecipheriv('aes-128-gcm', key, nonce);
  d.setAuthTag(data.subarray(-16));
  const plain = Buffer.concat([d.update(data.subarray(0, -16)), d.final()]);
  return plain.subarray(0, plain.lastIndexOf(2)).toString();
}

export class Push {
  private db: Db;
  private send: typeof fetch;
  private keys: Promise<{ publicKey: string; jwk: object }> | null = null;
  constructor(db: Db, send: typeof fetch = fetch) {
    this.db = db;
    this.send = send;
  }
  /** กุญแจของเซิร์ฟเวอร์ สร้างครั้งแรกแล้วเก็บในฐานข้อมูล ผู้ติดตั้งไม่ต้องตั้งค่าเอง */
  private load() {
    return this.keys ??= (async () => {
      const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const pub = publicKey.export({ format: 'jwk' }), raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x!, 'base64url'), Buffer.from(pub.y!, 'base64url')]);
      await this.db.query("insert into lenkabphuean.server_config (key, value) values ('vapid', $1) on conflict do nothing", [JSON.stringify({ publicKey: b64(raw), jwk: privateKey.export({ format: 'jwk' }) })]);
      return (await this.db.query("select value from lenkabphuean.server_config where key = 'vapid'")).rows[0].value;
    })().catch((err) => { this.keys = null; throw err; });
  }
  publicKey = async () => (await this.load()).publicKey;

  async subscribe(userId: string, body: any) {
    const p256dh = String(body?.keys?.p256dh ?? ''), auth = String(body?.keys?.auth ?? '');
    let ok = allowed(body?.endpoint) && Buffer.from(auth, 'base64url').length === 16;
    try { createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64(Buffer.from(p256dh, 'base64url').subarray(1, 33)), y: b64(Buffer.from(p256dh, 'base64url').subarray(33, 65)) }, format: 'jwk' }); } catch { ok = false; }
    if (!ok) throw new UserError('เบราว์เซอร์นี้เปิดแจ้งเตือนไม่ได้');
    // อุปกรณ์เดียวกันที่เปลี่ยนบัญชี ให้เป็นของบัญชีล่าสุด
    await this.db.query(
      `insert into lenkabphuean.push_subscriptions (endpoint, user_id, p256dh, auth) values ($1, $2, $3, $4)
       on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`, [body.endpoint, userId, p256dh, auth]);
    // เก็บไว้ไม่เกิน 10 อุปกรณ์ล่าสุด
    await this.db.query(
      `delete from lenkabphuean.push_subscriptions where user_id = $1 and endpoint not in
         (select endpoint from lenkabphuean.push_subscriptions where user_id = $1 order by created_at desc limit 10)`, [userId]);
  }
  unsubscribe(userId: string, endpoint: unknown) {
    return this.db.query('delete from lenkabphuean.push_subscriptions where user_id = $1 and endpoint = $2', [userId, String(endpoint ?? '')]);
  }

  /** ส่งไปทุกอุปกรณ์ของผู้ใช้ พลาดได้โดยไม่กระทบงานหลัก */
  async notify(userId: string, message: PushMessage) {
    try {
      const { rows } = await this.db.query('select endpoint, p256dh, auth from lenkabphuean.push_subscriptions where user_id = $1', [userId]);
      if (!rows.length) return;
      const { publicKey, jwk } = await this.load(), key = createPrivateKey({ key: jwk as any, format: 'jwk' });
      await Promise.all(rows.map(async (sub: Subscription) => {
        const part = (o: object) => b64(Buffer.from(JSON.stringify(o)));
        const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://github.com/jooxden56-ctrl/Lenkabphuean' })}`;
        const jwt = `${head}.${b64(sign('sha256', Buffer.from(head), { key, dsaEncoding: 'ieee-p1363' }))}`;
        const res = await this.send(sub.endpoint, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), body: new Uint8Array(encrypt(sub, JSON.stringify(message))),
          headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high', Authorization: `vapid t=${jwt}, k=${publicKey}` },
        });
        // ผู้ใช้ปิดแจ้งเตือนหรือถอนแอปแล้ว
        if (res.status === 404 || res.status === 410) await this.db.query('delete from lenkabphuean.push_subscriptions where endpoint = $1', [sub.endpoint]);
        else if (!res.ok) console.error('[push]', res.status, new URL(sub.endpoint).hostname);
      }));
    } catch (err) { console.error('[push]', (err as Error).message); }
  }
}
