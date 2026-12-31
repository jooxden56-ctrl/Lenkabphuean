import { readFile } from 'node:fs/promises';
import type { Request } from 'express';
import type { Db } from './db.ts';
import { SOLO } from '../shared/solo/index.ts';

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** หน้าเว็บพร้อมข้อความและภาพตัวอย่างที่ LINE หรือแอปแชตแสดงเมื่อส่งลิงก์ */
export async function sharePage(db: Db, dist: string, req: Request) {
  const html = await readFile(`${dist}index.html`, 'utf8'), [, page, arg = ''] = req.path.split('/');
  let title = 'Lenkabphuean เล่นกับเพื่อน', text = 'เปิดห้อง ส่งรหัสให้เพื่อน แล้วเล่นเกมด้วยกันแบบเรียลไทม์ 2–8 คน', image = 'home';
  if (page === 'c' && /^[A-Z0-9]{8}$/i.test(arg)) {
    const { rows: [c] } = await db.query('select c.game_id, c.score, u.display_name from lenkabphuean.challenges c join lenkabphuean.users u on u.id = c.user_id where c.code = upper($1)', [arg]);
    const game = SOLO.find((g) => g.id === c?.game_id);
    if (game) { title = `${c.display_name} ท้าคุณเล่น${game.name}`; text = `ทำได้ ${c.score.toLocaleString('en-US')} แต้ม แซงให้ได้ในด่านเดียวกัน`; image = game.id; }
  } else if (page === 'room' && /^[A-Z0-9]{5}$/i.test(arg)) { title = `มาเล่นด้วยกันในห้อง ${arg.toUpperCase()}`; text = 'แตะลิงก์แล้วเข้าห้องได้เลย'; }
  const origin = `${req.protocol}://${req.get('host')}`;
  const tags = `<meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(text)}"><meta property="og:image" content="${escape(origin)}/og/${image}.jpg"><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image">`;
  // ใช้ฟังก์ชันแทนข้อความ เพราะ $ ในชื่อผู้เล่นมีความหมายพิเศษกับ replace
  return html.replace('<!--share-->', () => tags);
}
