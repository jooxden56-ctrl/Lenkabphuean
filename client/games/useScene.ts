import { useEffect, useRef, useState } from 'react';

/** สร้างฉาก WebGL ผูกกับ canvas และสร้างใหม่ถ้าระบบเรียกคืนการ์ดจอ (พบบ่อยเมื่อสลับแอปบน iPad) */
export function useScene<S extends { dispose(): void }>(create: (canvas: HTMLCanvasElement) => S) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<S | null>(null);
  const [life, setLife] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = canvas.current!;
    let made: S;
    try {
      made = create(el);
    } catch (err) {
      console.error(err);
      setFailed(true);
      return;
    }
    scene.current = made;
    let closing = false;
    const lost = (e: Event) => { e.preventDefault(); if (!closing) setLife((n) => n + 1); };
    el.addEventListener('webglcontextlost', lost);
    return () => {
      closing = true;
      scene.current = null;
      made.dispose();
    };
  }, [life]);
  // key ใหม่ทำให้ได้ canvas ใหม่ เพราะ canvas เดิมใช้ต่อไม่ได้แล้ว
  return { canvas, scene, life, failed };
}
