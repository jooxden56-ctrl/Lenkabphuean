/** ภารกิจ เหรียญตรา และของในร้าน ทั้งเซิร์ฟเวอร์และหน้าเว็บใช้รายการเดียวกัน */

export interface Mission { id: string; text: string; metric: string; target: number; coins: number; to: string }
/** แต่ละวันสุ่มให้กลุ่มละหนึ่งข้อ */
export const MISSIONS: Mission[][] = [
  [
    { id: 'play2', text: 'เล่นกับเพื่อนหรือบอทให้จบ 2 เกม', metric: 'play', target: 2, coins: 20, to: '/' },
    { id: 'win1', text: 'ชนะเกมไหนก็ได้ 1 ครั้ง', metric: 'win.any', target: 1, coins: 25, to: '/' },
    { id: 'hos1', text: 'เล่นหมากฮอส 3D ให้จบ 1 เกม', metric: 'play.hos', target: 1, coins: 20, to: '/' },
    { id: 'xo1', text: 'เล่น XO 3D ให้จบ 1 เกม', metric: 'play.xo', target: 1, coins: 20, to: '/' },
    { id: 'bot1', text: 'เอาชนะบอท 1 ครั้ง', metric: 'win.bot', target: 1, coins: 25, to: '/' },
  ],
  [
    { id: 'run500', text: 'วิ่งหนียักษ์ให้ถึง 500 เมตรในรอบเดียว', metric: 'runner.meters', target: 500, coins: 25, to: '/solo/runner' },
    { id: 'coin40', text: 'เก็บเหรียญในวิ่งหนียักษ์รวม 40 เหรียญ', metric: 'runner.coins', target: 40, coins: 20, to: '/solo/runner' },
    { id: 'floor15', text: 'สร้างตึกให้สูง 15 ชั้น', metric: 'tower.floors', target: 15, coins: 25, to: '/solo/tower' },
    { id: 'combo3', text: 'วางตึกตรงเป๊ะติดกัน 3 ชั้น', metric: 'tower.combo', target: 3, coins: 20, to: '/solo/tower' },
    { id: 'orange', text: 'รวมผลไม้ให้ได้แก้วมังกร', metric: 'fruit.biggest', target: 6, coins: 20, to: '/solo/fruit' },
    { id: 'fruit800', text: 'ทำ 800 แต้มในผลไม้รวมร่าง', metric: 'fruit.score', target: 800, coins: 25, to: '/solo/fruit' },
  ],
  [
    { id: 'solo3', text: 'เล่นเกมคนเดียวให้ครบ 3 รอบ', metric: 'solo', target: 3, coins: 15, to: '/solo/runner' },
    { id: 'daily1', text: 'ลองด่านประจำวัน 1 รอบ', metric: 'daily', target: 1, coins: 20, to: '/daily' },
    { id: 'dodge10', text: 'เล่นวิ่งหนียักษ์ 2 รอบ', metric: 'solo.runner', target: 2, coins: 15, to: '/solo/runner' },
    { id: 'tower2', text: 'เล่นตึกเสียดฟ้า 2 รอบ', metric: 'solo.tower', target: 2, coins: 15, to: '/solo/tower' },
    { id: 'fruit2', text: 'เล่นผลไม้รวมร่าง 2 รอบ', metric: 'solo.fruit', target: 2, coins: 15, to: '/solo/fruit' },
  ],
];
/** โบนัสเมื่อรับครบ 3 ข้อ เพิ่มตามจำนวนวันต่อเนื่อง */
export const streakBonus = (streak: number) => 20 + Math.min(streak, 7) * 5;

export interface Achievement { id: string; name: string; text: string; metric: string; target: number; coins: number; icon: string; tier: 1 | 2 | 3 }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', name: 'เพื่อนใหม่ในวง', text: 'เล่นจบเกมแรก', metric: 'play', target: 1, coins: 20, icon: 'pad', tier: 1 },
  { id: 'play50', name: 'ขาประจำ', text: 'เล่นจบ 50 เกม', metric: 'play', target: 50, coins: 100, icon: 'pad', tier: 2 },
  { id: 'win10', name: 'มือขึ้น', text: 'ชนะเพื่อน 10 เกม', metric: 'win', target: 10, coins: 60, icon: 'cup', tier: 1 },
  { id: 'win100', name: 'เจ้าสนาม', text: 'ชนะเพื่อน 100 เกม', metric: 'win', target: 100, coins: 300, icon: 'cup', tier: 3 },
  { id: 'bothard', name: 'ปราบบอทโหด', text: 'ชนะบอทระดับโหด', metric: 'win.bot.hard', target: 1, coins: 80, icon: 'bot', tier: 2 },
  { id: 'hos10', name: 'เซียนกระดาน', text: 'ชนะเพื่อนในหมากฮอส 10 เกม', metric: 'win.hos', target: 10, coins: 80, icon: 'crown', tier: 2 },
  { id: 'draw10', name: 'ศิลปินประจำห้อง', text: 'เล่นวาดรูปทายคำ 10 เกม', metric: 'play.draw', target: 10, coins: 60, icon: 'brush', tier: 1 },
  { id: 'run1000', name: 'ขาไฟ', text: 'วิ่งได้ 1,000 เมตร', metric: 'runner.meters', target: 1000, coins: 60, icon: 'shoe', tier: 2 },
  { id: 'run3000', name: 'ยักษ์ยังเหนื่อย', text: 'วิ่งได้ 3,000 เมตร', metric: 'runner.meters', target: 3000, coins: 200, icon: 'shoe', tier: 3 },
  { id: 'floor30', name: 'แตะเมฆ', text: 'สร้างตึก 30 ชั้น', metric: 'tower.floors', target: 30, coins: 60, icon: 'tower', tier: 2 },
  { id: 'floor60', name: 'ถึงอวกาศ', text: 'สร้างตึก 60 ชั้น', metric: 'tower.floors', target: 60, coins: 200, icon: 'tower', tier: 3 },
  { id: 'combo10', name: 'ตาไม้บรรทัด', text: 'วางเป๊ะติดกัน 10 ชั้น', metric: 'tower.combo', target: 10, coins: 120, icon: 'tower', tier: 3 },
  { id: 'melon', name: 'สวนแตงโม', text: 'รวมร่างจนได้แตงโม', metric: 'fruit.biggest', target: 9, coins: 60, icon: 'fruit', tier: 2 },
  { id: 'durian', name: 'ราชาผลไม้', text: 'รวมร่างจนได้ทุเรียน', metric: 'fruit.biggest', target: 10, coins: 150, icon: 'fruit', tier: 3 },
  { id: 'streak7', name: 'ครบสัปดาห์', text: 'ทำภารกิจครบ 7 วันติด', metric: 'streak', target: 7, coins: 150, icon: 'flame', tier: 2 },
  { id: 'streak30', name: 'ไม่เคยขาด', text: 'ทำภารกิจครบ 30 วันติด', metric: 'streak', target: 30, coins: 500, icon: 'flame', tier: 3 },
  { id: 'dare', name: 'กล้าท้า', text: 'มีคนรับคำท้าของคุณ', metric: 'challenge.taken', target: 1, coins: 40, icon: 'bolt', tier: 1 },
  { id: 'dare5', name: 'ล้มแชมป์', text: 'เอาชนะคำท้า 5 ครั้ง', metric: 'challenge.won', target: 5, coins: 100, icon: 'bolt', tier: 2 },
];

export type Slot = 'frame' | 'hero' | 'kart' | 'hos' | 'tower';
export type Look = Partial<Record<Slot, string>>;
export interface ShopItem { id: string; slot: Slot; name: string; price: number; /** สีตัวอย่างในร้าน */ swatch: [string, string] }
export const SLOTS: { slot: Slot; name: string; note: string }[] = [
  { slot: 'frame', name: 'กรอบรูป', note: 'ทุกคนเห็นรอบรูปของคุณทั้งเว็บ' },
  { slot: 'hero', name: 'ชุดนักวิ่ง', note: 'ใส่ในวิ่งหนียักษ์ และเป็นตัวเดินในบันไดงู' },
  { slot: 'kart', name: 'ลายรถ', note: 'ใช้ใน Mini Racing' },
  { slot: 'hos', name: 'ชุดหมากฮอส', note: 'หมากฝั่งของคุณ อีกฝ่ายก็เห็น' },
  { slot: 'tower', name: 'ธีมตึก', note: 'ใช้ในตึกเสียดฟ้า' },
];
export const SHOP: ShopItem[] = [
  { id: 'frame-kanok', slot: 'frame', name: 'กนกทอง', price: 120, swatch: ['#FFD25A', '#B8740F'] },
  { id: 'frame-lotus', slot: 'frame', name: 'กลีบบัว', price: 120, swatch: ['#FF9BD2', '#C93A8E'] },
  { id: 'frame-neon', slot: 'frame', name: 'นีออน', price: 180, swatch: ['#3CF2FF', '#C04BFF'] },
  { id: 'frame-fire', slot: 'frame', name: 'เปลวไฟ', price: 240, swatch: ['#FFC531', '#F0371E'] },
  { id: 'frame-rainbow', slot: 'frame', name: 'สายรุ้ง', price: 400, swatch: ['#FF5B8A', '#3CC8FF'] },
  { id: 'hero-farmer', slot: 'hero', name: 'ชาวนาสวมงอบ', price: 150, swatch: ['#E8CC88', '#2F5BB8'] },
  { id: 'hero-ninja', slot: 'hero', name: 'นินจา', price: 260, swatch: ['#2B2D4A', '#E5354A'] },
  { id: 'hero-astro', slot: 'hero', name: 'นักบินอวกาศ', price: 380, swatch: ['#F4F7FF', '#FF8A1F'] },
  { id: 'hero-royal', slot: 'hero', name: 'เจ้าชายสวมชฎา', price: 600, swatch: ['#FFC247', '#A3142A'] },
  { id: 'kart-tuktuk', slot: 'kart', name: 'ตุ๊กตุ๊กซิ่ง', price: 220, swatch: ['#2F5BFF', '#FFC928'] },
  { id: 'kart-gold', slot: 'kart', name: 'ราชรถทอง', price: 420, swatch: ['#FFC247', '#A3142A'] },
  { id: 'kart-neon', slot: 'kart', name: 'ไซเบอร์', price: 420, swatch: ['#191B3A', '#3CF2FF'] },
  { id: 'hos-sweet', slot: 'hos', name: 'ขนมไทย', price: 260, swatch: ['#FFC531', '#F58FB6'] },
  { id: 'hos-planet', slot: 'hos', name: 'ดวงดาว', price: 420, swatch: ['#F08A4B', '#4B7BF0'] },
  { id: 'tower-cake', slot: 'tower', name: 'เค้กวันเกิด', price: 260, swatch: ['#FFB3D1', '#8A4A2A'] },
  { id: 'tower-ice', slot: 'tower', name: 'ปราสาทน้ำแข็ง', price: 380, swatch: ['#C8F2FF', '#5A8CF0'] },
];
export const itemById = (id: unknown) => SHOP.find((i) => i.id === id);

export interface MissionView extends Mission { progress: number; claimed: boolean }
export interface DailyView { day: string; missions: MissionView[]; streak: number; /** โบนัสที่จะได้เมื่อรับครบวันนี้ */ bonus: number; allClaimed: boolean; featured: string; triesLeft: number }
/** สิ่งที่ได้หลังจบเกม ส่งผ่าน socket */
export interface RewardNews { coins: number; achievements: string[]; missions: string[] }
