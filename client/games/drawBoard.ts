import { BOARD_H, BOARD_W, BRUSHES, INKS, applyOp, type DrawOp, type DrawView, type Stroke } from '../../shared/draw.ts';
import type { GameUpdate } from '../../shared/types.ts';
import { getState, socket } from '../store.ts';

/** ภาพที่กำลังวาดอยู่ เซิร์ฟเวอร์ส่งทั้งภาพเฉพาะตอนเข้าเกม หลังจากนั้นส่งมาทีละเส้น */
export const board = { turn: -1, strokes: [] as Stroke[], /** เพิ่มเมื่อต้องวาดใหม่ทั้งภาพ */ version: 0 };
let mine = false;
const apply = (op: DrawOp) => {
  applyOp(board.strokes, op);
  if (op.t === 'undo' || op.t === 'clear') board.version++;
};
socket.on('game:state', (g: GameUpdate<DrawView>) => {
  if (g.gameId !== 'draw') return;
  const v = g.view;
  mine = v.drawer === getState().me?.id;
  if (v.strokes) { board.strokes = v.strokes; board.version++; } else if (v.turn !== board.turn) { board.strokes = []; board.version++; }
  board.turn = v.turn;
});
socket.on('game:relay', ({ turn, op }: { turn: number; op: DrawOp }) => { if (turn === board.turn && !mine) apply(op); });

/** คนวาดเห็นเส้นทันทีไม่ต้องรอเซิร์ฟเวอร์ */
export function drawOp(op: DrawOp, local = true) {
  if (local) apply(op);
  socket.emit('game:input', { type: 'draw', op });
}

const SCALE = 1.6;
const hues = Array.from({ length: 60 }, (_, i) => `hsl(${i * 6} 92% 58%)`);
/** วาดเฉพาะส่วนที่เพิ่มขึ้น ภาพละเอียดแค่ไหนก็ลื่นเท่าเดิม */
export class Painter {
  private c: CanvasRenderingContext2D; private version = -1; private stroke = 0; private point = 0;
  constructor(canvas: HTMLCanvasElement) {
    canvas.width = BOARD_W * SCALE;
    canvas.height = BOARD_H * SCALE;
    this.c = canvas.getContext('2d')!;
    this.c.scale(SCALE, SCALE);
    this.c.lineCap = this.c.lineJoin = 'round';
  }
  paint() {
    const { c } = this;
    if (this.version !== board.version) {
      this.version = board.version;
      this.stroke = this.point = 0;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, BOARD_W, BOARD_H);
    }
    for (; this.stroke < board.strokes.length; this.stroke++, this.point = 0) {
      const s = board.strokes[this.stroke], n = s.p.length / 2, rainbow = INKS[s.c] === 'rainbow';
      c.lineWidth = BRUSHES[s.w];
      c.strokeStyle = INKS[s.c];
      for (; this.point < n; this.point++) {
        const i = this.point, at = (k: number) => [s.p[Math.max(0, k) * 2], s.p[Math.max(0, k) * 2 + 1]], [x, y] = at(i), [px, py] = at(i - 1), [qx, qy] = at(i - 2);
        if (rainbow) c.strokeStyle = hues[i % 60];
        c.beginPath();
        if (i < 2) { c.moveTo(px, py); c.lineTo(x + (i ? 0 : 0.01), y); } else { c.moveTo((qx + px) / 2, (qy + py) / 2); c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); c.lineTo(x, y); }
        c.stroke();
      }
      if (this.stroke === board.strokes.length - 1) break;
    }
  }
}
