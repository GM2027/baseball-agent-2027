import type { BatRatings, PitRatings, Player, Position, Ratings } from './types';
import { MAX_SALARY, MIN_SALARY } from './data/config';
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
export function perfOvr(p: Player): { v: number; w: number } | null {
  const { bat, pit } = latestLine(p);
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

/** 자유 시장(FA) 기준 연봉 */
export function marketSalary(s: { year: number }, p: Player): number {
  const v = valueOvr(p);
  const age = ageOf(s, p);
  const ageF = age <= 31 ? 1 : clamp(1 - (age - 31) * 0.07, 0.35, 1);
  const raw = 1800 + 9000 * Math.exp((v - 62) * 0.118) * ageF * (0.92 + p.fame / 650);
  return clamp(tidy(raw), MIN_SALARY, MAX_SALARY);
}

const SERVICE_F = [0.14, 0.2, 0.28, 0.36, 0.45, 0.55, 0.65, 0.74, 0.82];
/** 보류권을 가진 원소속구단과의 적정 연봉 */
export function targetSalary(s: { year: number }, p: Player): number {
  const m = marketSalary(s, p);
  if (p.hadFa) return m;
  const f = SERVICE_F[clamp(p.service, 0, 8)];
  const old = p.contract?.salary ?? MIN_SALARY;
  const v = Math.max(MIN_SALARY, m * f);
  // 부진해도 한 번에 40% 넘게 깎이지 않고, 활약해도 4배 이상 오르지 않는다
  return clamp(tidy(old * 0.25 + v * 0.75), Math.max(MIN_SALARY, tidy(old * 0.6)), Math.max(MIN_SALARY * 2, old * 4));
}

export const faNeed = (p: Player) => (p.hadFa ? 4 : p.college ? 7 : 8);
export const faLeft = (p: Player) => Math.max(0, faNeed(p) - p.faService);

/** FA 시장에서 기대되는 계약 기간 */
export function faYears(s: { year: number }, p: Player): number {
  const a = ageOf(s, p);
  return a <= 29 ? 5 : a <= 33 ? 4 : a <= 35 ? 3 : a <= 37 ? 2 : 1;
}
/** 시장 가치: FA 시장 연봉 × 기대 계약 기간, 유망주는 잠재력 반영 */
export function marketValue(s: { year: number }, p: Player): number {
  if (p.status === '은퇴') return 0;
  const upside = Math.max(0, p.pot - p.ovr) * (ageOf(s, p) <= 25 ? 900 : 150);
  // 1군 수준에 못 미치는 선수는 최저 연봉만큼의 가치도 온전히 인정받지 못한다
  const merit = clamp((valueOvr(p) - 34) / 20, 0.05, 1);
  return tidy(marketSalary(s, p) * faYears(s, p) * merit + (p.pot >= 65 ? upside : upside * 0.3));
}

/** 플레이어가 볼 수 있는 능력치. 스카우팅 정확도가 낮으면 범위로 보인다. */
export function visible(p: Player, year: number): { ovr: string; pot: string; ovrLo: number; potLo: number; potHi: number; exact: boolean } {
  const acc = p.agencyId === 'me' ? 100 : p.scout;
  const os = (p.status === '프로' || p.status === '해외') && p.service > 0 ? 0 : Math.round((100 - acc) / 14);
  // 30세가 넘으면 더 성장할 여지가 없다는 것은 누구나 안다
  const ps = Math.round(((100 - acc) / 9) * clamp((30 - (year - p.birthYear)) / 7, 0, 1));
  // 범위의 중심을 고정 편차로 밀어 정답이 항상 가운데에 오지 않게 한다
  const oc = Math.round((hash01(p.id + 'o') - 0.5) * os);
  const pc = Math.round((hash01(p.id + 'p') - 0.5) * ps);
  const oLo = clamp(p.ovr + oc - os, 20, 99), oHi = clamp(p.ovr + oc + os, 20, 99);
  const pLo = clamp(Math.max(p.pot + pc - ps, oLo), 20, 99), pHi = clamp(p.pot + pc + ps, pLo, 99);
  return {
    ovr: os ? `${oLo}~${oHi}` : `${p.ovr}`,
    pot: ps ? `${pLo}~${pHi}` : `${p.pot}`,
    ovrLo: oLo, potLo: pLo, potHi: pHi, exact: !os && !ps,
  };
}

/** 이 선수를 맡으려면 필요한 에이전시 명성 수준 */
export const agencyDemand = (p: Player) => clamp(p.fame * 0.62 + Math.max(0, p.ovr - 48) * 0.95 + Math.max(0, p.pot - 72) * 0.5, 0, 92);

export const ratingKeys = (p: { pos: string }) =>
  (isPitcher(p)
    ? [['velocity', '구위'], ['control', '제구'], ['breaking', '변화구'], ['stamina', '체력'], ['mental', '정신력']]
    : [['contact', '컨택'], ['power', '파워'], ['eye', '선구안'], ['speed', '주력'], ['defense', '수비']]) as [string, string][];
