/** 신체와 투구 정보. 저장하지 않고 선수 id와 공개 능력치에서 계산하므로 늘 같은 값이 나온다 */
import type { PitRatings, Player } from './types';
import { hash01, isPitcher } from './util';

const TALL: Record<string, number> = { SP: 186, RP: 184, C: 180, '1B': 185, '2B': 177, '3B': 183, SS: 180, LF: 183, CF: 180, RF: 183 };
export function bodyOf(p: Player): { cm: number; kg: number } {
  const h = (k: string) => hash01(p.id + k) + hash01(k + p.id) - 1, cm = Math.round((TALL[p.pos] ?? 182) + h('cm') * 9);
  return { cm, kg: Math.round((cm - 100) * (p.pos === 'C' || p.pos === '1B' ? 1.1 : 1.02) + h('kg') * 9) };
}
const PITCH = ['슬라이더', '커브', '체인지업', '스플리터', '투심', '커터'];
/** 던지는 공과 최고 구속. 리포트가 없으면 구속은 5km/h 폭으로만 알 수 있다 */
export function pitchOf(p: Player, sure: boolean): { kinds: string[]; speed: string } | null {
  if (!isPitcher(p)) return null;
  const r = p.ratings as PitRatings, n = r.breaking >= 68 ? 4 : r.breaking >= 52 ? 3 : 2, km = Math.round(121 + r.velocity * 0.39), lo = Math.floor(km / 5) * 5;
  return { kinds: ['직구', ...[...PITCH].sort((a, b) => hash01(p.id + a) - hash01(p.id + b)).slice(0, n)], speed: sure ? `${km}km/h` : `${lo}~${lo + 5}km/h` };
}
