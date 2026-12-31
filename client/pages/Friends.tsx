import { useEffect, useState, type FormEvent } from 'react';
import type { DirectMessage, Friend } from '../../shared/types.ts';
import { api, refreshFriends, report, send, socket, toast, useStore } from '../store.ts';
import { go } from '../router.ts';
import { Avatar, Button, Chat, Empty, Link } from '../ui/kit.tsx';
import { enter } from './Home.tsx';

function Conversation({ friend }: { friend: Friend }) {
  const me = useStore((s) => s.me!);
  const [messages, setMessages] = useState<DirectMessage[] | null>(null);
  const id = friend.user.id;
  useEffect(() => {
    let live = true;
    const load = () => api<DirectMessage[]>('GET', `/dm/${id}`).then((m) => { if (live) setMessages(m); }).catch(report);
    void load();
    // โหลดใหม่เมื่อมีข้อความของคู่นี้ ซึ่งทำเครื่องหมายว่าอ่านแล้วไปพร้อมกัน
    const onDm = (m: DirectMessage) => { if (m.senderId === id || m.recipientId === id) void load(); };
    socket.on('dm', onDm);
    socket.on('connect', load);
    return () => { live = false; socket.off('dm', onDm); socket.off('connect', load); };
  }, [id]);
  return (
    <section className="conversation">
      <header>
        <button className="btn btn-quiet back" onClick={() => go('/friends')}>กลับ</button>
        <Avatar avatar={friend.user.avatar} frame={friend.user.look.frame} size={40} />
        <Link to={`/u/${friend.user.username}`}><b>{friend.user.displayName}</b></Link>
        <Button kind="quiet" onClick={async () => {
          if (!confirm(`ลบ ${friend.user.displayName} ออกจากเพื่อนไหม`)) return;
          await api('DELETE', `/friends/${id}`);
          await refreshFriends();
          go('/friends');
        }}>ลบเพื่อน</Button>
      </header>
      {messages && <Chat
        lines={messages.map((m) => ({ id: m.id, mine: m.senderId === me.id, name: friend.user.displayName, text: m.body, at: Date.parse(m.createdAt) }))}
        onSend={(text) => send('dm:send', { userId: id, text })}
        placeholder={`พิมพ์ถึง ${friend.user.displayName}`} empty="ยังไม่เคยคุยกัน ทักก่อนได้เลย" />}
    </section>
  );
}

export function FriendsPage({ openId }: { openId?: string }) {
  const friends = useStore((s) => s.friends);
  const games = useStore((s) => s.games);
  const room = useStore((s) => s.room);
  const [name, setName] = useState('');
  useEffect(() => { void refreshFriends(); }, []);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const { accepted } = await api<{ accepted: boolean }>('POST', '/friends', { username: name.trim() });
      toast(accepted ? 'เป็นเพื่อนกันแล้ว' : 'ส่งคำขอเป็นเพื่อนแล้ว');
      setName('');
    } catch (err) { report(err); }
  };
  const incoming = friends.filter((f) => f.status === 'incoming');
  const outgoing = friends.filter((f) => f.status === 'outgoing');
  const accepted = friends.filter((f) => f.status === 'accepted').sort((a, b) => Number(b.online) - Number(a.online));
  const open = accepted.find((f) => f.user.id === openId);
  const remove = (f: Friend) => api('DELETE', `/friends/${f.user.id}`).then(refreshFriends);
  return (
    <div className={open ? 'page friends talking' : 'page friends'}>
      <div className="friend-list">
        <h1>เพื่อน</h1>
        <form className="add-friend" onSubmit={add}>
          <label htmlFor="friend-name">เพิ่มด้วยชื่อผู้ใช้</label>
          <input id="friend-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoCapitalize="none" autoComplete="off" spellCheck={false} />
          <button className="btn btn-main" type="submit" disabled={name.trim().length < 3}>ส่งคำขอ</button>
        </form>
        {incoming.length > 0 && <h2>ขอเป็นเพื่อนกับคุณ</h2>}
        {incoming.map((f) => (
          <div className="friend" key={f.user.id}>
            <Avatar avatar={f.user.avatar} frame={f.user.look.frame} size={44} /><div><b>{f.user.displayName}</b><span>@{f.user.username}</span></div>
            <Button kind="main" onClick={() => api('POST', `/friends/${f.user.id}/accept`).then(refreshFriends)}>ตอบรับ</Button>
            <Button kind="quiet" onClick={() => remove(f)}>ปฏิเสธ</Button>
          </div>
        ))}
        {!friends.length && <Empty title="ยังไม่มีเพื่อนในรายการ">ถามชื่อผู้ใช้ของเพื่อน แล้วส่งคำขอจากช่องด้านบน</Empty>}
        {accepted.map((f) => (
          <div className={f.user.id === openId ? 'friend on' : 'friend'} key={f.user.id}>
            <Link to={`/friends/${f.user.id}`} className="friend-open">
              <span className={f.online ? 'presence online' : 'presence'}><Avatar avatar={f.user.avatar} frame={f.user.look.frame} size={44} /></span>
              <div><b>{f.user.displayName}</b><span>{f.room ? `กำลังเล่น ${games.find((g) => g.id === f.room!.gameId)?.name}` : f.online ? 'ออนไลน์' : 'ออฟไลน์'}</span></div>
              {f.unread > 0 && <i className="dot">{f.unread}</i>}
            </Link>
            {f.room?.joinable && !room && <Button onClick={() => enter('room:join', { code: f.room!.code })}>เข้าร่วม</Button>}
          </div>
        ))}
        {outgoing.length > 0 && <h2>รอตอบรับ</h2>}
        {outgoing.map((f) => (
          <div className="friend" key={f.user.id}>
            <Avatar avatar={f.user.avatar} frame={f.user.look.frame} size={44} /><div><b>{f.user.displayName}</b><span>@{f.user.username}</span></div>
            <Button kind="quiet" onClick={() => remove(f)}>ยกเลิกคำขอ</Button>
          </div>
        ))}
      </div>
      {open ? <Conversation key={open.user.id} friend={open} />
        : accepted.length > 0 && <div className="conversation none"><Empty title="เลือกเพื่อนเพื่อเริ่มคุย" /></div>}
    </div>
  );
}
