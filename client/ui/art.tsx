const COLORS: Record<string, string> = { ludo: '#FF5B5B', quiz: '#7A4BFF', racing: '#17B26A', xo: '#E0459B', hos: '#E8A020', runner: '#FF7A2E', tower: '#2F9BFF', fruit: '#E0407A', draw: '#8B4BFF', snakes: '#0FA38A' };

/** ภาพและสีประจำเกม เกมที่ไม่มีภาพใช้ภาพปกแทน */
export const gameArt = (id: string) => ({ image: COLORS[id] ? `/art/${id}.webp` : '/art/hero-m.webp', color: COLORS[id] ?? '#2F5BFF' });

export function Wordmark() {
  return (
    <span className="wordmark">
      <svg viewBox="0 0 48 34" aria-hidden="true">
        <path d="M13 3h22c7 0 11 7 12 17 .6 7-2 12-6.5 12-4 0-6-6-9.5-8h-14c-3.5 2-5.5 8-9.5 8C3 32 .4 27 1 20 2 10 6 3 13 3z" fill="#fff" />
        <path d="M14 9v9M9.5 13.5h9" stroke="#4B3BE0" strokeWidth="3.6" strokeLinecap="round" />
        <circle cx="34" cy="9.5" r="2.3" fill="#FFC928" /><circle cx="34" cy="17.5" r="2.3" fill="#17B26A" /><circle cx="30" cy="13.5" r="2.3" fill="#2F7BFF" /><circle cx="38" cy="13.5" r="2.3" fill="#FF5B5B" />
      </svg>
      <b><span>Lenkab</span>phuean</b>
    </span>
  );
}

const ring = (n: number, draw: (i: number) => React.ReactNode, from = 0) => Array.from({ length: n }, (_, i) => <g key={i} transform={`rotate(${from + (i * 360) / n} 50 50)`}>{draw(i)}</g>);
const FLAME = 'M50 13c-7-4-9-8-5-13 1 3 3 4 5 2 0 3 3 3 5 1 3 5 1 8-5 10z';
const FRAMES: Record<string, React.ReactNode> = {
  'frame-kanok': <>
    <circle cx="50" cy="50" r="40.5" fill="none" stroke="#8A5108" strokeWidth="7" /><circle cx="50" cy="50" r="40.5" fill="none" stroke="#FFC93C" strokeWidth="4.6" /><circle cx="50" cy="50" r="41.4" fill="none" stroke="#FFF0B5" strokeWidth="1" />
    {ring(14, (i) => <path d={i === 0 ? 'M50 10C41 7 41-1 50-7c9 6 9 14 0 17z' : 'M50 9c-6-1-7-5-3-8 0 2 2 2 3 0 1 3 4 4 5 2 1 4-1 6-5 6z'} fill="#FFD25A" stroke="#8A5108" strokeWidth="1.2" />)}
    <circle cx="50" cy="4" r="2.6" fill="#E5354A" stroke="#8A5108" strokeWidth=".8" />
  </>,
  'frame-lotus': <>
    {ring(16, () => <path d="M50 13C42 9 43 2 50-3c7 5 8 12 0 16z" fill="#FF7FC2" stroke="#A3246D" strokeWidth="1.2" />)}
    {ring(16, () => <path d="M50 14c-5-3-4-7 0-11 4 4 5 8 0 11z" fill="#FFD3EA" />, 11.25)}
    <circle cx="50" cy="50" r="39.6" fill="none" stroke="#FFC93C" strokeWidth="3" />
  </>,
  'frame-neon': <>
    <circle cx="50" cy="50" r="43" fill="none" stroke="#C04BFF" strokeWidth="9" opacity=".35" /><circle cx="50" cy="50" r="44" fill="none" stroke="#C04BFF" strokeWidth="3" strokeDasharray="60 9.1" strokeLinecap="round" />
    <circle cx="50" cy="50" r="39.6" fill="none" stroke="#3CF2FF" strokeWidth="3.4" /><circle cx="50" cy="50" r="39.6" fill="none" stroke="#fff" strokeWidth="1" />
  </>,
  'frame-fire': <>
    {ring(15, () => <path d={FLAME} fill="#F0371E" />)}{ring(15, () => <path d="M50 13c-4-3-4-5-1-8 1 2 3 2 4 1 1 3 0 5-3 7z" fill="#FFC531" />, 8)}
    <circle cx="50" cy="50" r="39.8" fill="none" stroke="#FF8A1F" strokeWidth="4" /><circle cx="50" cy="50" r="39" fill="none" stroke="#FFE27A" strokeWidth="1.2" />
  </>,
  'frame-rainbow': <>
    {['#FF5B5B', '#FF9A2E', '#FFD93C', '#3DDC84', '#3CC8FF', '#A56BFF'].map((c, i) => <circle key={c} cx="50" cy="50" r={47 - i * 1.7} fill="none" stroke={c} strokeWidth="2" />)}
    {[[22, 85], [78, 85]].map(([x, y]) => <g key={x} fill="#fff"><circle cx={x} cy={y} r="7" /><circle cx={x - 7} cy={y + 2} r="5" /><circle cx={x + 7} cy={y + 2} r="5" /></g>)}
    <path d="M50-3l2.8 6 6.6.7-4.9 4.4 1.4 6.5L50 11.3l-5.9 3.3 1.4-6.5-4.9-4.4 6.6-.7z" fill="#FFE14D" stroke="#B37400" strokeWidth="1" />
  </>,
};
/** กรอบรอบรูปผู้เล่น */
export const Frame = ({ id }: { id: string }) => FRAMES[id] ? <svg className="frame" viewBox="0 0 100 100" aria-hidden="true">{FRAMES[id]}</svg> : null;

const ICONS: Record<string, string> = {
  pad: 'M8 9h8a4 4 0 0 1 4 5l-.5 2a2 2 0 0 1-3.5 1L14.5 15h-5L8 17a2 2 0 0 1-3.5-1L4 14a4 4 0 0 1 4-5zM8.5 11v2.5M7.2 12.2h2.6M15.5 12.2h.01',
  cup: 'M8 5h8v5a4 4 0 0 1-8 0zM8 6.5H5.5c0 3 1 4 2.8 4M16 6.5h2.5c0 3-1 4-2.8 4M12 14v3M9 19h6l-1-2h-4z',
  bot: 'M7 9h10v8H7zM12 9V6M12 5.5h.01M10 12.5h.01M14 12.5h.01M10 15h4M5 12v2M19 12v2',
  crown: 'M5 17h14l1-9-4.5 3.5L12 6l-3.5 5.5L4 8z', brush: 'M18.5 5.5l-7 7M11 12a3 3 0 0 0-3.5 1.5C6.5 15.5 7 17 5 18c4 1.5 8.5 0 8.5-3.5z',
  shoe: 'M5 8v8h14v-1.5c0-2-4-2-6-3.5L10 8zM5 13.5h8M11 10.5l-1 1M13 12l-1 1', tower: 'M8 19V9h8v10zM9.5 9V6h5v3M12 6V4M10.5 12h.01M13.5 12h.01M10.5 15h.01M13.5 15h.01M6 19h12',
  fruit: 'M12 8c5-2 7 1 7 4 0 4-3 7-5 7-1 0-1-.5-2-.5s-1 .5-2 .5c-2 0-5-3-5-7 0-3 2-6 7-4zM12 8c0-2 1-3 2.5-3.5', flame: 'M12 4c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 2.5 1.5 2.5C11 10 10 7 12 4z', bolt: 'M13 4l-6 9h4.5L10.5 20 17 11h-4.5z',
};
const TIERS = [['#F0A66B', '#A65A20', '#FFD9B8'], ['#C9D3EA', '#66718F', '#FFFFFF'], ['#FFCF3F', '#A66A00', '#FFF2B8']];
/** เหรียญตรา tier 1 ทองแดง 2 เงิน 3 ทอง */
export function Medal({ icon, tier, got = true }: { icon: string; tier: number; got?: boolean }) {
  const [face, edge, shine] = got ? TIERS[tier - 1] : ['#2C2E8C', '#4B4FC4', '#3A3DA0'];
  return (
    <svg className="medal" viewBox="0 0 64 72" aria-hidden="true">
      {got && <path d="M20 44l-8 24 9-4 5 7 7-20 7 20 5-7 9 4-8-24z" fill="#E5354A" />}
      <circle cx="32" cy="31" r="29" fill={edge} /><circle cx="32" cy="29.5" r="28" fill={face} /><circle cx="32" cy="29.5" r="21.5" fill="none" stroke={edge} strokeWidth="2" opacity=".55" />
      <path d="M12 20a22 22 0 0 1 22-13" fill="none" stroke={shine} strokeWidth="3" strokeLinecap="round" />
      <g transform="translate(14.5 12) scale(1.460)" fill="none" stroke={got ? '#3A2400' : '#8085E0'} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[icon]} /></g>
    </svg>
  );
}
