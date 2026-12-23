/** LIVE EDITOR. 값 검사는 로스터 패치와 같은 규칙을 쓰고, 자금은 장부를 거쳐 바꾼다. */
import type { GameState } from './types';
import { applyRosterPatch } from './rosterPatch';
import { features } from './features';
import { post } from './finance';
import { checkLegacy } from './legacy';
import { maxAp } from './advance';
import { clamp, nextId } from './util';
import type { Result } from './recruiting';

const LOCKED: Result = { ok: false, msg: 'LIVE EDITOR를 보유해야 편집할 수 있습니다.' };
export const CASH_MAX = 1e8;

export interface PlayerEdit { name?: string; ratings?: Record<string, number>; pot?: number; fame?: number; salary?: number; trust?: number; heal?: boolean }
export function editPlayer(s: GameState, id: string, e: PlayerEdit): Result {
  if (!features.editor) return LOCKED;
  const p = s.players[id];
  if (!p || p.status === '은퇴') return { ok: false, msg: '편집할 수 없는 선수입니다.' };
  const { trust, heal, ...x } = e;
  if (trust !== undefined && !(trust >= 0 && trust <= 100)) return { ok: false, msg: '신뢰도는 0~100이어야 합니다.' };
  let next;
  try { next = applyRosterPatch(s, { type: 'baseball-agent-roster', players: [{ id, ...x }] }).state.players[id]; } catch (err) { return { ok: false, msg: (err as Error).message.replace(/^1번째 선수(\(.*?\))?: /, '') }; }
  Object.assign(p, next);
  if (trust !== undefined && p.agencyId === 'me') p.trust = trust;
  if (heal) p.injury = null;
  const me = s.legacy.people.find((q) => q.id === id);
  if (me) me.name = p.name;
  s.legacy.edited = s.date;
  return { ok: true, msg: `${p.name} 선수를 편집했습니다.` };
}

export function editAgency(s: GameState, e: { cash: number; reputation: number; ap: number }): Result {
  if (!features.editor) return LOCKED;
  if (![e.cash, e.reputation, e.ap].every(Number.isFinite) || e.cash < 0 || e.cash > CASH_MAX) return { ok: false, msg: '자금은 0원에서 1조 원 사이로 입력하세요.' };
  post(s, `edit:${nextId(s, 'e')}`, '에디터 조정', Math.round(e.cash) - s.agency.cash, 'LIVE EDITOR 자금 조정');
  s.agency.reputation = Math.round(clamp(e.reputation, 0, 100) * 10) / 10;
  s.agency.ap = Math.round(clamp(e.ap, 0, maxAp(s)));
  s.legacy.edited = s.date;
  checkLegacy(s);
  return { ok: true, msg: '회사 상태를 편집했습니다.' };
}
