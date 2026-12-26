/** 에이전시 실적과 종합 점수. 우리 회사, 국내 경쟁사, 해외 회사에 모두 같은 식을 쓴다. */
import type { Feats, GameState, YearBase } from './types';
import { isMajor } from './data/overseas';

export const emptyFeats = (): Feats => ({ total: 0, deals: 0, mvp: 0, roy: 0, titles: 0, best: 0, nat: 0, abroad: 0, majors: 0 });
export const featsOf = (s: GameState, id: string | null): Feats | undefined => (id === 'me' ? s.legacy.feats : id ? s.rivals.find((r) => r.id === id)?.feats : undefined);

/** 세계 순위에서 미국과 일본 1군의 성적과 수상은 국내보다 높게, 대만은 낮게 평가한다. 우리 회사와 모든 경쟁사에 똑같이 적용한다 */
export const LEAGUE_W: Record<string, number> = { AMB: 3, JPL: 1.8, TWL: 0.5 };
const awardLeague = (name: string) => (name.startsWith('미국 리그') ? 'AMB' : name.startsWith('일본 리그') ? 'JPL' : name.startsWith('대만 리그') ? 'TWL' : '');
const pointOf = (name: string) => (name.endsWith('MVP') ? 5 : name.endsWith('신인왕') ? 3 : name.startsWith('베스트9') ? 1 : 2);
/** 국내 회사 선수가 해외 1군에서 받은 상은 lg에 가중치를 더한다. 해외 회사는 점수를 낼 때 리그 가중치를 곱한다 */
export function addAward(f: Feats | undefined, name: string, home = false) {
  if (!f) return;
  const L = awardLeague(name), w = home || L === 'TWL' ? LEAGUE_W[L] : undefined;
  if (w) f.lg = Math.round(((f.lg ?? 0) + pointOf(name) * (w - 1)) * 100) / 100;
  if (name.endsWith('MVP')) f.mvp++; else if (name.endsWith('신인왕')) f.roy++; else if (name.startsWith('베스트9')) f.best++; else f.titles++;
}
export const baseOf = (s: GameState, id: string | null): YearBase | undefined => (id === 'me' ? s.legacy.base : id ? s.rivals.find((r) => r.id === id)?.base : undefined);
/** 체결한 구단 계약. fair는 여러 구단이 경쟁하는 계약의 시세이고, 협상 실력을 평가할 때만 쓴다 */
export function addDeal(s: GameState, agencyId: string | null, total: number, league?: string, fair = 0) {
  const f = featsOf(s, agencyId);
  if (!f) return;
  f.total += Math.round(total); f.deals++;
  const b = fair > 0 ? baseOf(s, agencyId) : undefined;
  if (b) { b.t += Math.round(total); b.fair += Math.round(fair); }
  if (isMajor(league)) { f.abroad++; if (league === 'AMB') f.majors++; }
}

/** 종합 점수를 이루는 다섯 항목. 각각 0~100 */
export interface Parts { play: number; deal: number; award: number; abroad: number; rep: number }
export const PARTS: [keyof Parts, string, number, string][] = [
  ['play', '선수 성적', 0.25, '소속 선수의 실력과 최근 시즌 성적. 미국 1군은 3배, 일본 1군은 1.8배로 평가'], ['deal', '계약 실적', 0.25, '체결한 구단 계약 총액. 오래된 계약은 해마다 10%씩 덜 반영'], ['award', '수상 경력', 0.2, '소속 선수의 MVP, 신인왕, 타이틀, 베스트9, 국가대표. 미국 1군은 3배, 일본 1군은 1.8배로 평가. 오래된 수상은 해마다 10%씩 덜 반영'],
  ['abroad', '해외 진출', 0.1, '미국과 일본 구단과 맺은 계약. 오래된 계약은 해마다 10%씩 덜 반영'], ['rep', '회사 명성', 0.2, '영입, 계약, 수상으로 오르는 명성'],
];
/** 해마다 지난 실적의 10%가 종합 점수에서 빠진다. 새 실적을 쌓지 않으면 점수와 순위가 내려간다 */
export const FADE = 0.1;
export function wearOut(x: { feats: Feats; worn?: Feats }) {
  const w = (x.worn ??= emptyFeats());
  for (const k of Object.keys(w) as (keyof Feats)[]) w[k] = Math.round((w[k]! + (x.feats[k]! - w[k]!) * FADE) * 100) / 100;
  if (x.feats.lg) w.lg = Math.round(((w.lg ?? 0) + (x.feats.lg - (w.lg ?? 0)) * FADE) * 100) / 100;
}
/** 종합 점수에 쓰는 실적 */
export const fresh = (f: Feats, worn?: Feats): Feats => { if (!worn) return f; const o = emptyFeats(); for (const k of Object.keys(o) as (keyof Feats)[]) o[k] = f[k]! - ((worn[k] as number | undefined) ?? 0); if (f.lg) o.lg = f.lg - (worn.lg ?? 0); return o; };
const fill = (v: number, k: number) => 100 * (1 - Math.exp(-Math.max(0, v) / k));
/** skill은 소속 선수마다 (평가 OVR - 55)를 0 이상으로 더한 값 */
export const partsOf = (f: Feats, reputation: number, skill: number, w = 1): Parts => ({
  play: fill(skill, 320), deal: 100 * Math.min(1, Math.pow(f.total / 3.5e8, 0.4)), award: fill((f.mvp * 5 + f.roy * 3 + f.titles * 2 + f.best) * w + (f.lg ?? 0) + f.nat * 0.3, 60), abroad: fill(f.majors * 2 + (f.abroad - f.majors), 8), rep: reputation,
});
export const scoreOf = (p: Parts) => PARTS.reduce((n, [k, , w]) => n + p[k] * w, 0);
