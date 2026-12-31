import { useState, useSyncExternalStore } from 'react';
import { api, report, toast } from '../store.ts';
import { Button } from './kit.tsx';

/** ติดตั้งเป็นแอปและแจ้งเตือน */
interface InstallEvent extends Event { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> }
let install: InstallEvent | null = null;
let subscribed = false;
let version = 0;
const listeners = new Set<() => void>();
const changed = () => { version++; listeners.forEach((l) => l()); };
const useApp = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => version);

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install = e as InstallEvent; changed(); });
addEventListener('appinstalled', () => { install = null; changed(); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then((r) => r.pushManager?.getSubscription()).then((s) => { subscribed = !!s; changed(); }).catch(() => {});
}
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushOn = () => subscribed && canPush() && Notification.permission === 'granted';

/** แอปนี้เคยเปิดแจ้งเตือนไว้ ผูกกับบัญชีที่เข้าใช้ล่าสุด */
export async function refreshPush() {
  if (!canPush() || Notification.permission !== 'granted') return;
  const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (s) await api('POST', '/push', s.toJSON()).catch(() => {});
}
async function startPush() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('ยังไม่ได้อนุญาตการแจ้งเตือน เปิดได้ในตั้งค่าของเบราว์เซอร์');
  const { key } = await api<{ key: string }>('GET', '/push/key'), { pushManager } = await navigator.serviceWorker.ready;
  // กุญแจเซิร์ฟเวอร์เปลี่ยนไปแล้ว ต้องสมัครใหม่
  await (await pushManager.getSubscription())?.unsubscribe();
  const raw = atob(key.replaceAll('-', '+').replaceAll('_', '/')), s = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
  await api('POST', '/push', s.toJSON());
  subscribed = true;
  changed();
  toast('เปิดแจ้งเตือนแล้ว');
}
export async function stopPush() {
  if (!canPush()) return;
  try {
    const s = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (s) { await api('DELETE', '/push', { endpoint: s.endpoint }); await s.unsubscribe(); }
    subscribed = false;
    changed();
  } catch (err) { report(err); }
}

const Steps = () => <ol className="install-steps"><li>แตะปุ่มแชร์ของ Safari</li><li>เลือก “เพิ่มไปยังหน้าจอโฮม”</li><li>เปิด Lenkabphuean จากไอคอนใหม่ แล้วกดเปิดแจ้งเตือน</li></ol>;
function Actions() {
  useApp();
  const [help, setHelp] = useState(false);
  return (
    <>
      <div className="app-actions">
        {!standalone() && install && <Button kind="go" onClick={async () => { await install!.prompt(); await install?.userChoice; install = null; changed(); }}>ติดตั้งแอป</Button>}
        {!standalone() && !install && ios && <Button kind="go" onClick={() => setHelp(!help)}>วิธีติดตั้งบน iPhone</Button>}
        {canPush() && (!ios || standalone()) && (pushOn() ? <Button onClick={stopPush}>ปิดแจ้งเตือน</Button> : <Button kind="play" onClick={startPush}>เปิดแจ้งเตือน</Button>)}
      </div>
      {help && <Steps />}
    </>
  );
}
export function AppSettings() {
  useApp();
  return (
    <section className="editor"><h2>แอปบนเครื่องนี้</h2>
      <p className="muted">{standalone() ? 'กำลังใช้แบบแอป' : install || ios ? 'ติดตั้งแล้วเปิดจากหน้าจอโฮมได้เต็มจอ' : 'ถ้าต้องการติดตั้ง ใช้คำสั่งติดตั้งในเมนูของเบราว์เซอร์'} {pushOn() ? 'แจ้งเตือนเปิดอยู่' : 'เปิดแจ้งเตือนเพื่อรู้เมื่อเพื่อนชวนเล่น'}</p>
      <Actions />
    </section>
  );
}
let hidden = false;
try { hidden = localStorage.getItem('lkp-app-card') === '1'; } catch { /* เบราว์เซอร์ปิดที่เก็บข้อมูล */ }
/** ชวนติดตั้งในหน้าแรก ปิดแล้วไม่ขึ้นอีก */
export function AppCard() {
  useApp();
  const canDo = (!standalone() && (install || ios)) || (canPush() && !pushOn() && Notification.permission !== 'denied');
  if (hidden || !canDo) return null;
  return (
    <section className="panel app-card">
      <img src="/icon-192.png" alt="" width="56" height="56" />
      <div><h2>รู้ทันทีเมื่อเพื่อนชวน</h2><p className="muted">ติดตั้งไว้บนหน้าจอโฮม แล้วเปิดแจ้งเตือน</p></div>
      <button className="btn btn-quiet" onClick={() => { hidden = true; try { localStorage.setItem('lkp-app-card', '1'); } catch { /* ซ่อนแค่ครั้งนี้ */ } changed(); }}>ไว้ทีหลัง</button>
      <Actions />
    </section>
  );
}
