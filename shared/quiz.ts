export const QUIZ_CATEGORIES = [
  { value: 'all', label: 'ทุกหมวด' },
  { value: 'science', label: 'วิทยาศาสตร์' },
  { value: 'world', label: 'รอบโลก' },
  { value: 'thailand', label: 'เมืองไทย' },
  { value: 'play', label: 'กีฬาและเกม' },
  { value: 'general', label: 'รอบตัว' },
];
export const REVEAL_MS = 4000;
export const INTRO_MS = 3000;

export interface QuizPlayerView {
  id: string;
  score: number;
  streak: number;
  answered: boolean;
  absent: boolean;
  left: boolean;
  /** มีเฉพาะช่วงเฉลย */
  choice: number | null;
  gained: number;
}
export interface QuizView {
  phase: 'intro' | 'question' | 'reveal' | 'done';
  round: number;
  rounds: number;
  phaseStart: number;
  phaseEnd: number;
  category: string;
  question: string;
  choices: string[];
  /** มีเฉพาะช่วงเฉลย */
  answer: number | null;
  myChoice: number | null;
  players: QuizPlayerView[];
}
