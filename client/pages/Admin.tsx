import { useEffect, useState } from 'react';
import { REPORT_REASONS, type AdminReport } from '../../shared/types.ts';
import { api } from '../store.ts';
import { Avatar, Button, Empty, ago } from '../ui/kit.tsx';

export function AdminPage() {
  const [list, setList] = useState<AdminReport[] | null>(null);
  const [error, setError] = useState('');
  const load = () => api<AdminReport[]>('GET', '/admin/reports').then(setList).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  if (error) return <Empty title="หน้านี้สำหรับผู้ดูแล" />;
  if (!list) return null;
  return (
    <div className="page stack">
      <h1>รายงานที่รอตรวจ</h1>
      {!list.length && <Empty title="ไม่มีรายงานค้าง" />}
      {list.map((r) => (
        <article className="panel stack" key={r.id}>
          <div className="friend"><Avatar avatar={r.target.avatar} frame={r.target.look.frame} size={48} /><div><b>{r.target.displayName}</b><span>@{r.target.username} ถูกรายงานรวม {r.total} ครั้ง</span></div>{r.suspended && <span className="pill">ระงับอยู่</span>}</div>
          <p><b>{REPORT_REASONS.find((x) => x.value === r.reason)?.label}</b> จาก {r.reporter} {ago(r.at)}</p>
          {r.note && <p>{r.note}</p>}
          {r.evidence.length > 0 && <ul className="evidence">{r.evidence.map((l, i) => <li key={i}>{l}</li>)}</ul>}
          <div className="app-actions">
            <Button kind="main" onClick={async () => { await api('POST', `/admin/reports/${r.id}/resolve`); await load(); }}>ตรวจแล้ว ปิดเรื่อง</Button>
            <Button kind={r.suspended ? 'plain' : 'danger'} onClick={async () => { if (r.suspended || confirm(`ระงับบัญชี ${r.target.displayName} ไหม`)) { await api('POST', `/admin/users/${r.target.id}/suspend`, { on: !r.suspended }); await load(); } }}>{r.suspended ? 'เลิกระงับ' : 'ระงับบัญชี'}</Button>
          </div>
        </article>
      ))}
    </div>
  );
}
