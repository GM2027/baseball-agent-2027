/** 소속 선수의 개인 목표. 나이, 능력치, 성격, 경력에 맞춰 정하고 이루면 다음 목표로 넘어간다 */
import type { CareerGoal, GameState, Personality, Player } from './types';
import { addNews, addReputation, addTrust, ageOf, clients, rnd } from './util';
import { addSat } from './relations';

const LIKE: Partial<Record<CareerGoal, Partial<Record<Personality, number>>>> = {
  'FA 대박': { 야심: 2, 의리: -1 }, '해외 진출': { 야심: 2, 의리: -2, 신중: -1 }, 우승: { 의리: 2, 다혈질: 1 }, '국가대표 발탁': { 성실: 1, 낙천: 1 }, 베스트9: { 성실: 1, 신중: 1 },
};
/** 지금 세울 수 있는 목표와 어울리는 정도 */
export function goalsFor(s: GameState, p: Player): [CareerGoal, number][] {
  const age = ageOf(s, p), out: [CareerGoal, number][] = [];
  if (age >= 36) out.push(['명예로운 은퇴', 6], ['우승', 2]);
  else if (p.service === 0 && p.status !== '무소속') { if (age <= 25 && p.ovr >= 56) out.push(['신인왕', 3]); out.push(['1군 정착', 3]); }
  else if (p.service <= 1) out.push(['1군 정착', 3]);
  else if (p.ovr < 65) out.push(['주전 확보', 4], ['우승', 1]);
  else {
    out.push(['우승', 2], ['개인 타이틀', p.ovr >= 72 ? 2 : 1]);
    if (p.ovr >= 69) out.push(['베스트9', 2], ['국가대표 발탁', 2]);
    if (p.faService >= 5 && !p.hadFa && age <= 34) out.push(['FA 대박', 4]);
    if (p.ovr >= 76 && age <= 31 && p.status === '프로') out.push(['해외 진출', 3]);
  }
  return out.map(([g, w]) => [g, Math.max(0.3, w + (LIKE[g]?.[p.personality] ?? 0))]);
}
export function nextGoal(s: GameState, p: Player, not?: CareerGoal): CareerGoal {
  const all = goalsFor(s, p), l = all.length > 1 ? all.filter(([g]) => g !== not) : all;
  let v = rnd(s) * l.reduce((n, x) => n + x[1], 0);
  return (l.find((x) => (v -= x[1]) <= 0) ?? l[l.length - 1])[0];
}
/** 목표를 이뤘다. 만족도와 명성이 오르고 다음 목표를 세운다 */
export function hitGoal(s: GameState, p: Player) {
  const was = p.goal;
  addNews(s, '선수', `${p.name}, 커리어 목표 "${was}" 달성`, '신뢰도와 커리어 만족도, 에이전시 명성이 올랐다.', { playerId: p.id });
  addTrust(p, 8); addSat(p, 'career', 14); addReputation(s, 1);
  if (p.status !== '은퇴') p.goal = nextGoal(s, { ...p, service: p.service + 1 }, was);
}
/** 새해: 상황이 달라져 더는 맞지 않는 목표를 바꾼다 */
export function reviewGoals(s: GameState) {
  for (const p of clients(s)) {
    if (p.status === '아마추어') continue;
    const stale = p.goal === '신인왕' ? p.service > 0 : p.goal === '해외 진출' ? p.status === '해외' || ageOf(s, p) > 33 : p.goal === 'FA 대박' ? p.goalDone || ageOf(s, p) > 36 : p.goal === '1군 정착' ? p.service > 2 : false;
    if (stale || (ageOf(s, p) >= 36 && p.goal !== '명예로운 은퇴' && p.goal !== '우승')) { p.goal = nextGoal(s, p, p.goal); p.goalDone = false; }
  }
}
