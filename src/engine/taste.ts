/**
 * 선호 리그: 한국, 일본, 미국 가운데 선수가 지금 가장 뛰고 싶어 하는 한 곳.
 * 성격과 목표가 바탕이고, 나이·기량·수상·국제대회·부상·출전 기회·현지 적응에 따라 그때그때 바뀐다(`moods`). 난수는 쓰지 않는다. 선호는 계약 의사를 움직일 뿐 계약을 보장하거나 막지 않는다.
 */
import type { GameState, Personality, Player } from './types';
import { leagueOf } from './data/overseas';
import { HOME } from './data/teams';
import { ageOf, clamp, hash01 } from './util';

export type Land = 'KR' | 'JP' | 'US';
export const LANDS: Record<Land, string> = { KR: '한국', JP: '일본', US: '미국' };
/** 성격마다 끌리는 정도: 한국, 일본, 미국 */
const MIND: Record<Personality, [number, number, number]> = { 야심: [-7, 0, 11], 의리: [11, -3, -4], 신중: [5, 2, 0], 성실: [2, 0, 3], 낙천: [0, -1, 7], 다혈질: [1, -5, 6] };
/** 밸런스 설정값: 한국 리그에 기본으로 얹는 선호. 대부분은 한국을 먼저 꼽고, 야심이 크거나 해외 진출이 목표인 일부만 해외를 먼저 꼽는다 */
export const HOMELY = 14;
const landOf = (teamId: string | null | undefined): Land => { const L = leagueOf(teamId); return !L ? 'KR' : L.country === '일본' ? 'JP' : 'US'; };
/** 지금 상황이 선호를 움직이는 이유와 폭: 한국, 일본, 미국 */
type Mood = [string, number, number, number];
export function moods(s: GameState, p: Player): Mood[] {
  const age = ageOf(s, p), l: Mood[] = [], add = (...m: Mood) => { l.push(m); }, near = (y: number) => y >= s.year - 1, at = p.overseas && !p.overseas.startsWith('TWL') ? landOf(p.overseas) : null;
  if (age >= 32) add('베테랑이 된 나이', 6, 2, -5); else if (age <= 27) add('젊은 나이', 0, 0, 2);
  if (p.status !== '아마추어') {
    if (p.ovr >= 76) add('국내 정상급 기량', 0, Math.min(3, (p.ovr - 74) * 0.4), Math.min(10, (p.ovr - 74) * 0.9));
    const up = p.ovr - (p.lastOvr ?? p.ovr); if (up >= 3) add('올해의 성장세', 0, 2, 3); else if (up <= -2) add('기량 하락', 4, 0, -2);
    if (p.awards.some((a) => near(Number(a.slice(0, 4))) && !a.endsWith('국가대표'))) add('최근 수상', 0, 1, 5);
    if (p.injuries.reduce((n, x) => n + (near(Number(x.from.slice(0, 4))) ? x.days : 0), 0) >= 45) add('최근의 긴 부상', 5, 0, -2);
    const play = p.rel?.play; if (play !== undefined && play < 35) { if (at) add('해외에서 줄어든 출전 기회', 7, at === 'JP' ? -5 : 0, at === 'US' ? -5 : 0); else if (p.teamId) add('부족한 출전 기회', -5, 3, 1); }
  }
  if (p.intl?.some((x) => near(x.y))) add('국제대회 경험', 0, 3, 3);
  // 어릴 때 해외를 택한 선수는 그 무대에서 성공하고 싶어 한다
  if (p.trip && !p.trip.back) { if (p.trip.k === 'direct') add('어릴 때 택한 해외 무대', -6, 2, 4); if (p.trip.go === 'home') add('국내 복귀를 바라는 마음', 14, 0, 0); if (p.trip.go === 'stay') add('해외에서 더 뛰고 싶은 마음', -6, 0, 0); }
  if (p.adapt && p.adapt.at !== 'TWL') { const jp = p.adapt.at === 'JPL', d = p.adapt.v >= 75 ? 8 : p.adapt.v < 35 && p.career.some((c) => c.overseas) ? -6 : 0; if (d) add(d > 0 ? '순조로운 현지 적응' : '힘겨운 현지 적응', 0, jp ? d : 0, jp ? 0 : d); }
  return l;
}
export function tasteOf(s: GameState, p: Player): Record<Land, number> {
  const m = MIND[p.personality], h = (k: Land) => (hash01(`${p.id}${k}land`) - 0.5) * 20, go = p.goal === '해외 진출', v = { KR: HOMELY + m[0] + h('KR'), JP: m[1] + h('JP'), US: m[2] + h('US') };
  if (go) { v.KR -= 14; v.JP += 3; v.US += 10; }
  for (const [, kr, jp, us] of moods(s, p)) { v.KR += kr; v.JP += jp; v.US += us; }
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
export const landText = (s: GameState, p: Player) => `${LANDS[landOrder(s, p)[0]]} 리그`;
/** 지금 그 리그를 꼽는 데 가장 크게 작용한 까닭 */
export function landCause(s: GameState, p: Player): string {
  const i = { KR: 1, JP: 2, US: 3 }[landOrder(s, p)[0]] as 1 | 2 | 3, pull = (m: Mood) => m[i] - (i === 1 ? Math.max(m[2], m[3]) : m[1]), best = moods(s, p).sort((a, b) => pull(b) - pull(a))[0];
  return best && pull(best) >= 2 ? best[0] : p.goal === '해외 진출' && i > 1 ? '해외 진출이 목표' : `${p.personality} 성격`;
}
export function landWhy(s: GameState, p: Player, teamId: string): string | null {
  const f = landFit(s, p, teamId), n = tw(teamId) ? '대만' : LANDS[landOf(teamId)]; return f >= 4 ? `${n} 리그 선호` : f <= -4 ? `${n} 리그는 덜 선호` : null;
}
/** 해외로 나가고 싶은 정도. 1이 보통 */
export const awayWish = (s: GameState, p: Player) => { const v = tasteOf(s, p); return clamp(1 + (Math.max(v.JP, v.US) - v.KR + 9) / 40, 0.6, 1.4); };
export const landLine = (s: GameState, p: Player) => { const k = landOrder(s, p)[0]; return k === 'KR' ? `${HOME.KPB}에서 뛰는 것을 가장 원합니다` : `${LANDS[k]} 리그를 가장 원합니다`; };
