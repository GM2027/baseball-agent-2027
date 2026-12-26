/**
 * 선수 얼굴 배정. 처음 정해진 얼굴은 나이, 계약, 이적과 상관없이 은퇴할 때까지 바뀌지 않는다. 나이대는 처음 배정할 때만 본다.
 */
import type { GameState, Look, Player } from './types';
import { ageOf, hash01 } from './util';

/** public/face 에 있는 얼굴 수. y = 유망주와 신인, 10대, t = 20대 프로선수, o = 32세 이상 프로선수, v = 그 밖의 27세 이상, j = 일본 선수, a = 미국·중남미 선수, w = 대만 선수. 파일을 추가하면 숫자만 늘리면 된다. */
export const FACE_COUNT = { y: 385, t: 60, o: 60, v: 72, j: 108, a: 240, w: 60 };
/** 뺀 얼굴. 원본에 몸이 없어 유니폼 마스크를 만들 수 없다. 남은 얼굴의 번호는 바꾸지 않는다. */
export const REMOVED_FACES = new Set(['y025', ...Array.from({ length: 12 }, (_, i) => `y0${38 + i}`)]);
const ids = (k: keyof typeof FACE_COUNT) => Array.from({ length: FACE_COUNT[k] }, (_, i) => `${k}${String(i + 1).padStart(3, '0')}`).filter((id) => !REMOVED_FACES.has(id));
const POOL = { y: ids('y'), t: ids('t'), o: ids('o'), v: ids('v') };
/** 한 장씩 나눈 나이대: 0은 24세 이하, 1은 25~29세, 2는 30세 이상 */
const byAge = (l: string[], code: string, pools: string[][]) => l.forEach((id, i) => pools[Number(code[i])].push(id));
/** 일본 선수의 나이대별 사진: 24세 이하, 25~29세, 30세 이상. 넷째 묶음(j037~j048)은 앳된 얼굴과 수염 난 얼굴이 번갈아 있다 */
const J = ids('j'), JP = [J.filter((_, i) => i < 12 || (i >= 36 && i < 48 && i % 2 === 0)), J.slice(12, 24), J.filter((_, i) => (i >= 24 && i < 36) || (i >= 36 && i < 48 && i % 2 === 1))];
byAge(J.slice(48), '020120122201' + '012011010120' + '102021120210' + '022020210212' + '120201210112', JP);
const jpPool = (age: number) => JP[age <= 24 ? 0 : age <= 29 ? 1 : 2];
/** 미국·중남미 선수의 나이대별 사진: 12장씩 열다섯 묶음 가운데 3, 6, 14번째가 가장 앳되고, 2, 4, 8, 9, 13번째가 가장 원숙하다. 미국 리그의 현지 선수와 국내 구단의 외국인 선수가 함께 쓴다 */
const A = ids('a'), sheets = (...n: number[]) => n.flatMap((i) => A.slice(i * 12 - 12, i * 12)), AM = [sheets(3, 6, 14), sheets(1, 5, 7, 10, 11, 12, 15), sheets(2, 4, 8, 9, 13)];
byAge(A.slice(180), '121010212010' + '102210202012' + '101211121101' + '101211202002' + '221020212011', AM);
const amPool = (age: number) => AM[age <= 24 ? 0 : age <= 29 ? 1 : 2];
/** 대만 선수의 나이대별 사진 */
const W = ids('w'), TW: string[][] = [[], [], []];
byAge(W, '111111012101011110101101120210202102121122012101111111012101', TW);
const twPool = (age: number) => TW[age <= 24 ? 0 : age <= 29 ? 1 : 2];
/** 국적에 맞는 사진 묶음 */
const kindOf = (p: Player) => (p.nationality === '대한민국' ? 'k' : p.nationality === '일본' ? 'j' : p.nationality === '대만' ? 'w' : 'a');
/** 드래프트되거나 육성선수로 입단한 해와 그다음 첫 시즌 */
const isRookie = (s: GameState, p: Player) => ((p.draft ?? p.entry)?.year ?? 0) >= s.year - 1;
/** 처음 배정할 때 쓰는 나이대 전용 사진. 20대는 t(신인 제외), 32세 이상은 o. 방출돼 소속이 없는 프로선수도 포함한다 */
export function ownPool(s: GameState, p: Player): 't' | 'o' | undefined {
  if (p.status !== '프로' && p.status !== '해외' && !(p.status === '무소속' && p.formerTeam)) return;
  const age = ageOf(s, p);
  return age >= 32 ? 'o' : age >= 20 && age <= 29 && !isRookie(s, p) ? 't' : undefined;
}

/** 얼굴이 없는 선수에게 가장 적게 쓰인 얼굴을 준다. 같은 구단 안에서는 되도록 겹치지 않는다. 난수를 소비하지 않는다. */
export function assignFaces(s: GameState) {
  const used = new Map<string, number>(), team = new Set<string>();
  const mark = (p: Player) => { used.set(p.faceId!, (used.get(p.faceId!) ?? 0) + 1); if (p.teamId) team.add(p.teamId + p.faceId); };
  const all = Object.values(s.players);
  // 지금은 없는 사진을 쓰던 선수만 새로 배정받는다
  for (const p of all) if (p.faceId && (REMOVED_FACES.has(p.faceId) || (/[jaw]/.test(p.faceId[0]) && p.faceId[0] !== kindOf(p)))) delete p.faceId;
  for (const p of all) if (p.faceId && p.status !== '은퇴') mark(p);
  for (const p of all) {
    const k = kindOf(p), age = ageOf(s, p);
    if (p.faceId) continue;
    // 일본과 대만 선수는 나이대 사진이 모자라면 아직 쓰지 않은 다른 나이대 사진을 쓴다
    const jp = k === 'j' ? jpPool(age) : k === 'w' ? twPool(age) : null;
    let best = '', bv = Infinity;
    for (const f of k === 'j' ? J : k === 'w' ? W : k === 'a' ? amPool(age) : POOL[ownPool(s, p) ?? (age <= 26 ? 'y' : 'v')]) {
      const v = (used.get(f) ?? 0) * (jp ? 2 : 1) + (jp && !jp.includes(f) ? 0.95 : 0) + (p.teamId && team.has(p.teamId + f) ? 3 : 0) + hash01(p.id + f) * 0.9;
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
