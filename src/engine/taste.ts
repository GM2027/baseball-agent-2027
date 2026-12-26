/**
 * 선호 리그: 한국, 일본, 미국 가운데 선수가 뛰고 싶어 하는 순서.
 * 성격, 커리어 목표, 나이, 해외 경험과 현지 적응으로 정하고 난수는 쓰지 않는다. 선호는 계약 의사를 움직일 뿐 계약을 보장하거나 막지 않는다.
 */
import type { GameState, Personality, Player } from './types';
import { leagueOf } from './data/overseas';
import { HOME } from './data/teams';
import { ageOf, clamp, hash01 } from './util';

export type Land = 'KR' | 'JP' | 'US';
export const LANDS: Record<Land, string> = { KR: '한국', JP: '일본', US: '미국' };
/** 성격마다 끌리는 정도: 한국, 일본, 미국 */
const MIND: Record<Personality, [number, number, number]> = { 야심: [-7, 3, 9], 의리: [11, -2, -6], 신중: [5, 4, -4], 성실: [2, 3, 0], 낙천: [0, 1, 5], 다혈질: [1, -3, 4] };
/** 밸런스 설정값: 한국 리그에 기본으로 얹는 선호. 대부분은 한국을 먼저 꼽고, 야심이 크거나 해외 진출이 목표인 일부만 해외를 먼저 꼽는다 */
export const HOMELY = 14;
const landOf = (teamId: string | null | undefined): Land => { const L = leagueOf(teamId); return !L ? 'KR' : L.country === '일본' ? 'JP' : 'US'; };
export function tasteOf(s: GameState, p: Player): Record<Land, number> {
  const age = ageOf(s, p), m = MIND[p.personality], h = (k: Land) => (hash01(`${p.id}${k}land`) - 0.5) * 20, go = p.goal === '해외 진출', v = { KR: HOMELY + m[0] + h('KR'), JP: m[1] + h('JP'), US: m[2] + h('US') };
  if (go) { v.KR -= 14; v.JP += 6; v.US += 8; }
  if (age >= 32) { v.KR += 6; v.US -= 4; } else if (age <= 27) v.US += 2;
  // 어릴 때 해외를 택한 선수는 그 무대에서 성공하고 싶어 한다
  if (p.trip && !p.trip.back) { if (p.trip.k === 'direct') { v.US += 4; v.JP += 2; v.KR -= 6; } if (p.trip.go === 'home') v.KR += 14; if (p.trip.go === 'stay') v.KR -= 6; }
  if (p.adapt && p.adapt.at !== 'TWL') { const k: Land = p.adapt.at === 'JPL' ? 'JP' : 'US'; v[k] += p.adapt.v >= 75 ? 8 : p.adapt.v < 35 && p.career.some((c) => c.overseas) ? -6 : 0; }
  return v;
}
export const landOrder = (s: GameState, p: Player): Land[] => { const v = tasteOf(s, p); return (Object.keys(v) as Land[]).sort((a, b) => v[b] - v[a]); };
/** 이 구단의 리그가 계약 의사를 움직이는 폭 */
export function landFit(s: GameState, p: Player, teamId: string): number {
  // 대만은 한국, 일본, 미국을 견주는 선호 순서에 넣지 않고 새 기회를 찾는 마음만 본다
  if (tw(teamId)) return Math.round((hash01(`${p.id}TWland`) - 0.5) * 8 + (ageOf(s, p) >= 31 ? 3 : 0) + (p.releasedYear ? 3 : 0) - (p.personality === '야심' ? 5 : 1));
  const v = tasteOf(s, p), avg = (v.KR + v.JP + v.US) / 3;
  return Math.round(clamp((v[landOf(teamId)] - avg) * 0.7, -8, 12));
}
const tw = (id: string) => leagueOf(id)?.id === 'TWL';
export const landText = (s: GameState, p: Player) => landOrder(s, p).map((k) => LANDS[k]).join(' > ');
export function landWhy(s: GameState, p: Player, teamId: string): string | null {
  const f = landFit(s, p, teamId), n = tw(teamId) ? '대만' : LANDS[landOf(teamId)]; return f >= 4 ? `${n} 리그 선호` : f <= -4 ? `${n} 리그는 덜 선호` : null;
}
/** 해외로 나가고 싶은 정도. 1이 보통 */
export const awayWish = (s: GameState, p: Player) => { const v = tasteOf(s, p); return clamp(1 + (Math.max(v.JP, v.US) - v.KR + 9) / 40, 0.6, 1.4); };
export const landLine = (s: GameState, p: Player) => { const k = landOrder(s, p)[0]; return k === 'KR' ? `${HOME.KPB}에서 뛰는 것을 가장 원합니다` : `${LANDS[k]} 리그를 가장 원합니다`; };
