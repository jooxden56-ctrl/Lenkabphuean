import { useEffect, useState } from 'react';
import { SHOP, SLOTS, type ShopItem, type Slot } from '../../shared/rewards.ts';
import type { MeUser } from '../../shared/types.ts';
import { api, report, setState, toast, useStore } from '../store.ts';
import { Avatar, Button, Coins, Link, Modal } from '../ui/kit.tsx';

export function ShopPage() {
  const me = useStore((s) => s.me!);
  const [owned, setOwned] = useState<string[] | null>(null);
  const [slot, setSlot] = useState<Slot>('frame');
  const [buying, setBuying] = useState<ShopItem | null>(null);
  useEffect(() => { api<string[]>('GET', '/items').then(setOwned).catch(report); }, []);
  const equip = async (item: ShopItem, on: boolean) => setState({ me: await api<MeUser>('POST', '/items/equip', { slot: item.slot, item: on ? item.id : null }) });
  const buy = async (item: ShopItem) => {
    const paid = await api<MeUser>('POST', '/items/buy', { item: item.id });
    setState({ me: paid });
    setOwned([...(owned ?? []), item.id]);
    setBuying(null);
    await equip(item, true);
    toast(`ใส่ ${item.name} แล้ว`);
  };
  const picture = (i: ShopItem, size: number) => (i.slot === 'frame' ? <Avatar avatar={me.avatar} frame={i.id} size={size * 0.72} /> : <img src={`/art/shop/${i.id}.webp`} alt="" width={size} height={size} />);
  const group = SLOTS.find((s) => s.slot === slot)!;
  return (
    <div className="page shop">
      <header className="shop-head"><div><h1>ร้านค้า</h1><p>ใช้เหรียญที่ได้จากการเล่นและภารกิจเท่านั้น ของทุกชิ้นเปลี่ยนแค่หน้าตา ไม่ช่วยให้ชนะ</p></div><Coins n={me.coins} /></header>
      <div className="tabs" role="group" aria-label="ประเภทของ">{SLOTS.map((s) => <button key={s.slot} aria-pressed={slot === s.slot} onClick={() => setSlot(s.slot)}>{s.name}</button>)}</div>
      <p className="muted">{group.note}</p>
      <ul className="shop-items">
        {SHOP.filter((i) => i.slot === slot).map((i) => {
          const have = owned?.includes(i.id), on = me.look[i.slot] === i.id;
          return (
            <li key={i.id} className={on ? 'on' : ''} style={{ '--a': i.swatch[0], '--b': i.swatch[1] } as React.CSSProperties}>
              <div className="shop-pic">{picture(i, 190)}</div>
              <b>{i.name}</b>
              {!owned ? null : on ? <Button onClick={() => equip(i, false)}>ถอด</Button> : have ? <Button kind="go" onClick={() => equip(i, true)}>ใส่</Button>
                : <Button kind="main" label={`ซื้อ ${i.name} ${i.price} เหรียญ`} onClick={() => setBuying(i)}><Coins n={i.price} /></Button>}
            </li>
          );
        })}
      </ul>
      {buying && (
        <Modal title={buying.name} onClose={() => setBuying(null)}>
          <div className="shop-big" style={{ '--a': buying.swatch[0], '--b': buying.swatch[1] } as React.CSSProperties}>{picture(buying, 260)}</div>
          <p className="shop-pay">ราคา <Coins n={buying.price} /> มีอยู่ <Coins n={me.coins} /></p>
          {me.coins >= buying.price ? <Button kind="go" onClick={() => buy(buying)}>ซื้อแล้วใส่เลย</Button>
            : <><p>ขาดอีก {buying.price - me.coins} เหรียญ ทำภารกิจประจำวันเพื่อเก็บเพิ่ม</p><Link to="/" className="btn btn-play">ไปทำภารกิจ</Link></>}
          <Button kind="quiet" onClick={() => setBuying(null)}>ยังไม่ซื้อ</Button>
        </Modal>
      )}
    </div>
  );
}
