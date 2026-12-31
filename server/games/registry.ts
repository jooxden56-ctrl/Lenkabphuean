import type { GameOptions } from '../../shared/types.ts';
import { UserError } from '../errors.ts';
import type { GameModule } from './module.ts';
import { ludo } from './ludo.ts';
import { quiz } from './quiz.ts';
import { racing } from './racing.ts';
import { xo } from './xo.ts';
import { hos } from './hos.ts';
import { snakes } from './snakes.ts';
import { draw } from './draw.ts';

/** เพิ่มเกมใหม่: เขียนโมดูลตาม GameModule แล้วใส่ไว้ในรายการนี้ */
const modules: GameModule[] = [draw, snakes, hos, xo, ludo, quiz, racing];

const byId = new Map(modules.map((m) => [m.meta.id, m]));
export const gameList = modules.map((m) => m.meta);

export function getGame(id: unknown): GameModule {
  const game = byId.get(id as string);
  if (!game) throw new UserError('ไม่รู้จักเกมนี้');
  return game;
}

/** รับเฉพาะตัวเลือกที่เกมประกาศไว้ ที่เหลือใช้ค่าเริ่มต้น */
export function cleanOptions(game: GameModule, input: unknown): GameOptions {
  const given = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return Object.fromEntries(game.meta.options.map((o) => [
    o.key, o.choices.some((c) => c.value === given[o.key]) ? given[o.key] as string | number : o.default,
  ]));
}
