/** LIVE EDITOR의 선수 편집. 값 검사는 로스터 패치와 같은 규칙을 쓴다. 화면은 설정에서 편집 모드를 켠 동안에만 이 함수를 부른다. */
import type { GameState } from './types';
import { applyRosterPatch, type PatchPlayer } from './rosterPatch';
import type { Result } from './recruiting';

export type PlayerEdit = Pick<PatchPlayer, 'name' | 'ratings' | 'pot' | 'fame' | 'salary'>;
export function editPlayer(s: GameState, id: string, e: PlayerEdit): Result {
  const p = s.players[id];
  if (!p || p.status === '은퇴') return { ok: false, msg: '편집할 수 없는 선수입니다.' };
  try { Object.assign(p, applyRosterPatch(s, { type: 'baseball-agent-roster', players: [{ id, ...e }] }).state.players[id]); } catch (err) { return { ok: false, msg: (err as Error).message.replace(/^1번째 선수(\(.*?\))?: /, '') }; }
  const me = s.legacy.people.find((q) => q.id === id);
  if (me) me.name = p.name;
  return { ok: true, msg: `${p.name} 선수를 편집했습니다.` };
}
