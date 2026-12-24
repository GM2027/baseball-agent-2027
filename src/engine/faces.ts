/**
 * 선수 얼굴 배정. 처음 정해진 얼굴은 나이, 계약, 이적과 상관없이 은퇴할 때까지 바뀌지 않는다. 나이대는 처음 배정할 때만 본다.
 */
import type { GameState, Look, Player } from './types';
import { ageOf, hash01 } from './util';

/** public/face 에 있는 얼굴 수. y = 유망주와 신인, 10대, t = 20대 프로선수, o = 32세 이상 프로선수, v = 그 밖의 27세 이상, j = 일본 선수. 파일을 추가하면 숫자만 늘리면 된다. */
export const FACE_COUNT = { y: 217, t: 60, o: 60, v: 72, j: 48 };
/** 뺀 얼굴. 원본에 몸이 없어 유니폼 마스크를 만들 수 없다. 남은 얼굴의 번호는 바꾸지 않는다. */
export const REMOVED_FACES = new Set(['y025', ...Array.from({ length: 12 }, (_, i) => `y0${38 + i}`)]);
const ids = (k: keyof typeof FACE_COUNT) => Array.from({ length: FACE_COUNT[k] }, (_, i) => `${k}${String(i + 1).padStart(3, '0')}`).filter((id) => !REMOVED_FACES.has(id));
const POOL = { y: ids('y'), t: ids('t'), o: ids('o'), v: ids('v') };
/** 일본 선수의 나이대별 사진: 24세 이하, 25~29세, 30세 이상. 넷째 묶음(j037~j048)은 앳된 얼굴과 수염 난 얼굴이 번갈아 있다 */
const J = ids('j'), JP = [J.filter((_, i) => i < 12 || (i >= 36 && i % 2 === 0)), J.slice(12, 24), J.filter((_, i) => (i >= 24 && i < 36) || (i >= 36 && i % 2 === 1))];
const jpPool = (age: number) => JP[age <= 24 ? 0 : age <= 29 ? 1 : 2];
/** 드래프트된 해와 그다음 첫 시즌 */
const isRookie = (s: GameState, p: Player) => !!p.draft && p.draft.year >= s.year - 1;
/** 처음 배정할 때 쓰는 나이대 전용 사진. 20대는 t(신인 제외), 32세 이상은 o. 방출돼 소속이 없는 프로선수도 포함한다 */
export function ownPool(s: GameState, p: Player): 't' | 'o' | undefined {
  if (p.status !== '프로' && p.status !== '해외' && !(p.status === '무소속' && p.formerTeam)) return;
  const age = ageOf(s, p);
  return age >= 32 ? 'o' : age >= 20 && age <= 29 && !isRookie(s, p) ? 't' : undefined;
}

/** 얼굴이 없는 국내 선수와 일본 선수에게 가장 적게 쓰인 얼굴을 준다. 같은 구단 안에서는 되도록 겹치지 않는다. 난수를 소비하지 않는다. */
export function assignFaces(s: GameState) {
  const used = new Map<string, number>(), team = new Set<string>();
  const mark = (p: Player) => { used.set(p.faceId!, (used.get(p.faceId!) ?? 0) + 1); if (p.teamId) team.add(p.teamId + p.faceId); };
  const all = Object.values(s.players);
  // 지금은 없는 사진을 쓰던 선수만 새로 배정받는다
  for (const p of all) if (p.faceId && (REMOVED_FACES.has(p.faceId) || (p.faceId[0] === 'j' && p.nationality !== '일본'))) delete p.faceId;
  for (const p of all) if (p.faceId && p.status !== '은퇴') mark(p);
  for (const p of all) {
    // 일본을 뺀 외국인 선수용 얼굴은 아직 없어 기본 실루엣을 쓴다
    const jp = p.nationality === '일본';
    if (p.faceId || (!jp && p.nationality !== '대한민국')) continue;
    let best = '', bv = Infinity;
    for (const f of jp ? jpPool(ageOf(s, p)) : POOL[ownPool(s, p) ?? (ageOf(s, p) <= 26 ? 'y' : 'v')]) {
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
