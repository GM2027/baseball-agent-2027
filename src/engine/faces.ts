/** 선수 얼굴 배정. 이적하거나 나이가 들어도 바뀌지 않는다. 20대 선수가 신인 시즌을 마칠 때만 프로 사진으로 한 번 바꾼다. */
import type { GameState, Look, Player } from './types';
import { ageOf, hash01 } from './util';

/** public/face 에 있는 얼굴 수. y = 유망주와 신인, 10대, t = 20대 프로선수, v = 베테랑. 파일을 추가하면 숫자만 늘리면 된다. */
export const FACE_COUNT = { y: 157, t: 60, v: 72 };
/** 뺀 얼굴. 원본에 몸이 없어 유니폼 마스크를 만들 수 없다. 남은 얼굴의 번호는 바꾸지 않는다. */
export const REMOVED_FACES = new Set(['y025', ...Array.from({ length: 12 }, (_, i) => `y0${38 + i}`)]);
const ids = (k: keyof typeof FACE_COUNT) => Array.from({ length: FACE_COUNT[k] }, (_, i) => `${k}${String(i + 1).padStart(3, '0')}`).filter((id) => !REMOVED_FACES.has(id));
const POOL = { y: ids('y'), t: ids('t'), v: ids('v') };
/** 드래프트된 해와 그다음 첫 시즌 */
const isRookie = (s: GameState, p: Player) => !!p.draft && p.draft.year >= s.year - 1;
/** 신인을 뺀 20대 프로선수. 방출돼 소속이 없는 선수도 포함한다 */
export const isTwenties = (s: GameState, p: Player) => (p.status === '프로' || p.status === '해외' || (p.status === '무소속' && !!p.formerTeam)) && !isRookie(s, p) && ageOf(s, p) >= 20 && ageOf(s, p) <= 29;

/** 얼굴이 없는 국내 선수에게 가장 적게 쓰인 얼굴을 준다. 같은 구단 안에서는 되도록 겹치지 않는다. 난수를 소비하지 않는다. */
export function assignFaces(s: GameState) {
  const used = new Map<string, number>(), team = new Set<string>();
  const mark = (p: Player) => { used.set(p.faceId!, (used.get(p.faceId!) ?? 0) + 1); if (p.teamId) team.add(p.teamId + p.faceId); };
  const all = Object.values(s.players);
  // 지금은 뺀 얼굴을 쓰던 선수와, 아직 프로 사진이 없는 20대 프로선수는 새로 배정받는다
  for (const p of all) if (p.faceId && (REMOVED_FACES.has(p.faceId) || (p.faceId[0] !== 't' && isTwenties(s, p)))) delete p.faceId;
  for (const p of all) if (p.faceId && p.status !== '은퇴') mark(p);
  for (const p of all) {
    // 외국인 선수용 얼굴은 아직 없어 기본 실루엣을 쓴다
    if (p.faceId || p.nationality !== '대한민국') continue;
    let best = '', bv = Infinity;
    for (const f of POOL[isTwenties(s, p) ? 't' : ageOf(s, p) <= 26 ? 'y' : 'v']) {
      const v = (used.get(f) ?? 0) + (p.teamId && team.has(p.teamId + f) ? 3 : 0) + hash01(p.id + f) * 0.9;
      if (v < bv) { bv = v; best = f; }
    }
    p.faceId = best;
    mark(p);
  }
}

/** x·y는 이미지 크기 대비 %, s는 배율 */
export const LOOK: Look = { kit: 'home', x: 0, y: 0, s: 1 };
export const LOOK_RANGE = {
  s: [1, 1.4, 0.01, '확대'], x: [-20, 20, 0.5, '좌우'], y: [-20, 20, 0.5, '상하'],
} as const;
