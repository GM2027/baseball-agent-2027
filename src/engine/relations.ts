/** 소속 선수의 관계 수치(신뢰도, 계약 만족도, 구단 만족도)와 구단과 우리 회사의 관계. 모두 실제 계약, 출장, 성적에서 계산한다. */
import type { GameState, Personality, Player, Relation } from './types';
import { leagueOf } from './data/overseas';
import { addTrust, ageOf, clamp, clients, isPitcher } from './util';
import { liftOf, leagueSalary, marketSalary, targetSalary } from './value';
import { markNeeds, monthlyNeeds } from './needs';
import { isRookie, monthlyWoe } from './restless';
import { addClubRel, clubRel, monthlyDesk } from './desk';

export const TRUST_LEVELS: [number, string][] = [[80, '강한 신뢰'], [60, '신뢰'], [40, '보통'], [20, '불만'], [0, '계약 해지 위기']];
export const trustLevel = (v: number) => TRUST_LEVELS.find(([min]) => v >= min)![1];
export const moodLevel = (v: number) => (v >= 75 ? '매우 만족' : v >= 58 ? '만족' : v >= 42 ? '보통' : v >= 25 ? '불만' : '큰 불만');

const r1 = (v: number) => Math.round(clamp(v, 0, 100) * 10) / 10;
export const relOf = (p: Player): Relation => p.rel ?? { deal: 50, club: 50, asked: {} };
export { addClubRel, clubRel };
export function addDealSat(p: Player, v: number) { if (p.rel) p.rel.deal = r1(p.rel.deal + v); }
export function addClubSat(p: Player, v: number) { if (p.rel) p.rel.club = r1(p.rel.club + v); }
export function addSat(p: Player, k: 'play' | 'career', v: number) { if (p.rel) p.rel[k] = r1((p.rel[k] ?? 50) + v); }

const DEAL: Record<Personality, number> = { 야심: -4, 다혈질: -3, 신중: 0, 성실: 2, 의리: 3, 낙천: 4 };
const CLUB: Record<Personality, number> = { 야심: -4, 다혈질: -5, 신중: 0, 성실: 3, 의리: 6, 낙천: 4 };
export const games = (s: GameState, id: string | null) => { const t = id ? s.teams[id] : undefined; return t ? t.w + t.l + t.t : 0; };

/** 주전이 맡는 몫을 1로 본 올해 1군 출장 비중 */
export function playShare(s: GameState, p: Player): number {
  const g = games(s, p.teamId);
  if (g < 12) return 0;
  return isPitcher(p) ? (p.pit?.outs ?? 0) / (g * (p.pos === 'SP' ? 3.3 : 1.15)) : (p.bat?.pa ?? 0) / (g * 4.1);
}
/** 지금 계약의 종류와 리그에 맞는 연봉. 만족도와 연봉 불만 요청이 같은 기준을 쓴다 */
export function fairSalary(s: GameState, p: Player): number {
  // 시장 규모가 커지기 전에 맺은 계약은 그때 시세로 견준다. 그러지 않으면 모든 선수가 하루아침에 불만을 품는다
  const c = p.contract!, L = leagueOf(c.teamId), old = !!s.wage && s.wage !== 'new' && !!c.signedOn && c.signedOn < s.wage;
  return L ? leagueSalary(s, p, L) * (old ? 0.5 : 1) : (c.type === 'FA' || (c.type === '다년' && p.hadFa) ? marketSalary(s, p) * 0.9 : targetSalary(s, p)) / (old ? liftOf(s, p) : 1);
}
/** 계약금을 나눠 더한 한 해 연봉 */
export const yearPay = (p: Player) => p.contract!.salary + p.contract!.bonus / Math.max(1, p.contract!.endYear - p.contract!.startYear + 1);
/** 지금 계약에 어울리는 만족도 */
export function dealAim(s: GameState, p: Player): number {
  const c = p.contract;
  let v = 52 + DEAL[p.personality];
  if (p.status === '아마추어') v += 4;
  else if (!c || c.endYear < s.year) v -= 14;
  else {
    const fair = fairSalary(s, p);
    v += clamp((yearPay(p) / fair - 1) * 70, -32, 30);
  }
  return r1(v + clamp((5.5 - (p.agent?.fee ?? 5.5)) * 2.5, -8, 6));
}
/** 출장, 팀 성적, 희망 구단으로 본 구단 만족도 */
export function clubAim(s: GameState, p: Player): number {
  if (p.status !== '프로') return 50;
  const g = games(s, p.teamId), t = s.teams[p.teamId ?? ''];
  let v = 55 + CLUB[p.personality] + (p.favTeams.includes(p.teamId!) ? 7 : 0) + (clubRel(s, p.teamId) - 50) * 0.15 + (p.favorUntil && p.favorUntil >= s.date ? 6 : 0);
  if (g >= 12 && !p.injury) v += p.squad === '2군' ? (p.ovr >= 56 ? -26 : ageOf(s, p) <= 22 ? -3 : -10) : clamp((playShare(s, p) - 0.45) * 40, -16, 14);
  if (g >= 30) v += clamp((t.w / Math.max(1, t.w + t.l) - 0.5) * 70, -10, 12);
  return r1(v);
}
/** 출장과 역할로 본 출전 기회 만족도. 다친 동안과 시즌 밖에는 움직이지 않는다 */
export function playAim(s: GameState, p: Player): number | null {
  if (p.status !== '프로') return 50;
  if (p.injury || games(s, p.teamId) < 12) return null;
  const v = p.squad === '2군' ? (p.ovr >= 56 ? -26 : ageOf(s, p) <= 22 || p.contract?.trainee ? 2 : -12) : clamp((playShare(s, p) - 0.42) * 60, -22, 28);
  return r1(50 + v + CLUB[p.personality] * 0.5 + (p.favorUntil && p.favorUntil >= s.date ? 6 : 0));
}
/** 나이에 맞는 자리에 와 있는지, 최근에 이룬 일이 있는지로 본 커리어 만족도 */
export function careerAim(s: GameState, p: Player): number {
  const age = ageOf(s, p), won = p.awards.filter((a) => Number(a.slice(0, 4)) >= s.year - 1).length;
  const v = p.status === '아마추어' ? 4 : p.status === '무소속' ? -16 : p.status === '해외' ? (p.minor?.at ? 2 : 14) : p.squad === '2군' ? (age >= 26 ? -12 : 0) : clamp((p.ovr - 62) * 0.9, -6, 16);
  return r1(52 + v + Math.min(15, won * 6) + CLUB[p.personality] * 0.5);
}
export function startRelation(s: GameState, p: Player) { p.rel = { deal: dealAim(s, p), club: clubAim(s, p), asked: {} }; markNeeds(s, p); }
/** 이 시스템 이전의 저장: 지금 상황에서 계산한 값으로 시작한다 */
export function ensureRelations(s: GameState) { for (const p of clients(s)) if (!p.rel) startRelation(s, p); }

/** 매월 1일: 만족도는 현재 상황에 맞는 값으로 조금씩 움직인다 */
export function monthlyRelations(s: GameState) {
  const m = Number(s.date.slice(5, 7));
  for (const p of clients(s)) {
    if (!p.rel) startRelation(s, p);
    // 복무하는 동안에는 구단에 대한 마음이 달라지지 않는다
    if (p.duty?.until) continue;
    const r = p.rel!;
    r.deal = r1(r.deal + (dealAim(s, p) - r.deal) * 0.2);
    if (m >= 5 && m <= 10 && p.status === '프로') r.club = r1(r.club + (clubAim(s, p) - r.club) * 0.22);
    else if (p.status !== '프로') r.club = r1(r.club + (50 - r.club) * 0.2);
    const pa = playAim(s, p), old = r.play ?? 50, was = r.career ?? 50;
    // 신인은 출전이 적어도 불만이 절반 속도로 쌓인다
    if (pa !== null) r.play = r1(old + (pa - old) * (pa < old && isRookie(s, p) ? 0.1 : 0.2));
    r.career = r1(was + (careerAim(s, p) - was) * 0.15);
    monthlyWoe(s, p);
    addTrust(p, (r.deal >= 72 ? 0.4 : r.deal < 30 ? -1 : 0) + (r.career >= 72 ? 0.2 : r.career < 25 ? -0.3 : 0));
  }
  monthlyNeeds(s);
  monthlyDesk(s);
}
