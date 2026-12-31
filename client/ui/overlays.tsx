import { useState, type FormEvent } from 'react';
import { ACHIEVEMENTS, MISSIONS } from '../../shared/rewards.ts';
import { REPORT_REASONS, type PublicUser } from '../../shared/types.ts';
import { api, loadBlocks, refreshFriends, report, setState, toast, useStore } from '../store.ts';
import { go } from '../router.ts';
import { Medal } from './art.tsx';
import { Avatar, Button, Coins, Modal } from './kit.tsx';

export function Rewards() {
  const rewards = useStore((s) => s.rewards);
  return rewards.map((r) => (
    <div className="reward" key={r.id} role="status">
      {r.achievements.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id); return a && <div key={id}><Medal icon={a.icon} tier={a.tier} /><p><small>ได้เหรียญตราใหม่</small><b>{a.name}</b></p></div>; })}
      {r.missions.map((id) => { const m = MISSIONS.flat().find((x) => x.id === id); return m && <div key={id}><svg className="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg><p><small>ภารกิจสำเร็จ กดรับในหน้าแรก</small><b>{m.text}</b></p></div>; })}
      {r.coins > 0 && <p className="reward-coins">ได้รับ <Coins n={r.coins} /></p>}
    </div>
  ));
}

/** รหัสกู้บัญชีแสดงครั้งเดียว ต้องกดยืนยันว่าเก็บแล้วจึงปิดได้ */
export function RecoveryCode() {
  const code = useStore((s) => s.recoveryCode), me = useStore((s) => s.me);
  if (!code || !me) return null;
  const text = `Lenkabphuean\nชื่อผู้ใช้ ${me.username}\nรหัสกู้บัญชี ${code}`;
  return (
    <Modal title="เก็บรหัสกู้บัญชีไว้">
      <p>ถ้าลืมรหัสผ่าน ใช้รหัสนี้ตั้งใหม่ได้ ถ่ายหน้าจอหรือจดไว้ เพราะจะไม่แสดงอีก</p>
      <strong className="recovery">{code}</strong>
      <Button kind="play" onClick={async () => { await navigator.clipboard.writeText(text); toast('คัดลอกแล้ว วางเก็บไว้ในโน้ตของคุณ'); }}>คัดลอก</Button>
      <Button kind="go" onClick={() => setState({ recoveryCode: null })}>เก็บไว้แล้ว</Button>
    </Modal>
  );
}

function ReportForm({ user, done }: { user: PublicUser; done: () => void }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const send = async (e: FormEvent) => {
    e.preventDefault();
    try { await api('POST', `/reports/${user.id}`, { reason, note }); toast('ส่งรายงานแล้ว ขอบคุณที่ช่วยดูแลชุมชน'); done(); } catch (err) { report(err); }
  };
  return (
    <form className="stack" onSubmit={send}>
      <fieldset className="reasons"><legend>เกิดอะไรขึ้น</legend>{REPORT_REASONS.map((r) => <label key={r.value}><input type="radio" name="reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} />{r.label}</label>)}</fieldset>
      <label>รายละเอียด (ไม่ใส่ก็ได้)<textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} /></label>
      <p className="muted">แชตล่าสุดของผู้เล่นคนนี้ในห้องจะแนบไปด้วย</p>
      <button className="btn btn-danger" type="submit" disabled={!reason}>ส่งรายงาน</button>
      <Button onClick={done}>ยกเลิก</Button>
    </form>
  );
}

/** เมนูของผู้เล่นคนอื่น เปิดจากโปรไฟล์ ที่นั่งในห้อง หรือชื่อในแชต */
export function PersonSheet() {
  const user = useStore((s) => s.person), me = useStore((s) => s.me);
  return user && me && user.id !== me.id ? <Sheet key={user.id} user={user} /> : null;
}
function Sheet({ user }: { user: PublicUser }) {
  const friend = useStore((s) => s.friends.find((f) => f.user.id === user.id)), blocked = useStore((s) => s.blocks.includes(user.id)), playing = useStore((s) => s.room?.status === 'playing');
  const [reporting, setReporting] = useState(false);
  const [sure, setSure] = useState(false);
  const close = () => setState({ person: null });
  return (
    <Modal title={reporting ? `รายงาน ${user.displayName}` : user.displayName} onClose={close}>
      {reporting ? <ReportForm user={user} done={close} /> : (
        <>
          <div className="person-face"><Avatar avatar={user.avatar} frame={user.look.frame} size={96} /><span>@{user.username}</span></div>
          {!playing && <Button onClick={() => { close(); go(`/u/${user.username}`); }}>ดูโปรไฟล์</Button>}
          {!friend && !blocked && <Button kind="main" onClick={async () => { await api('POST', '/friends', { username: user.username }); await refreshFriends(); toast('ส่งคำขอเป็นเพื่อนแล้ว'); close(); }}>ขอเป็นเพื่อน</Button>}
          {blocked ? <Button onClick={async () => { await api('DELETE', `/blocks/${user.id}`); await loadBlocks(); toast('เลิกบล็อกแล้ว'); close(); }}>เลิกบล็อก</Button>
            : sure ? <><p>ทั้งสองฝ่ายจะไม่เห็นแชต ส่งข้อความ หรือเข้าห้องของกันไม่ได้{friend ? ' และจะไม่เป็นเพื่อนกันอีก' : ''}</p><Button kind="danger" onClick={async () => { await api('POST', `/blocks/${user.id}`); await Promise.all([loadBlocks(), refreshFriends()]); toast(`บล็อก ${user.displayName} แล้ว`); close(); }}>ยืนยันบล็อก</Button></>
            : <Button onClick={() => setSure(true)}>บล็อก</Button>}
          <Button kind="quiet" onClick={() => setReporting(true)}>รายงานผู้เล่น</Button>
          <Button kind="quiet" onClick={close}>ปิด</Button>
        </>
      )}
    </Modal>
  );
}

export interface ShareInfo { title: string; text: string; url: string }
export function ShareSheet({ info, onClose }: { info: ShareInfo; onClose: () => void }) {
  return (
    <Modal title={info.title} onClose={onClose}>
      <p>{info.text}</p>
      <a className="btn btn-go" href={`https://line.me/R/msg/text/?${encodeURIComponent(`${info.text}\n${info.url}`)}`} target="_blank" rel="noreferrer">ส่งทาง LINE</a>
      {'share' in navigator && <Button kind="play" onClick={() => navigator.share({ text: info.text, url: info.url }).catch(() => {})}>แชร์ทางอื่น</Button>}
      <Button onClick={async () => { await navigator.clipboard.writeText(`${info.text}\n${info.url}`); toast('คัดลอกลิงก์แล้ว'); }}>คัดลอกลิงก์</Button>
      <Button kind="quiet" onClick={onClose}>ปิด</Button>
    </Modal>
  );
}
