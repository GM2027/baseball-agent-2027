/** 리그 경쟁력이 첫 평가 때보다 얼마나 달라졌는지. 몸값과 해외 계약 난이도가 함께 쓴다. 계산이 겹치지 않게 이 파일에만 둔다 */
import type { WorldRank } from './types';

/** 처음 평가한 점수와의 차이. 한 해 성적으로 시장이 흔들리지 않게 10점까지만 본다 */
export function heatOf(s: { rank?: WorldRank }, id: string): number {
  const l = s.rank?.lg; if (!l || l.length < 2) return 0;
  const a = l.at(-1)!.v[id], b = l[0].v[id];
  return a && b ? Math.max(-10, Math.min(10, a[0] - b[0])) : 0;
}
/** 그 리그의 시세에 곱하는 값. 5%를 넘게 움직이지 않는다 */
export const heatPay = (s: { rank?: WorldRank }, id: string) => 1 + heatOf(s, id) / 200;
/** 국내 선수를 보는 해외 구단의 평가. 국내 리그가 강해지고 상대 리그가 약해지면 문턱이 낮아진다 */
export const heatGate = (s: { rank?: WorldRank }, league: string) => Math.max(-4, Math.min(4, (heatOf(s, 'KPB') - heatOf(s, league)) * 0.4));
