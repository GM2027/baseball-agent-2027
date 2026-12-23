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
/** 화면에 보여 주는 시장 가치: FA 시장 연봉 × 기대 계약 기간. 잠재력은 비공개이므로 반영하지 않는다 */
export function marketValue(s: { year: number }, p: Player): number {
  if (p.status === '은퇴') return 0;
  // 1군 수준에 못 미치는 선수는 최저 연봉만큼의 가치도 온전히 인정받지 못한다
  const merit = clamp((valueOvr(p) - 34) / 20, 0.05, 1);
  return tidy(marketSalary(s, p) * faYears(s, p) * merit);
}

/** 세부 능력치와 성격까지 아는 선수인지. OVR은 누구나 볼 수 있고, 잠재력(pot)은 어디에도 보이지 않는다. */
export const known = (p: Player, year: number) => p.agencyId === 'me' || p.scout >= 40 || (p.status !== '아마추어' && p.service > 0 && year - p.birthYear >= 30);

/** 지난 1년 동안의 능력치 변화를 게임 시작 시점에 추정한다. 월별 성장 식의 평균을 거꾸로 계산하고 선수마다 편차를 준다. */
export function estimateLast(p: Player, year: number): number {
  const age = year - 1 - p.birthYear, h = 0.4 + hash01(p.id + 'last') * 1.2;
  if (age >= 32) return Math.min(95, Math.round(p.ovr + (age - 31) * 0.68 * h));
  if (age > 30) return p.ovr;
  const f = clamp(0.35 * p.dev, 0, 0.45);
  return Math.max(20, Math.round(p.ovr - clamp(((p.pot - p.ovr) * f) / (1 - f), 0, 9) * h));
}

/** 이 선수를 맡으려면 필요한 에이전시 명성 수준 */
export const agencyDemand = (p: Player) => clamp((p.status === '아마추어' && !p.draft ? Math.max(0, p.ovr - 38) * 1.4 : p.fame) * 0.62 + Math.max(0, p.ovr - 48) * 0.95, 0, 92);

export const ratingKeys = (p: { pos: string }) =>
  (isPitcher(p)
    ? [['velocity', '구위'], ['control', '제구'], ['breaking', '변화구'], ['stamina', '체력'], ['mental', '정신력']]
    : [['contact', '컨택'], ['power', '파워'], ['eye', '선구안'], ['speed', '주력'], ['defense', '수비']]) as [string, string][];
