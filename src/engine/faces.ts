/** 선수 얼굴 배정. 얼굴은 한 번 정해지면 이적하거나 나이가 들어도 바뀌지 않는다. */
import type { GameState, Look, Player } from './types';
import { ageOf, hash01 } from './util';

/** public/face 에 있는 얼굴 수. y = 젊은 선수, v = 베테랑. 파일을 추가하면 숫자만 늘리면 된다. */
export const FACE_COUNT = { y: 61, v: 48 };
const ids = (k: 'y' | 'v') => Array.from({ length: FACE_COUNT[k] }, (_, i) => `${k}${String(i + 1).padStart(3, '0')}`);
const POOL = { y: ids('y'), v: ids('v') };

/** 얼굴이 없는 국내 선수에게 가장 적게 쓰인 얼굴을 준다. 같은 구단 안에서는 되도록 겹치지 않는다. 난수를 소비하지 않는다. */
export function assignFaces(s: GameState) {
  const used = new Map<string, number>(), team = new Set<string>();
  const mark = (p: Player) => { used.set(p.faceId!, (used.get(p.faceId!) ?? 0) + 1); if (p.teamId) team.add(p.teamId + p.faceId); };
  const all = Object.values(s.players);
  for (const p of all) if (p.faceId && p.status !== '은퇴') mark(p);
  for (const p of all) {
    // 외국인 선수용 얼굴은 아직 없어 기본 실루엣을 쓴다
    if (p.faceId || p.nationality !== '대한민국') continue;
    let best = '', bv = Infinity;
    for (const f of POOL[ageOf(s, p) <= 26 ? 'y' : 'v']) {
      const v = (used.get(f) ?? 0) + (p.teamId && team.has(p.teamId + f) ? 3 : 0) + hash01(p.id + f) * 0.9;
      if (v < bv) { bv = v; best = f; }
    }
    p.faceId = best;
    mark(p);
  }
}

/** x·y는 이미지 크기 대비 %, s는 배율 */
export const LOOK: Look = { kit: 'home', cap: true, x: 0, y: 0, s: 1, capX: 0, capY: 0, capS: 1 };
export const LOOK_RANGE = {
  x: [-10, 10, 0.5, '얼굴 좌우'], y: [-10, 10, 0.5, '목 높이'], s: [0.85, 1.15, 0.01, '얼굴 크기'],
  capX: [-10, 10, 0.5, '모자 좌우'], capY: [-10, 10, 0.5, '모자 높이'], capS: [0.85, 1.2, 0.01, '모자 크기'],
} as const;
