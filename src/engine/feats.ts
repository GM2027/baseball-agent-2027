/** 에이전시 실적과 종합 점수. 우리 회사, 국내 경쟁사, 해외 회사에 모두 같은 식을 쓴다. */
import type { Feats, GameState } from './types';
import { features } from './features';

export const emptyFeats = (): Feats => ({ total: 0, deals: 0, mvp: 0, roy: 0, titles: 0, best: 0, nat: 0, abroad: 0, majors: 0 });
export const featsOf = (s: GameState, id: string | null): Feats | undefined => (id === 'me' ? s.legacy.feats : id ? s.rivals.find((r) => r.id === id)?.feats : undefined);

export function addAward(f: Feats | undefined, name: string) {
  if (!f) return;
  if (name.endsWith('MVP')) f.mvp++; else if (name.endsWith('신인왕')) f.roy++; else if (name.startsWith('베스트9')) f.best++; else f.titles++;
}
/** 체결한 구단 계약 */
export function addDeal(s: GameState, agencyId: string | null, total: number, league?: string) {
  const f = featsOf(s, agencyId);
  if (!f) return;
  f.total += Math.round(total); f.deals++;
  if (league) { f.abroad++; if (league === 'AMB') f.majors++; }
}

/** 종합 점수를 이루는 다섯 항목. 각각 0~100 */
export interface Parts { play: number; deal: number; award: number; abroad: number; rep: number }
export const PARTS: [keyof Parts, string, number, string][] = [
  ['play', '선수 성적', 0.25, '소속 선수의 실력과 최근 시즌 성적'], ['deal', '계약 실적', 0.25, '지금까지 체결한 구단 계약 총액'], ['award', '수상 경력', 0.2, '소속 선수의 MVP, 신인왕, 타이틀, 베스트9, 국가대표'],
  ['abroad', '해외 진출', 0.1, '해외 구단과 맺은 계약'], ['rep', '회사 명성', 0.2, '영입, 계약, 수상으로 오르는 명성'],
];
const fill = (v: number, k: number) => 100 * (1 - Math.exp(-Math.max(0, v) / k));
/** skill은 소속 선수마다 (평가 OVR - 55)를 0 이상으로 더한 값 */
export const partsOf = (f: Feats, reputation: number, skill: number): Parts => ({
  play: fill(skill, 220), deal: 100 * Math.min(1, Math.pow(f.total / 2e8, 0.4)), award: fill(f.mvp * 5 + f.roy * 3 + f.titles * 2 + f.best + f.nat * 0.3, 60), abroad: fill(f.majors * 2 + (f.abroad - f.majors), 8), rep: reputation,
});
/** 점수에 쓰는 항목과 비중. 해외 진출이 잠겨 있으면 그 비중을 나머지 항목에 비례해 나눈다. */
export const activeParts = () => (features.global ? PARTS : PARTS.filter(([k]) => k !== 'abroad').map(([k, label, w, hint]) => [k, label, w / 0.9, hint] as (typeof PARTS)[number]));
export const scoreOf = (p: Parts) => activeParts().reduce((n, [k, , w]) => n + p[k] * w, 0);
