const COLORS: Record<string, string> = { ludo: '#FF5B5B', quiz: '#7A4BFF', racing: '#17B26A', xo: '#E0459B', hos: '#E8A020', runner: '#FF7A2E', tower: '#2F9BFF', fruit: '#E0407A' };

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
