import { heatPay } from './heat';
import type { BatLine, BatRatings, LgAvg, PayBook, WorldRank, PitLine, PitRatings, Player, Position, Ratings } from './types';
import { MAX_SALARY, MIN_SALARY } from './data/config';
import { RULES } from './data/teams';
import { ageOf, clamp, hash01, isPitcher, tidy } from './util';
import { era, latestLine, ops, whip } from './stats';
import { leagueOf } from './data/overseas';
import { ENV, envAvg } from './data/env';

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
/** 해외 리그의 성적은 그 리그의 평균과 견준다 */
const AVGS = new Map(Object.entries(ENV).map(([k, x]) => [k, envAvg(x)]));
const avgAt = (at?: string): LgAvg => AVGS.get((at && leagueOf(at)?.id) || 'KBO')!;
export function lineOvr(p: Player, { bat, pit, at }: { bat?: BatLine; pit?: PitLine; at?: string }): { v: number; w: number } | null {
  if (isPitcher(p)) {
    if (!pit || pit.outs < 45) return null;
    const base = avgAt(at).era - (p.pos === 'RP' ? 0.5 : 0.2);
    return { v: 72 + (base - clamp(era(pit), 1, 9)) * 8 + Math.min(6, pit.sv / 6), w: clamp(pit.outs / (p.pos === 'SP' ? 420 : 170), 0, 1) };
  }
  if (!bat || bat.pa < 80) return null;
  const posAdj = PREMIUM.includes(p.pos) ? 3 : 0;
  return { v: 67 + (ops(bat) - avgAt(at).ops) * 85 + posAdj, w: clamp(bat.pa / 480, 0, 1) };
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
  const list = [...(p.bat || p.pit || p.osBat || p.osPit ? [{ bat: p.bat ?? p.osBat, pit: p.pit ?? p.osPit, ...(p.bat || p.pit ? {} : { at: p.overseas }) }] : []), ...p.career.slice(-3).reverse().map((c) => ({ bat: c.bat ?? c.osBat, pit: c.pit ?? c.osPit, ...(c.bat || c.pit ? {} : { at: c.overseas }) }))].slice(0, 3);
  let v = 0, w = 0, share = 0;
  list.forEach((l, i) => { const r = lineOvr(p, l); if (r) { const k = [1, 0.6, 0.35][i] * r.w; v += r.v * k; w += k; share = Math.max(share, r.w); } });
  return w ? { v: v / w, w: Math.min(1, w / 1.35), share } : null;
}
/** 최근 세 시즌 성적까지 반영한 시장의 실력 평가 */
export function marketOvr(p: Player): number {
  const r = recentPerf(p);
  return r ? p.ovr * (1 - r.w * 0.35) + clamp(r.v, p.ovr - 12, p.ovr + 12) * r.w * 0.35 : p.ovr;
}

type Clock = { year: number; demand?: Record<string, number>; pay?: PayBook; rank?: WorldRank };

/* ---------- 시장이 보는 성적: 리그 평균과 견주고 포지션마다 다른 항목을 본다 ---------- */
/** 게임을 시작할 때의 리그 평균 */
export const LG0: LgAvg = { ops: 0.75, era: 4.66, whip: 1.46, k9: 7.8 };
export const lgOf = (s: Clock, y: number): LgAvg => s.pay?.lg[y] ?? LG0;
export interface Line { y: number; bat?: BatLine; pit?: PitLine; /** 해외 1군 기록이면 그 구단 */ at?: string }
/** 최근 세 시즌의 1군 기록. 오래된 시즌은 보지 않는다 */
export function lines(s: { year: number }, p: Player): Line[] {
  const now: Line[] = p.bat || p.pit ? [{ y: s.year, bat: p.bat, pit: p.pit }] : p.osBat || p.osPit ? [{ y: s.year, bat: p.osBat, pit: p.osPit, at: p.overseas }] : [];
  return [...now, ...p.career.slice(-3).reverse().filter((c) => c.year >= s.year - 3).map((c) => ({ y: c.year, bat: c.bat ?? c.osBat, pit: c.pit ?? c.osPit, ...(c.osBat || c.osPit ? { at: c.overseas } : {}) }))].slice(0, 3);
}
const HOME_LEVEL = 63;
/** 해외 상위 리그의 성적은 국내에서 같은 성적을 낸 것보다 높게 친다 */
const abroadLift = (l: Line) => { const L = leagueOf(l.at); return L ? clamp((L.level - HOME_LEVEL) * 0.55, -6, 6) : 0; };
/** 수비가 몸값에 주는 무게 */
const GLOVE: Partial<Record<Position, number>> = { C: 0.16, SS: 0.13, CF: 0.12, '2B': 0.08, '3B': 0.06, RF: 0.04, LF: 0.03, '1B': 0.02 };
export const isCloser = (l?: PitLine) => !!l && l.sv >= 10;
/** 한 시즌을 OVR 척도로 환산한다. 표본이 부족하면 null, w는 출전 비중 */
export function gradeLine(p: Player, l: Line, home: LgAvg): { v: number; w: number } | null {
  const g = l.at ? avgAt(l.at) : home;
  const lift = abroadLift(l);
  if (isPitcher(p)) {
    const x = l.pit; if (!x || x.outs < 45) return null;
    const rp = p.pos === 'RP', games = x.g || 1, k9 = (x.so * 27) / x.outs;
    // 선발은 이닝, 불펜은 출장과 홀드, 마무리는 세이브를 더 본다
    const role = rp ? (isCloser(x) ? Math.min(7, x.sv / 5) : Math.min(3.5, x.hld / 7)) + clamp((games - 40) / 25, -0.8, 0.8) : clamp((x.outs / Math.max(1, x.gs || games) - 15.5) * 0.45, -1.5, 1.5);
    return { v: 67 + ((rp ? g.era - 0.4 : g.era - 0.1) - clamp(era(x), 1, 9)) * 5.6 + clamp((g.whip - whip(x)) * 7, -4, 4) + clamp((k9 - g.k9) * 0.4, -1.6, 1.6) + role + lift, w: clamp(x.outs / (rp ? 170 : 420), 0, 1) };
  }
  const x = l.bat; if (!x || x.pa < 80) return null;
  const glove = ((p.ratings as BatRatings).defense - 60) * (GLOVE[p.pos] ?? 0);
  return { v: 67 + (ops(x) - g.ops - 0.03) * 82 + (PREMIUM.includes(p.pos) ? 3 : 0) + clamp((x.hr / x.pa - 0.024) * 70, -1, 2.2) + clamp(glove, -2.5, 4) + lift, w: clamp(x.pa / 480, 0, 1) };
}
/** 최근 세 시즌 종합. trend는 직전 시즌이 그 앞보다 얼마나 좋았는지, share는 가장 많이 뛴 시즌의 비중 */
export function form3(s: Clock, p: Player): { v: number; w: number; share: number; trend: number; best: boolean; drop: boolean } | null {
  const list = lines(s, p).map((l) => gradeLine(p, l, lgOf(s, l.y)));
  let v = 0, w = 0, share = 0;
  list.forEach((r, i) => { if (r) { const k = [1, 0.6, 0.35][i] * r.w; v += r.v * k; w += k; share = Math.max(share, r.w); } });
  if (!w) return null;
  const now = list[0], old = list.slice(1).filter((r) => r && r.w >= 0.25) as { v: number; w: number }[], ow = old.reduce((n, r) => n + r.w, 0);
  const d = now && now.w >= 0.4 && ow ? now.v - old.reduce((n, r) => n + r.v * r.w, 0) / ow : 0;
  return { v: v / w, w: Math.min(1, w / 1.35), share, trend: d, best: !!now && now.w >= 0.6 && old.length >= 2 && old.every((r) => now.v > r.v + 2), drop: !!now && d <= -7 };
}
const RUN: Partial<Record<Position, number>> = { C: 10, SS: 7.5, CF: 3, '2B': 3, '3B': 2, RF: -6, LF: -7, '1B': -11 };
/** 시즌 기록으로 추정한 대체 선수 대비 승리 기여 */
export function warOf(p: Player, l: Line, g: LgAvg): number | null {
  if (isPitcher(p)) { const x = l.pit; if (!x || !x.outs) return null; const rp = p.pos === 'RP'; return ((g.era * (rp ? 1.1 : 1.24) - era(x)) * x.outs) / 27 / 9.5 * (isCloser(x) ? 1.5 : rp ? 1.2 : 1); }
  const x = l.bat; if (!x || !x.pa) return null;
  const glove = ((p.ratings as BatRatings).defense - 60) * (GLOVE[p.pos] ?? 0) * 3;
  return ((ops(x) - g.ops) * x.pa * 0.33 + ((20 + (RUN[p.pos] ?? 0) + glove) * x.pa) / 600 + x.sb * 0.2 - x.cs * 0.42) / 10;
}
/** 주 포지션 말고 맡을 수 있는 자리. 수비 능력치와 주력으로 정한다 */
export function flexOf(p: Player): Position[] {
  if (isPitcher(p)) return p.pos === 'SP' ? ['RP'] : (p.ratings as PitRatings).stamina >= 58 ? ['SP'] : [];
  const r = p.ratings as BatRatings, ok = (d: number, v = 0) => r.defense >= d && r.speed >= v;
  const by: Partial<Record<Position, [Position, boolean][]>> = {
    SS: [['2B', ok(60)], ['3B', ok(62)]], '2B': [['3B', ok(66)], ['SS', ok(74)]], '3B': [['1B', ok(55)], ['2B', ok(72)]], '1B': [['LF', ok(66, 55)]],
    CF: [['LF', ok(56)], ['RF', ok(62)]], RF: [['LF', ok(55)], ['CF', ok(72, 68)]], LF: [['RF', ok(66)], ['1B', ok(60)]], C: [['1B', ok(70)]],
  };
  return (by[p.pos] ?? []).filter((x) => x[1]).map((x) => x[0]);
}
const recent = (s: Clock, d: string) => Number(d.slice(0, 4)) >= s.year - 2;
/** 최근 세 해의 결장일. 가까운 해일수록 크게 본다 */
export const hurtDays = (s: Clock, p: Player) => p.injuries.filter((x) => recent(s, x.from)).reduce((n, x) => n + x.days * [1, 0.7, 0.4][clamp(s.year - Number(x.from.slice(0, 4)), 0, 2)], 0);
/** 상 하나가 몸값에 얹는 비율(밸런스 설정값). 이듬해에는 70%, 그다음 해에는 40%만 남는다 */
export const PRIZE = { mvp: 0.14, rookie: 0.1, best: 0.05, title: 0.05, farm: 0.02, nation: 0.015, max: 0.28 } as const;
const HONOR = (a: string) => (a.endsWith('MVP') ? PRIZE.mvp : a.endsWith('신인왕') ? PRIZE.rookie : a.endsWith('국가대표') ? PRIZE.nation : /영구결번|명예의 전당/.test(a) ? 0 : a.includes('베스트9') ? PRIZE.best : a.endsWith('우수선수') ? PRIZE.farm : PRIZE.title);
/** 이 해에 받은 상(국가대표 제외)이 몸값에 얹는 비율 */
export const prizeOf = (p: Player, year: number) => Math.min(PRIZE.max, p.awards.filter((a) => a.startsWith(`${year} `) && !a.endsWith('국가대표')).reduce((n, a) => n + HONOR(a), 0));

export type PartKey = 'ability' | 'perf' | 'trend' | 'play' | 'age' | 'hurt' | 'pos' | 'flex' | 'honor' | 'fame' | 'demand' | 'fa';
export const PART_NAME: Record<PartKey, string> = { ability: '능력치', perf: '최근 3시즌 성적', trend: '성적 변화 추세', play: '1군 출전 비율', age: '나이', hurt: '부상과 내구성', pos: '포지션 희소성', flex: '멀티 포지션', honor: '수상·국가대표', fame: '인지도', demand: '구단 수요', fa: 'FA 자격·남은 계약' };
const SCARCE: Partial<Record<Position, number>> = { C: 1.05, SS: 1.05, CF: 1.03, SP: 1.03, '2B': 1.01, RP: 0.93, '1B': 0.97, LF: 0.97 };
/** 능력치에 따른 금액 곡선. 정상급으로 갈수록 가파르다 */
const curve = (d: number) => Math.exp(d * 0.118 + Math.max(0, d - 8) ** 2 * 0.0045);
/** 시장이 연봉을 매길 때 곱하는 값. 모두 공개된 사실이다 */
export function marketParts(s: Clock, p: Player): Record<PartKey, number> {
  const age = ageOf(s, p), r = form3(s, p), hurt = hurtDays(s, p), closer = p.pos === 'RP' && isCloser(lines(s, p)[0]?.pit);
  // 성적과 건강을 지키는 노장은 나이 때문에 깎이는 폭이 절반이다
  const old = Math.max(0, age - 31) * 0.06 * (r && r.share >= 0.7 && r.v >= p.ovr - 1 && hurt < 60 ? 0.5 : 1);
  const left = p.status === '프로' && p.contract ? p.contract.endYear - s.year : 0;
  // 국제대회 활약은 1년 동안만 본다
  const cup = Math.max(0, ...(p.intl ?? []).filter((c) => c.y >= s.year - 1).map((c) => (c.mvp ? 0.05 : c.top ? 0.025 : /^(우승|금메달)$/.test(c.r) ? 0.01 : 0)));
  return {
    ability: curve(p.ovr - 62 - (s.pay?.shift ?? 0)), perf: r ? Math.exp((clamp(r.v, p.ovr - 12, p.ovr + 12) - p.ovr) * r.w * 0.36 * 0.118) : 1,
    trend: r ? Math.exp(clamp(r.trend, -9, 9) * 0.007) : 1, play: p.service ? 0.94 + (r?.share ?? 0) * 0.08 : 1,
    age: clamp(1 - old, 0.35, 1), hurt: 1 - Math.min(0.18, hurt / 2200), pos: closer ? 1.02 : SCARCE[p.pos] ?? 1, flex: 1 + (isPitcher(p) ? 0 : Math.min(2, flexOf(p).length) * 0.012),
    honor: 1 + Math.min(PRIZE.max, cup + p.awards.filter((a) => recent(s, a)).reduce((n, a) => n + HONOR(a) * [1, 0.7, 0.4][clamp(s.year - Number(a.slice(0, 4)), 0, 2)], 0)),
    fame: 0.92 + p.fame / 650, demand: (s.demand?.[p.pos] ?? 1) * (s.pay?.money ?? 1) * heatPay(s, 'KPB'), fa: p.faMarket || (faLeft(p) === 0 && left <= 1) ? 1.02 : left >= 3 ? 0.98 : 1,
  };
}
const priced = (s: Clock, p: Player) => 1800 + 9000 * Object.values(marketParts(s, p)).reduce((a, b) => a * b, 1);
/** 국내 FA 시장의 웃돈. 실제 계약(주전급 4년 44억~80억, 정상급 110억 이상)에 맞춘 값으로, 후보 선수는 그대로이고 확실한 주전부터 다 붙는다 */
export const LIFT = { from: -8, to: 8, top: 1.75 } as const;
export const liftOf = (s: Clock, p: Player) => 1 + LIFT.top * clamp((p.ovr - 62 - (s.pay?.shift ?? 0) - LIFT.from) / (LIFT.to - LIFT.from), 0, 1);
/** 자유 시장(FA) 기준 연봉 */
export const marketSalary = (s: Clock, p: Player): number => clamp(tidy(priced(s, p) * liftOf(s, p)), MIN_SALARY, MAX_SALARY);
/** 해외 리그의 시세(만원). 국내 선수층이 달라져도 현지 시세는 그대로다 */
export const leagueSalary = (s: Clock, p: Player, L: { id?: string; mult: number }): number => (L.id ? heatPay(s, L.id) : 1) * clamp(priced({ ...s, rank: undefined, demand: undefined, pay: s.pay && { ...s.pay, shift: 0, money: 1 } }, p), MIN_SALARY, 300000) * L.mult;

/** 1군 경력에 따라 시장 연봉에서 받는 비율. 자리를 잡은 젊은 선수의 연봉이 해마다 오르게 한다 */
const SERVICE_F = [0.2, 0.28, 0.35, 0.41, 0.47, 0.53, 0.59, 0.65, 0.7];
/** 한 해에 깎을 수 있는 폭(만원 기준): 3억 이상 40%, 1억 이상 30%, 그 아래 25% */
export const cutLimit = (salary: number) => (salary >= 30000 ? 0.4 : salary >= 10000 ? 0.3 : 0.25);
export const cutFloor = (salary: number) => Math.max(MIN_SALARY, tidy(salary * (1 - cutLimit(salary))));
/** 보류권을 가진 원소속구단과의 적정 연봉 */
export function targetSalary(s: Clock, p: Player): number {
  const m = marketSalary(s, p);
  if (p.hadFa) return m;
  const f = SERVICE_F[clamp(p.service, 0, 8)];
  const old = p.contract?.salary ?? MIN_SALARY;
  const v = Math.max(MIN_SALARY, m * f);
  // 부진해도 감액 제한보다 더 깎이지 않고, 활약해도 4배 이상 오르지 않는다
  return clamp(tidy(old * 0.25 + v * 0.75), cutFloor(old), Math.max(MIN_SALARY * 2, old * 4));
}

export const faNeed = (p: Player) => (p.hadFa ? RULES.faAgain : p.college ? RULES.faCollege : RULES.faHigh);
export const faLeft = (p: Player) => Math.max(0, faNeed(p) - p.faService);

/**
 * 계약 기간 동안의 전망이 총액에 주는 영향. 젊은 선수는 성장을, 서른한 살이 넘은 선수는 노쇠와 부상 위험을 미리 셈한다.
 * 숨은 성장 값은 스물여섯 살까지의 프로선수에게만 다른 요소와 섞어 쓰고, 화면에는 이 값을 따로 보여 주지 않는다. 학생과 프로 경험이 없는 선수의 금액에는 쓰지 않는다.
 */
export function outlookOf(s: Clock, p: Player, years: number): number {
  const age = ageOf(s, p), r = form3(s, p), hurt = hurtDays(s, p), fit = r && r.share >= 0.7 && r.v >= p.ovr - 1 && hurt < 60 ? 0.6 : 1;
  const seen = clamp(p.ovr - (p.lastOvr ?? p.ovr), 0, 5), up = age > 26 ? 0 : ((age <= 22 ? 2.4 : 1.4) * 0.45 + seen * 0.25 + (p.service || p.status === '프로' || p.status === '해외' ? clamp((p.pot - p.ovr) * 0.25, 0, 4) * 0.3 : 0.6)) * (0.9 + hash01(p.id + 'eye') * 0.2);
  let d = 0, sum = 0;
  for (let y = 0; y < years; y++) {
    const a = age + y;
    if (y) d += a <= 27 ? up * 0.8 ** y : a <= 30 ? 0 : -(a <= 33 ? 0.7 : a <= 36 ? 1.5 : 2.4) * fit * (1 + Math.min(1, hurt / 220));
    sum += Math.exp(d * 0.1);
  }
  return clamp(sum / years, 0.62, 1.28);
}
/** FA 시장에서 기대되는 계약 기간 */
export function faYears(s: { year: number }, p: Player): number {
  const a = ageOf(s, p);
  return a <= 29 ? 5 : a <= 33 ? 4 : a <= 35 ? 3 : a <= 37 ? 2 : 1;
}
/** 화면에 보여 주는 시장 가치. 정기 평가를 받은 선수는 그 값을 쓴다 */
export const marketValue = (s: Clock, p: Player) => (p.status !== '은퇴' && p.status !== '아마추어' && p.mv?.length ? p.mv.at(-1)!.v : estimate(s, p));
/** 지금 기준으로 계산한 예상 FA 총액: FA 시장 연봉 × 기대 계약 기간 × 기간 동안의 전망 */
export function estimate(s: Clock & { date?: string }, p: Player): number {
  if (p.status === '은퇴') return 0;
  // 1군 수준에 못 미치는 선수는 최저 연봉만큼의 가치도 온전히 인정받지 못한다
  const merit = clamp((valueOvr(p) - 34) / 20, 0.05, 1);
  // 방출된 선수와 봄까지 팀을 못 찾은 선수는 시장이 낮춰 본다
  const n = faYears(s, p), free = p.status === '무소속' ? (p.faMarket ? (s.date && s.date.slice(5) >= '02-01' && s.date.slice(5) < '11-01' ? 0.86 : 1) : 0.72) : 1;
  // 대만에서 뛰는 대만 선수는 국내 FA 시장이 아니라 현지 시세로 본다
  const L = p.status === '해외' && p.nationality === '대만' ? leagueOf(p.overseas) : undefined, year = L?.id === 'TWL' ? Math.max(L.min, leagueSalary(s, p, L)) : marketSalary(s, p);
  return tidy(year * n * outlookOf(s, p, n) * merit * free);
}

/** 화면에 보여 줄 잠재력. 우리와 에이전트 계약을 맺은 동안에만 알 수 있고, 다른 선수는 null이다. 계약 전의 선수는 POT 조사(probe.ts의 lookOf)로 알아낸다 */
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
