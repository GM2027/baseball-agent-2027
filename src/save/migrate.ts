import type { GameState } from '../engine/types';
import { SAVE_VERSION } from '../engine/types';
import { assignFaces } from '../engine/faces';
import { neutralSkills } from '../engine/founding';

/**
 * 저장 버전별 변환 단계. 키는 "변환 전 버전".
 * 예) SAVE_VERSION을 3으로 올릴 때: 2: (s) => { s.newField ??= 기본값; }
 */
const STEPS: Record<number, (s: Record<string, unknown>) => void> = {
  // 1 → 2: 에이전트 능력치. 효과가 0인 기준값을 주어 기존 게임의 균형을 바꾸지 않는다
  1: (s) => { const a = s.agent; if (isObj(a)) a.skills ??= neutralSkills(); },
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 외부에서 들어온 데이터를 검사하고 최신 버전으로 올린다. 문제가 있으면 예외를 던진다. */
export function upgrade(input: unknown): GameState {
  if (!isObj(input)) throw new Error('저장 파일 형식이 아닙니다.');
  const s = structuredClone(input) as Record<string, unknown>;
  if (!isNum(s.version)) throw new Error('BASEBALL AGENT 저장 파일이 아닙니다.');
  if (s.version > SAVE_VERSION) throw new Error('더 새로운 버전에서 만든 저장 파일입니다. 게임을 새로고침해 업데이트하세요.');
  while ((s.version as number) < SAVE_VERSION) {
    STEPS[s.version as number]?.(s);
    s.version = (s.version as number) + 1;
  }
  const arrays = ['rivals', 'schedule', 'negotiations', 'inbox', 'news', 'ledger', 'missions', 'history'];
  const bad = (what: string) => new Error(`저장 파일이 손상됐습니다. (${what})`);
  for (const k of arrays) if (!Array.isArray(s[k])) throw bad(k);
  for (const k of ['players', 'teams', 'agency', 'agent', 'done']) if (!isObj(s[k])) throw bad(k);
  if (typeof s.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.date) || Number.isNaN(Date.parse(s.date))) throw bad('날짜');
  const g = s as unknown as GameState;
  if (![g.year, g.rng, g.seq, g.agency.cash, g.agency.reputation, g.agency.ap].every(isNum)) throw bad('숫자 데이터');
  if (!isObj(g.agent.skills) || !Object.values(g.agent.skills).every(isNum)) throw bad('에이전트 능력치');
  if (Object.keys(g.teams).length !== 10) throw bad('구단');
  for (const [id, p] of Object.entries(g.players)) {
    if (!isObj(p) || p.id !== id || typeof p.name !== 'string' || !isNum(p.ovr) || !isObj(p.ratings) || !Array.isArray(p.career)) throw bad(`선수 ${id}`);
  }
  if (g.ledger.some((l) => !isNum(l.amount)) || new Set(g.ledger.map((l) => l.key)).size !== g.ledger.length) throw bad('장부');
  // 얼굴 이미지가 생기기 전에 만든 저장에도 얼굴을 배정한다
  assignFaces(g);
  return g;
}
