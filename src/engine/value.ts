import type { BatLine, BatRatings, PitLine, PitRatings, Player, Position, Ratings } from './types';
import { MAX_SALARY, MIN_SALARY } from './data/config';
import { RULES } from './data/teams';
import { ageOf, clamp, hash01, isPitcher, tidy } from './util';
import { era, latestLine, ops } from './stats';

const PREMIUM: Position[] = ['C', 'SS', '2B', 'CF'];
export function calcOvr(pos: Position, r: Ratings): number {
  if (pos === 'SP' || pos === 'RP') {
    const p = r as PitRatings;
    return pos === 'SP'
      ? p.velocity * 0.22 + p.control * 0.26 + p.breaking * 0.24 + p.stamina * 0.16 + p.mental * 0.12
      : p.velocity * 0.3 + p.control * 0.25 + p.breaking * 0.27 + p.stamina * 0.03 + p.mental * 0.15;
  }
  const b = r as BatRatings;
  return PREMIUM.includes(pos)
    ? b.contact * 0.27 + b.power * 0.19 + b.eye * 0.16 + b.speed * 0.11 + b.defense * 0.27
    : b.contact * 0.3 + b.power * 0.3 + b.eye * 0.2 + b.speed * 0.08 + b.defense * 0.12;
}

/** 성적을 OVR 척도로 환산. 표본이 부족하면 null */
export const perfOvr = (p: Player) => lineOvr(p, latestLine(p));
function lineOvr(p: Player, { bat, pit }: { bat?: BatLine; pit?: PitLine }): { v: number; w: number } | null {
  if (isPitcher(p)) {
    if (!pit || pit.outs < 45) return null;
    const base = p.pos === 'RP' ? 4.1 : 4.4;
    return { v: 67 + (base - clamp(era(pit), 1, 9)) * 7 + Math.min(6, pit.sv / 6), w: clamp(pit.outs / (p.pos === 'SP' ? 420 : 170), 0, 1) };
  }
  if (!bat || bat.pa < 80) return null;
  const posAdj = PREMIUM.includes(p.pos) ? 3 : 0;
  return { v: 67 + (ops(bat) - 0.75) * 85 + posAdj, w: clamp(bat.pa / 480, 0, 1) };
}

/** 시장이 평가하는 실력: 능력치 + 성적 */
export function valueOvr(p: Player): number {
  const perf = perfOvr(p);
  if (!perf) return p.ovr;
  const w = perf.w * 0.35;
  return p.ovr * (1 - w) + clamp(perf.v, p.ovr - 12, p.ovr + 12) * w;
}

/** 최근 세 시즌의 성적. 가까운 시즌과 많이 뛴 시즌을 크게 보므로 한 시즌 반짝 활약에 크게 흔들리지 않는다 */
export function recentPerf(p: Player): { v: number; w: number; share: number } | null {
  const list = [...(p.bat || p.pit || p.osBat || p.osPit ? [{ bat: p.bat ?? p.osBat, pit: p.pit ?? p.osPit }] : []), ...p.career.slice(-3).reverse().map((c) => ({ bat: c.bat ?? c.osBat, pit: c.pit ?? c.osPit }))].slice(0, 3);
  let v = 0, w = 0, share = 0;
  list.forEach((l, i) => { const r = lineOvr(p, l); if (r) { const k = [1, 0.6, 0.35][i] * r.w; v += r.v * k; w += k; share = Math.max(share, r.w); } });
  return w ? { v: v / w, w: Math.min(1, w / 1.35), share } : null;
}
/** 최근 세 시즌 성적까지 반영한 시장의 실력 평가 */
export function marketOvr(p: Player): number {
  const r = recentPerf(p);
  return r ? p.ovr * (1 - r.w * 0.35) + clamp(r.v, p.ovr - 12, p.ovr + 12) * r.w * 0.35 : p.ovr;
}

type Clock = { year: number; demand?: Record<string, number> };
export type PartKey = 'ability' | 'perf' | 'play' | 'age' | 'hurt' | 'honor' | 'fame' | 'demand' | 'fa';
export const PART_NAME: Record<PartKey, string> = { ability: '능력치', perf: '최근 3시즌 성적', play: '출전 빈도', age: '나이', hurt: '부상 이력', honor: '수상·국가대표', fame: '인지도', demand: '포지션 수요', fa: 'FA 자격' };
/** 시장이 연봉을 매길 때 곱하는 값. 모두 공개된 사실이다 */
export function marketParts(s: Clock, p: Player): Record<PartKey, number> {
  const age = ageOf(s, p), r = recentPerf(p);
  const since = (d: string) => Number(d.slice(0, 4)) >= s.year - 2;
  const awards = p.awards.filter(since), nat = awards.filter((a) => a.endsWith('국가대표')).length;
  return {
    ability: Math.exp((p.ovr - 62) * 0.118), perf: Math.exp((marketOvr(p) - p.ovr) * 0.118),
    play: p.service ? 0.95 + (r?.share ?? 0) * 0.07 : 1,
    age: age <= 31 ? 1 : clamp(1 - (age - 31) * 0.07, 0.35, 1),
    hurt: 1 - Math.min(0.15, p.injuries.filter((x) => since(x.from)).reduce((n, x) => n + x.days, 0) / 2600),
    honor: 1 + Math.min(0.09, nat * 0.015 + (awards.length - nat) * 0.02),
    fame: 0.92 + p.fame / 650, demand: s.demand?.[p.pos] ?? 1, fa: p.faMarket || faLeft(p) === 0 ? 1.02 : 1,
  };
}
/** 자유 시장(FA) 기준 연봉 */
export function marketSalary(s: Clock, p: Player): number {
  return clamp(tidy(1800 + 9000 * Object.values(marketParts(s, p)).reduce((a, b) => a * b, 1)), MIN_SALARY, MAX_SALARY);
}

/** 1군 경력에 따라 시장 연봉에서 받는 비율. 자리를 잡은 젊은 선수의 연봉이 해마다 오르게 한다 */
const SERVICE_F = [0.28, 0.4, 0.49, 0.56, 0.62, 0.68, 0.74, 0.79, 0.84];
/** 보류권을 가진 원소속구단과의 적정 연봉 */
export function targetSalary(s: Clock, p: Player): number {
  const m = marketSalary(s, p);
  if (p.hadFa) return m;
  const f = SERVICE_F[clamp(p.service, 0, 8)];
  const old = p.contract?.salary ?? MIN_SALARY;
  const v = Math.max(MIN_SALARY, m * f);
  // 부진해도 한 번에 40% 넘게 깎이지 않고, 활약해도 4배 이상 오르지 않는다
  return clamp(tidy(old * 0.25 + v * 0.75), Math.max(MIN_SALARY, tidy(old * 0.6)), Math.max(MIN_SALARY * 2, old * 4));
}

export const faNeed = (p: Player) => (p.hadFa ? RULES.faAgain : p.college ? RULES.faCollege : RULES.faHigh);
export const faLeft = (p: Player) => Math.max(0, faNeed(p) - p.faService);

/** FA 시장에서 기대되는 계약 기간 */
export function faYears(s: { year: number }, p: Player): number {
  const a = ageOf(s, p);
  return a <= 29 ? 5 : a <= 33 ? 4 : a <= 35 ? 3 : a <= 37 ? 2 : 1;
}
/** 화면에 보여 주는 시장 가치. 정기 평가를 받은 선수는 그 값을 쓴다 */
export const marketValue = (s: Clock, p: Player) => (p.status !== '은퇴' && p.status !== '아마추어' && p.mv?.length ? p.mv.at(-1)!.v : estimate(s, p));
/** 지금 기준으로 계산한 예상 FA 총액: FA 시장 연봉 × 기대 계약 기간. 잠재력은 비공개이므로 반영하지 않는다 */
export function estimate(s: Clock, p: Player): number {
  if (p.status === '은퇴') return 0;
  // 1군 수준에 못 미치는 선수는 최저 연봉만큼의 가치도 온전히 인정받지 못한다
  const merit = clamp((valueOvr(p) - 34) / 20, 0.05, 1);
  return tidy(marketSalary(s, p) * faYears(s, p) * merit);
}

/** 화면에 보여 줄 잠재력. 우리와 에이전트 계약을 맺은 동안에만 알 수 있고, 다른 선수는 null이다 */
export const potOf = (p: Player): number | null => (p.agencyId === 'me' && p.status !== '은퇴' ? Math.round(Math.max(p.pot, p.ovr)) : null);
/** 세부 능력치와 성격까지 아는 선수인지. OVR은 누구나 볼 수 있고, 잠재력(pot)은 소속 선수만 potOf로 보여 준다. */
export const known = (p: Player, year: number) => p.agencyId === 'me' || p.scout >= 40 || (p.status !== '아마추어' && p.service > 0 && year - p.birthYear >= 30);

/** 지난 1년 동안의 능력치 변화를 게임 시작 시점에 추정한다. 월별 성장 식의 평균을 거꾸로 계산하고 선수마다 편차를 준다. */
export function estimateLast(p: Player, year: number): number {
  const age = year - 1 - p.birthYear, h = 0.4 + hash01(p.id + 'last') * 1.2;
  if (age >= 32) return Math.min(95, Math.round(p.ovr + (age - 31) * 0.68 * h));
  if (age > 30) return p.ovr;
  const f = clamp(0.35 * p.dev, 0, 0.45);
  return Math.max(20, p.ovr - clamp(Math.round(clamp(((p.pot - p.ovr) * f) / (1 - f), 0, 9) * h), 1, 5));
}

/** 이 선수를 맡으려면 필요한 에이전시 명성 수준 */
export const agencyDemand = (p: Player) => clamp((p.status === '아마추어' && !p.draft ? Math.max(0, p.ovr - 38) * 1.4 : p.fame) * 0.62 + Math.max(0, p.ovr - 48) * 0.95, 0, 92);

export const ratingKeys = (p: { pos: string }) =>
  (isPitcher(p)
    ? [['velocity', '구위'], ['control', '제구'], ['breaking', '변화구'], ['stamina', '체력'], ['mental', '정신력']]
    : [['contact', '컨택'], ['power', '파워'], ['eye', '선구안'], ['speed', '주력'], ['defense', '수비']]) as [string, string][];
