/** เสียงสังเคราะห์สด ไม่มีไฟล์เสียง เริ่มได้หลังผู้เล่นแตะหน้าจอครั้งแรกตามกติกาของเบราว์เซอร์ */
let audio: AudioContext | null = null;
let muted = false;
try { muted = localStorage.getItem('lkp-muted') === '1'; } catch { /* เบราว์เซอร์ปิดที่เก็บข้อมูล */ }
export const isMuted = () => muted;
export function setMuted(v: boolean) {
  muted = v;
  try { localStorage.setItem('lkp-muted', v ? '1' : '0'); } catch { /* ใช้ได้แค่ครั้งนี้ */ }
}
addEventListener('pointerdown', () => {
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume();
});

export function tone(freq: number, at = 0, length = 0.3, volume = 0.16, type: OscillatorType = 'sine', slide = 1) {
  if (muted || !audio || audio.state !== 'running') return;
  const t = audio.currentTime + at, o = audio.createOscillator(), g = audio.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * slide, t + length);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + length + 0.05);
}
