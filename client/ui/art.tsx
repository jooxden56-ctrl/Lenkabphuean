import type { ReactNode } from 'react';

/** ภาพประกอบประจำเกม วาดเต็มพื้นที่ของป้ายเกม */
const LUDO = (
  <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="400" height="260" fill="#FF5B5B" />
    <g transform="translate(210 150) rotate(-14)">
      {Array.from({ length: 9 }, (_, i) => [-1, 0, 1].map((r) => (
        <rect key={`${i}${r}`} x={(i - 4) * 46 - 21} y={r * 46 - 21} width="42" height="42" rx="9"
          fill={r === 0 && i > 0 ? '#FFC928' : (i + r) % 7 === 3 ? '#FFB3A8' : '#fff'} />
      )))}
      <path d="M-46-14l4.1 9 9.9 1-7.4 6.6 2.1 9.7-8.7-5-8.7 5 2.1-9.7-7.4-6.6 9.9-1z" fill="#FF5B5B" />
    </g>
    {[[96, 128, '#2F7BFF'], [262, 92, '#17B26A'], [318, 168, '#9B5CFF']].map(([x, y, c]) => (
      <g key={String(x)} transform={`translate(${x} ${y})`}>
        <ellipse cy="26" rx="26" ry="9" fill="#1B1650" opacity=".25" />
        <path d="M-22 24q4-30 12-36h20q8 6 12 36-22 12-44 0z" fill={String(c)} />
        <circle cy="-24" r="17" fill={String(c)} /><circle cx="-5" cy="-29" r="5" fill="#fff" opacity=".6" />
      </g>
    ))}
    <g transform="translate(168 58) rotate(16)">
      <rect x="-32" y="-32" width="64" height="64" rx="15" fill="#fff" />
      {[[-15, -16], [15, -16], [-15, 0], [15, 0], [-15, 16], [15, 16]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="6" fill="#1B1650" />)}
    </g>
  </svg>
);
const QUIZ = (
  <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="400" height="260" fill="#2F5BFF" />
    <circle cx="200" cy="128" r="150" fill="#4A74FF" /><circle cx="200" cy="128" r="104" fill="#6C90FF" />
    <path d="M200 58q44 0 44 38 0 24-26 36-8 4-8 16h-24q0-26 18-35 14-7 14-16 0-15-18-15t-20 18h-26q2-42 46-42z" fill="#FFC928" />
    <circle cx="198" cy="172" r="15" fill="#FFC928" />
    {[[30, 66, '#FF5B5B', -10], [282, 48, '#17B26A', 9], [22, 168, '#9B5CFF', 8], [290, 160, '#FF8A1F', -8]].map(([x, y, c, r]) => (
      <g key={String(c)} transform={`translate(${x} ${y}) rotate(${r})`}>
        <rect width="92" height="46" rx="12" fill={String(c)} /><rect x="14" y="19" width="64" height="8" rx="4" fill="#fff" />
      </g>
    ))}
  </svg>
);
const RACING = (
  <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="400" height="260" fill="#17B26A" />
    <path d="M-20 250C90 240 60 90 190 96S290 210 430 120" fill="none" stroke="#fff" strokeWidth="112" />
    <path d="M-20 250C90 240 60 90 190 96S290 210 430 120" fill="none" stroke="#FF5B5B" strokeWidth="112" strokeDasharray="20 20" />
    <path d="M-20 250C90 240 60 90 190 96S290 210 430 120" fill="none" stroke="#3A3570" strokeWidth="96" />
    <path d="M-20 250C90 240 60 90 190 96S290 210 430 120" fill="none" stroke="#fff" strokeWidth="4" strokeDasharray="22 20" opacity=".7" />
    {[[88, 146, -62, '#FFC928'], [214, 82, 14, '#12BFD6'], [318, 178, -8, '#FF6FB5']].map(([x, y, r, c]) => (
      <g key={String(c)} transform={`translate(${x} ${y}) rotate(${r})`}>
        <g fill="#1B1650"><rect x="-22" y="-19" width="14" height="7" rx="2" /><rect x="10" y="-19" width="14" height="7" rx="2" /><rect x="-22" y="12" width="14" height="7" rx="2" /><rect x="10" y="12" width="14" height="7" rx="2" /></g>
        <rect x="-32" y="-14" width="64" height="28" rx="11" fill={String(c)} /><rect x="0" y="-9" width="14" height="18" rx="4" fill="#1B1650" /><rect x="-34" y="-15" width="7" height="30" rx="3" fill="#fff" />
      </g>
    ))}
  </svg>
);
const OTHER = <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="400" height="260" fill="#9B5CFF" /><circle cx="150" cy="130" r="60" fill="#FFC928" /><rect x="200" y="80" width="100" height="100" rx="20" fill="#FF6FB5" /></svg>;

const ART: Record<string, { art: ReactNode; color: string }> = {
  ludo: { art: LUDO, color: '#FF5B5B' }, quiz: { art: QUIZ, color: '#2F5BFF' }, racing: { art: RACING, color: '#17B26A' },
};
export const gameArt = (id: string) => ART[id] ?? { art: OTHER, color: '#9B5CFF' };
