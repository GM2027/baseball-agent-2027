/**
 * 구단과의 계약 협상. 세 단계로 끝난다: 조건 확인 → 협상 한 번(선택) → 최종 승인(signDeal).
 * 최종 승인은 사용자의 클릭으로만 호출된다. NPC 선수도 같은 구단 평가식을 사용한다. */
import { keepTeam } from './clubs';
import { negoName } from './dealName';
import type { ClubOffer, Contract, GameState, InboxItem, Negotiation, NegotiationKind, Player } from './types';
import { file } from './mail';
import { DIFF, MIN_SALARY } from './data/config';
import { TEAMS, teamName } from './data/teams';
import {
  addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, clients, fmtShort, josa, nextId, range, rnd, teamSkill, tidy, won, dealTotal, incOf, rookieFade } from './util';
import { cutFloor, faLeft, faYears, leagueSalary, marketOvr, marketSalary, outlookOf, targetSalary, valueOvr } from './value';
import { dealNudge } from './market';
import { closeYouth, stageForm } from './gems';
import { standings } from './season';
import { feeOf, post } from './finance';
import { bonusFeeOf, dealVow } from './agentTerms';
import { EDGE, effect } from './founding';
import { leagueOf, LEAGUES, OPEN, OVERSEAS_CLUBS } from './data/overseas';
import { FARM_PAY, offerClub, type FarmId } from './data/farm';
import { overseasOffer, POSTING_DAYS, startAdapt } from './overseas';
import { abroadOdds, canMove, scouting } from './interest';
import { isNative, osHold } from './foreign';
import { landFit, landWhy } from './taste';
import { freshStart } from './restless';
import { ODDS, optionMood, optionText, termYears, withPlan, type Extra, type Plan } from './options';
import { addDeal } from './feats';
import { checkLegacy, recordDeal } from './legacy';
import { addClubRel, addClubSat, clubRel } from './relations';
import { countDeal, staffOf, tagPay } from './desk';
import { storyDeal } from './story';
import { hitGoal } from './goals';
import { gmLine, gmOdds, gmOf, remember } from './gm';
import { postingFeeOf } from './data/overseas';
import { draftHope, endDirect, recoBonus, slotBonus } from './draft';
import { clubNeeds, clubPull, NEEDS, NEED_SCORE } from './needs';
import { jobEdge } from './jobs';
import { gain } from './skill';
import { dealPic, queueScene } from './data/visuals';
import { potSeen } from './clubScouts';
import { faEdge, faEntry, faShock, faSigned, faWait } from './fa';
import { canSign, capped, closeCase, COMP, compOf, pioneer, homeEdge, homeRule, landHome, openTrip, signBlock, tripOf } from './trip';

/** 연평균 환산 금액. 인센티브는 달성 확률을 감안해 출장은 절반, 성적은 35%, 수상은 25%, 우승은 15%만 인정한다. */
export const annual = (o: { salary: number; years: number; bonus: number; incentive: number; perf?: number; honor?: number; ring?: number }) =>
  o.salary + o.bonus / Math.max(1, o.years) + o.incentive * ODDS.play + (o.perf ?? 0) * ODDS.perf + (o.honor ?? 0) * ODDS.honor + (o.ring ?? 0) * ODDS.ring;
/** 해외 진출로 알릴 계약인지. 다른 나라 리그로 옮길 때만이고, 자기 나라로 돌아가는 선수는 뺀다 */
export const goesAbroad = (p: Pick<Player, 'nationality'>, was: string | null | undefined, to: string) => { const L = leagueOf(to); return !!L && L.country !== p.nationality && leagueOf(was)?.id !== L.id; };
/** 제안한 구단의 이름. 하부리그 계약이면 산하 구단이다 */
const clubName = (o: { teamId: string; farm?: FarmId }) => teamName(offerClub(o));
export const totalOf = (o: Terms) => dealTotal(o, o.years);

export const negoPower = (s: GameState) =>
  (1 + s.agency.reputation * 0.0006 + teamSkill(s) * 0.0008 + effect.nego(s)) * DIFF[s.difficulty].ceiling;

export const activeContract = (s: GameState, p: Player) =>
  !!p.contract && p.contract.startYear <= s.year && p.contract.endYear >= s.year;

/** 지금 이 선수에게 열 수 있는 협상 종류 */
export function availableKind(s: GameState, p: Player): { kind: NegotiationKind; startYear: number } | null {
  const md = s.date.slice(5);
  // 해외 현지 선수는 계약이 끝나면 해외 구단하고만 협상한다
  if (p.status === '해외' && p.agencyId === 'me' && isNative(p) && p.contract && (p.contract.endYear < s.year || (p.contract.endYear === s.year && md >= '11-08'))) return { kind: '해외', startYear: md >= '08-01' ? s.year + 1 : s.year };
  if (p.status === '은퇴' || p.status === '해외' || p.nationality !== '대한민국' || p.duty?.until) return null;
  if (p.status === '아마추어') {
    return p.draft?.year === s.year && !p.contract ? { kind: '신인', startYear: s.year + 1 } : null;
  }
  // FA는 승인된 다음 날 시장이 열려야 협상할 수 있다
  if (p.status === '무소속' && p.faMarket && faWait(s, p)) return null;
  if (p.status === '무소속') return { kind: p.faMarket ? 'FA' : '입단', startYear: md >= '08-01' ? s.year + 1 : s.year };
  if (p.nextContract || !p.contract || p.contract.startYear > s.year) return null;
  if (p.contract.endYear < s.year) return { kind: '연봉', startYear: s.year };
  if (p.contract.endYear === s.year && md >= '12-01') return { kind: '연봉', startYear: s.year + 1 };
  if (p.contract.endYear === s.year && md >= '02-01' && md < '11-01' && p.service >= LONG_SERVICE && !p.contract.trainee && !s.done[`ext:${p.id}:${s.year}`]) {
    return { kind: '다년', startYear: s.year + 1 };
  }
  return null;
}

export const activeNeg = (s: GameState, pid: string) => s.negotiations.find((n) => n.playerId === pid && n.status === '진행');

/* ---------- 구단 평가 ---------- */
export function payroll(s: GameState, teamId: string, year = s.year): number {
  let sum = 0;
  for (const p of Object.values(s.players)) {
    if (p.teamId !== teamId || p.status !== '프로' || p.nationality !== '대한민국' || p.duty?.until) continue;
    const c = p.nextContract && p.nextContract.startYear <= year ? p.nextContract : p.contract;
    if (c) sum += c.salary + c.bonus / Math.max(1, c.endYear - c.startYear + 1);
  }
  return Math.round(sum);
}

/** 같은 포지션에서 주전과 백업을 가르는 실력 */
export function depthOf(s: GameState, p: Player, teamId: string): { starter: number; depth: number } {
  const same = Object.values(s.players)
    .filter((x) => x.teamId === teamId && x.status === '프로' && x.pos === p.pos && x.id !== p.id && x.nationality === '대한민국' && !x.duty?.until)
    .map((x) => x.ovr).sort((a, b) => b - a);
  return { starter: same[p.pos === 'SP' ? 2 : p.pos === 'RP' ? 3 : 0] ?? 50, depth: same[p.pos === 'SP' ? 6 : p.pos === 'RP' ? 9 : 2] ?? 40 };
}
export type Role = '주전' | '주전 경쟁' | '백업' | '육성';
/** 이 구단에 가면 맡게 될 역할. 구단의 계획일 뿐 출전을 보장하지 않는다 */
export function roleOf(s: GameState, p: Player, teamId: string): Role {
  const v = marketOvr(p), d = depthOf(s, p, teamId);
  return v >= d.starter ? '주전' : v >= d.starter - 4 ? '주전 경쟁' : v > d.depth ? '백업' : '육성';
}
/** 최근 순위. 시즌이 무르익기 전에는 지난 시즌 최종 순위를 본다. 기록이 없으면 null */
export function clubRank(s: GameState, teamId: string): number | null {
  const t = s.teams[teamId];
  if (t && t.w + t.l >= 40) return standings(s).find((x) => x.id === teamId)!.rank;
  const i = s.history[0]?.standings.findIndex((x) => x.teamId === teamId) ?? -1;
  return i < 0 ? null : i + 1;
}
const AREA: Record<string, string> = { SD: '수도권', SG: '수도권', GD: '수도권', IE: '수도권', SW: '수도권', DH: '충청', DL: '영남', CR: '영남', BT: '영남', GP: '호남' };
/** 돈 말고 선수가 따지는 것: 출전 기회, 지역, 팀의 경쟁력. 성격에 따라 무게가 다르다 */
export function clubFit(s: GameState, p: Player, teamId: string): { score: number; reasons: string[] } {
  if (leagueOf(teamId)) return { score: p.personality === '야심' ? 8 : p.personality === '의리' ? -6 : 0, reasons: [] };
  const reasons: string[] = [], role = roleOf(s, p, teamId), rank = clubRank(s, teamId), big = p.personality === '야심' ? 1.6 : 1;
  let score = role === '주전' ? 5 : role === '주전 경쟁' ? 1 : role === '백업' ? -5 : -9;
  if (role === '주전') reasons.push('주전 자리'); else if (role === '백업' || role === '육성') reasons.push('적은 출전 기회');
  if (rank !== null && rank <= 3) { score += 4 * big; reasons.push('우승을 노리는 팀'); } else if (rank !== null && rank >= 9) { score -= 3 * big; reasons.push('약한 전력'); }
  if (!p.favTeams.includes(teamId) && p.favTeams.some((t) => AREA[t] === AREA[teamId])) { score += 3; reasons.push('바라던 지역'); }
  const fame = s.teams[teamId]?.fame ?? 50;
  if (fame !== 50) { score += (fame - 50) * 0.12; if (fame >= 70) reasons.push('명문 구단'); }
  return { score, reasons };
}
/** 비교 화면에 보여 줄 선호도 */
export function preference(s: GameState, p: Player, teamId: string): '매우 높음' | '높음' | '보통' | '낮음' {
  const v = clubFit(s, p, teamId).score + (p.favTeams.includes(teamId) ? 13 : 0) + (p.formerTeam === teamId ? (p.personality === '의리' ? 9 : 2) : 0) - (p.rel?.exit === teamId || (p.rel?.want && p.teamId === teamId) ? 12 : 0) + (isNative(p) || p.nationality !== '대한민국' ? 0 : landFit(s, p, teamId));
  return v >= 14 ? '매우 높음' : v >= 5 ? '높음' : v >= -4 ? '보통' : '낮음';
}
/** 개막이 다가와도 팀을 찾지 못한 FA */
export const unsignedFa = (s: GameState, p: Player) => p.status === '무소속' && !!p.faMarket && s.date.slice(5) >= '02-01' && s.date.slice(5) < '11-01';

export function clubInterest(s: GameState, p: Player, teamId: string): number {
  const v = marketOvr(p), { starter, depth } = depthOf(s, p, teamId);
  const age = ageOf(s, p);
  let i = 48 + (v - starter) * 3.2;
  if (v > depth) i = Math.max(i, 30 + (v - depth) * 1.2);
  if (age <= 25) i += clamp((potSeen(s, teamId, p) - 60) * 0.9, 0, 22);
  if (age >= 35) i -= (age - 34) * 4;
  // 정상을 노리는 구단은 즉시 전력을, 다시 만드는 구단은 젊은 선수를 찾는다
  const rank = clubRank(s, teamId);
  if (rank !== null) i += rank <= 4 && age >= 30 && v >= starter ? 5 : rank >= 8 && age <= 27 ? 4 : rank >= 8 && age >= 33 ? -6 : 0;
  if (p.status === '무소속' && !p.faMarket) i += clamp((stageForm(p) ?? 0) * 4, -4, 8);
  // 해외에서 돌아오는 선수는 현지 성적, 부상 이력, 이름값을 함께 본다
  if (p.status === '무소속' && p.trip) i += homeEdge(s, p);
  // FA는 부상 이력, 보상 부담, 이미 맺은 같은 포지션 계약, 구단의 운영 계획까지 본다
  if (p.fa) for (const x of faEdge(s, p, teamId)) i += x.v;
  return Math.round(clamp(i, 0, 98));
}

/** 구단의 첫 제안이 예산 상한에서 차지하는 비율 */
export const FIRST_OFFER = [0.84, 0.94] as const;
/** 우리 선수에게는 구단이 낮은 금액부터 부른다. 관심이 큰 구단일수록 처음부터 높게 부른다 (v1.65) */
export const LOW_OFFER = { open: [0.6, 0.8], own: [0.72, 0.87], abroad: [0.7, 0.86] } as const;
export const firstShare = (s: GameState, k: keyof typeof LOW_OFFER, interest: number, extra = 0) => clamp(range(s, LOW_OFFER[k][0], LOW_OFFER[k][1]) + (k === 'own' ? 0 : (interest - 60) / 400) + extra, 0.52, 0.94);
/** 연봉 협상에서 구단이 보는 역할과 재정 */
const ROLE_PAY: Record<Role, number> = { 주전: 1.03, '주전 경쟁': 1, 백업: 0.98, 육성: 0.96 };
export const clubRoom = (s: GameState, teamId: string): '여유' | '보통' | '빠듯함' => { const r = 1 - payroll(s, teamId) / s.teams[teamId].cap; return r > 0.2 ? '여유' : r < 0.04 ? '빠듯함' : '보통'; };
const salaryFactor = (s: GameState, p: Player, teamId: string) => ROLE_PAY[roleOf(s, p, teamId)] * { 여유: 1.02, 보통: 1, 빠듯함: 0.96 }[clubRoom(s, teamId)];
export function rookieSlot(p: Player): number {
  const d = p.draft!;
  const base = slotBonus(d.round, d.pick);
  return tidy(base * clamp(0.92 + (p.ovr - 42) * 0.012, 0.8, 1.25));
}

export function shape(kind: NegotiationKind, ann: number, years: number, share: number, incentive: number, min = MIN_SALARY) {
  if (kind === '신인') return { salary: MIN_SALARY, years: 1, bonus: Math.max(0, tidy(ann - MIN_SALARY)), incentive: 0 };
  const inc = tidy(incentive);
  const net = Math.max(min, ann - inc * 0.5);
  if (kind === '연봉' || kind === '입단') return { salary: Math.max(MIN_SALARY, tidy(net)), years, bonus: 0, incentive: inc };
  const total = net * years;
  const salary = Math.max(min, tidy((total * (1 - share)) / years));
  // 계약금이 없는 계약은 연봉을 반올림하고 남은 금액도 계약금으로 돌리지 않는다
  return { salary, years, bonus: share ? Math.max(0, tidy(total - salary * years)) : 0, incentive: inc };
}

/* ---------- 계약 기간 ---------- */
/** 비FA 다년계약을 논의할 수 있는 1군 시즌 */
export const LONG_SERVICE = 3;
/**
 * 원소속구단이 받아 주는 가장 긴 기간. 연봉 계약은 1년이 기본이고, 1군에서 자리를 잡은 선수만 비FA 다년계약을 맺을 수 있다.
 * FA 자격을 얻는 해를 넘겨도 되며, 넘긴 해만큼 시장 연봉에 가까운 금액을 받는다.
 */
export function clubYears(s: GameState, p: Player, teamId: string): number {
  if (p.contract?.trainee || p.service < LONG_SERVICE) return 1;
  const age = ageOf(s, p), role = roleOf(s, p, teamId), main = role === '주전';
  if (!main && role !== '주전 경쟁') return 1;
  const years = age <= 30 ? (main ? 5 : 3) : age <= 33 ? (main ? 4 : 2) : age <= 35 && main ? 2 : 1, tags = staffOf(s, teamId).tags;
  // 단장이 긴 계약을 좋아하면 1년 길게, 짧은 계약을 좋아하면 1년 짧게 받아 준다
  return years < 2 ? 1 : Math.min(5, Math.max(1, years + (tags.includes('장기계약 선호형') ? 1 : tags.includes('단기계약 선호형') ? -1 : 0)));
}
/** 구단이 먼저 여러 해 계약으로 묶어 두려는 핵심 선수. 기량이 리그 상위이거나 팀에서 손꼽히는 국내 선수 */
export const CORE = { top: 74, floor: 68, rank: 3, odds: 0.3 } as const;
export function isCore(s: GameState, p: Player): boolean {
  const v = valueOvr(p); if (!p.teamId || v < CORE.floor) return false;
  return v >= CORE.top || Object.values(s.players).filter((x) => x.teamId === p.teamId && x.id !== p.id && x.status === '프로' && x.nationality === '대한민국' && valueOvr(x) > v).length < CORE.rank;
}
/** 3~9월 매월 1일: 계약 마지막 해인 핵심 선수에게 구단이 비FA 다년계약을 먼저 제안한다. 선수의 뜻을 듣고 협상을 열거나 거절할 때까지 협상은 시작되지 않는다 */
export function clubLong(s: GameState): boolean {
  const m = Number(s.date.slice(5, 7)); if (!s.date.endsWith('-01') || m < 3 || m > 9) return false;
  let any = false;
  for (const p of clients(s)) {
    if (activeNeg(s, p.id) || longAsk(s, p.id) || s.done[`noLong:${p.id}:${s.year}`] || longBlock(s, p) || availableKind(s, p)?.kind !== '다년' || p.injury || !isCore(s, p) || !chance(s, CORE.odds)) continue;
    const o = makeOffer(s, p, '다년', p.teamId!, negoPower(s)); if (!o) continue;
    s.inbox.unshift({ id: nextId(s, 'i'), type: 'long', blocking: false, expires: addDays(s.date, LONG_WAIT), playerId: p.id, data: { hi: 1, offer: JSON.stringify(o) }, date: s.date, title: `${teamName(p.teamId)}, ${p.name}에게 비FA 다년계약 제안`, body: `팀의 핵심 선수로 보고 FA가 되기 전에 오래 함께하기를 바랍니다. 제안은 ${o.years}년, 연평균 ${won(annual(o))}입니다. 협상을 열기 전에 선수의 뜻을 먼저 들을 수 있습니다.`, options: [{ id: 'ask', label: '선수 뜻 묻기', primary: true }, { id: 'talk', label: '협상 시작' }, { id: 'no', label: '정중히 거절' }] });
    any = true;
  }
  return any;
}
const LONG_WAIT = 30;
/** 답을 기다리는 구단의 다년계약 제안 */
const longAsk = (s: GameState, pid: string) => s.inbox.find((i) => i.type === 'long' && i.playerId === pid);
/** 다년계약에서 선수가 바라는 연평균 금액 */
const longWant = (s: GameState, p: Player) => marketSalary(s, p) * clamp(0.55 + p.service * 0.05, 0.6, 0.95) * WANT_F[p.personality];
/** 구단의 다년계약 제안에 대한 선수의 뜻: 남고 싶은지, 바라는 금액과 기간, 주전 자리 */
export function longMind(s: GameState, p: Player, o: ClubOffer): { text: string; stay: boolean } {
  const want = longWant(s, p), pay = annual(o) / want, role = roleOf(s, p, o.teamId), away = !!p.rel?.want || p.rel?.exit === o.teamId, test = !away && faLeft(p) <= 1 && (p.goal === 'FA 대박' || p.personality === '야심'), years = faYears(s, p), club = p.rel?.club ?? 50;
  const heart = away ? '지금 구단을 떠나고 싶어 합니다.' : test ? 'FA가 되어 시장에서 평가받고 싶은 마음이 큽니다.' : club >= 60 ? '지금 구단에 오래 남고 싶어 합니다.' : club < 38 ? '구단에 서운한 점이 있어 망설입니다.' : '조건이 맞으면 남겠다고 합니다.';
  const money = `바라는 금액은 연평균 ${won(tidy(want))}이고, ${pay >= 1 ? '구단 제안에 만족합니다.' : pay >= 0.9 ? '구단 제안은 조금 모자랍니다.' : '구단 제안은 많이 모자랍니다.'}`;
  const spot = role === '주전' ? '구단이 주전으로 보고 있어 자리는 걱정하지 않습니다.' : role === '주전 경쟁' ? '자리 경쟁이 있어 주전 보장을 받고 싶어 합니다.' : `구단은 ${role} 역할로 보고 있어 출전 기회를 걱정합니다.`;
  return { text: `${heart} ${money} 기간은 ${years}년${o.years >= years ? '이면 된다고 합니다.' : '을 바라는데 제안은 ' + o.years + '년입니다.'} ${spot}`, stay: !away && !test && club >= 38 && pay >= 0.9 };
}
/** 구단이 먼저 보낸 다년계약 제안에 답한다. 협상을 시작해도 계약은 체결되지 않는다 */
export function answerLong(s: GameState, it: InboxItem, opt: string, done: (msg: string) => { ok: boolean; msg: string }): { ok: boolean; msg: string } {
  const p = s.players[it.playerId!], o = JSON.parse(String(it.data!.offer)) as ClubOffer, club = teamName(o.teamId);
  if (p.teamId !== o.teamId || activeNeg(s, p.id) || longBlock(s, p)) return done('상황이 바뀌어 구단의 제안이 끝났습니다.');
  if (opt === 'ask') {
    const m = longMind(s, p, o); it.data!.mind = m.stay ? 1 : 0; it.body += ` ${p.name}의 뜻: ${m.text}`; it.options = [{ id: 'talk', label: '협상 시작', ...(m.stay ? { primary: true } : {}) }, { id: 'no', label: '정중히 거절', ...(m.stay ? {} : { primary: true }) }];
    return { ok: true, msg: `${p.name}의 뜻을 들었습니다. 협상을 시작하거나 거절할 수 있습니다.` };
  }
  if (opt === 'no') {
    s.done[`noLong:${p.id}:${s.year}`] = true; addClubRel(s, o.teamId, -0.5, `${p.name} 다년계약 제안을 거절`);
    // 뜻을 듣고 내린 결정이면 선수가 반기고, 남고 싶다는데 거절하면 서운해한다
    if (it.data!.mind !== undefined) addTrust(p, it.data!.mind ? -2 : 1);
    return done(`${club}의 다년계약 제안을 거절했습니다. 올해는 구단이 다시 제안하지 않지만, 원하면 선수 화면에서 직접 논의를 시작할 수 있습니다.`);
  }
  const n = openNegotiation(s, p.id); return done(typeof n === 'string' ? n : `${josa(club, '과/와')} 다년계약 협상을 시작했습니다. 계약 협상에서 조건을 확인하세요.`);
}
/** 진행 중인 다년계약 논의를 우리가 먼저 끝낸다. 지금 계약은 그대로다 */
export function endLong(s: GameState, negId: string): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId), p = n && s.players[n.playerId]; if (!n || !p || n.status !== '진행' || n.kind !== '다년') return { ok: false, msg: '그만둘 수 있는 협상이 아닙니다.' };
  n.status = '종료'; n.log.unshift({ date: s.date, text: '우리가 다년계약 논의를 끝냈습니다.' }); s.done[`noLong:${p.id}:${s.year}`] = true;
  for (const i of s.inbox) if (i.negId === n.id) file(s, i, '협상 종료');
  s.inbox = s.inbox.filter((i) => i.negId !== n.id);
  addClubRel(s, p.teamId!, -0.5, `${p.name} 다년계약 논의를 끝냄`); countDeal(s, p.teamId!, 'pass');
  return { ok: true, msg: `${p.name}의 다년계약 논의를 끝냈습니다. 지금 계약은 그대로이고, 시즌 뒤 연봉 협상이나 FA로 이어집니다.` };
}
/** 비FA 다년계약을 지금 논의할 수 없는 까닭. 화면의 버튼에 그대로 쓴다. 겨울 연봉 협상이 열려 있으면 그 협상에서 기간을 고른다 */
export function longBlock(s: GameState, p: Player): string | null {
  const c = p.contract, md = s.date.slice(5), n = activeNeg(s, p.id);
  if (p.agencyId !== 'me' || p.status !== '프로' || p.nationality !== '대한민국' || !c || !p.teamId) return '국내 프로 선수만 가능';
  if (p.duty?.until) return '군 복무 중';
  if (c.trainee) return '정식 선수 전환 필요';
  if (p.nextContract) return '다음 계약 체결됨';
  if (p.service < LONG_SERVICE) return `1군 ${LONG_SERVICE - p.service}시즌 더 필요`;
  if (n) return n.kind === '다년' || (n.kind === '연봉' && (n.offers[0]?.maxYears ?? 1) > 1) ? null : n.kind === '연봉' ? '구단이 1년 계약만 원함' : '다른 협상 진행 중';
  if (c.endYear > s.year) return `${c.endYear}년에 가능`;
  if (clubYears(s, p, p.teamId) < 2) return '주전 경쟁 이상만 가능';
  if (md < '02-01') return '2월 1일부터';
  if (md >= '11-01') return md < '12-01' ? '12월 연봉 협상에서' : null;
  return s.done[`ext:${p.id}:${s.year}`] ? '올해 이미 논의함' : null;
}
/** FA 자격을 얻은 뒤의 해를 구단에 파는 값. left는 자격까지 남은 시즌, up은 시장 연봉까지의 차이 */
export const buyOut = (s: GameState, p: Player) => ({ left: Math.max(1, faLeft(p)), up: Math.round(clamp((marketSalary(s, p) * 0.92) / targetSalary(s, p) - 1, 0, 1.2) * 100) / 100 });
/** 아직 연봉이 오르는 중인 선수는 앞으로의 인상분을 여러 해 계약에 미리 나눠 받는다 */
export const raiseStep = (s: GameState, p: Player) => (p.hadFa || p.service >= 8 ? 0 : ageOf(s, p) <= 27 ? 0.08 : ageOf(s, p) <= 30 ? 0.05 : 0);
export const longPay = (step: number, years: number, buy?: { left: number; up: number }) => 1 + step * (years - 1) + (buy ? (buy.up * Math.max(0, years - buy.left)) / years : 0);
export const yearsBlock = (n: Negotiation, o: ClubOffer) => (n.kind !== '연봉' || n.status !== '진행' ? '연봉 협상에서만 가능' : n.arb ? '연봉 조정을 신청한 계약은 1년' : o.final ? '금액이 정해진 뒤에는 재협상 필요' : n.talk?.hold ? '구단의 답을 기다리는 중' : null);
/** 연봉 협상의 계약 기간을 고른다. 인상분을 얹거나 빼서 구단 제안과 선수 희망을 함께 맞춘다. 계약은 체결되지 않는다 */
export function setYears(s: GameState, negId: string, years: number): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId), o = n?.offers[0]; if (!n || !o) return { ok: false, msg: '이미 끝난 협상입니다.' };
  const b = yearsBlock(n, o); if (b) return { ok: false, msg: b };
  if (!Number.isInteger(years) || years < 1 || years > o.maxYears) return { ok: false, msg: `이 구단은 ${o.maxYears}년까지만 논의합니다.` };
  if (years === o.years) return { ok: true, msg: '' };
  const mark = () => `${o.years}:${o.salary}:${o.ceiling}:${n.want}`;
  // 그사이 금액이나 선수의 희망이 달라졌다면 지금 조건을 새 기준으로 삼는다
  if (n.base?.last !== mark()) n.base = { years: o.years, pay: annual(o), ceiling: o.ceiling, want: n.want, floor: n.floor, first: n.talk?.first ?? o.salary, last: '' };
  const b0 = n.base!, k = longPay(n.step ?? 0, years, n.buy) / longPay(n.step ?? 0, b0.years, n.buy);
  Object.assign(o, shape('연봉', b0.pay * k, years, 0, o.incentive), { ceiling: Math.round(Math.max(MIN_SALARY, b0.ceiling * k)) });
  n.want = Math.round(b0.want * k); n.floor = Math.round(b0.floor * k); if (n.talk) n.talk.first = Math.max(MIN_SALARY, tidy(b0.first * k));
  b0.last = mark();
  return { ok: true, msg: `${years > 1 ? `비FA 다년계약 ${years}년` : '1년 계약'}으로 바꿨습니다. 연봉 ${won(o.salary)}` };
}

/** 구단이 이 선수에게 한 해에 쓸 수 있는 가장 큰 금액. 원소속구단은 자기 선수를 지키려고 한도를 조금 넘길 수 있다 */
export function clubLimit(s: GameState, p: Player, teamId: string): number {
  const own = (p.teamId ?? p.formerTeam) === teamId;
  return Math.round(Math.max(MIN_SALARY, s.teams[teamId].cap * (own ? 1.06 : 1) - payroll(s, teamId) + (p.teamId === teamId && p.contract ? p.contract.salary : 0)));
}
const yearCost = (o: { salary: number; bonus: number; years: number }) => o.salary + o.bonus / Math.max(1, o.years);
/** 구단의 남은 예산을 넘는 계약인지. 최저 연봉에 가까운 계약은 막지 않는다 */
export const overBudget = (s: GameState, n: Negotiation, p: Player, o: { teamId: string; salary: number; bonus: number; years: number }) => (n.kind === 'FA' || n.kind === '입단') && !leagueOf(o.teamId) && yearCost(o) > 8000 && yearCost(o) > clubLimit(s, p, o.teamId) * 1.01;
/** 주전 보장을 논의할 수 있는지. 구단이 주전이나 주전 경쟁으로 볼 때만 받아 준다 */
const canStart = (s: GameState, p: Player, kind: NegotiationKind, teamId: string) => (kind === 'FA' || kind === '다년' || kind === '입단') && !leagueOf(teamId) && ['주전', '주전 경쟁'].includes(roleOf(s, p, teamId));
/** 예전 세이브에 열려 있던 협상에도 주전 보장과 해외 시세를 붙인다 */
export function STARTERS(s: GameState) {
  for (const n of s.negotiations) { const p = s.players[n.playerId]; if (n.status === '진행' && p && !n.os && p.status !== '아마추어') n.os = osRate(s, p); }
  for (const n of s.negotiations) if (n.status === '진행' && s.players[n.playerId]) for (const o of n.offers) if (!o.trainee && !o.farm && canStart(s, s.players[n.playerId], n.kind, o.teamId)) o.starter = true;
}
/** 구단의 첫 제안. power는 에이전트의 협상력 */
export function makeOffer(s: GameState, p: Player, kind: NegotiationKind, teamId: string, power: number): ClubOffer | null {
  if (leagueOf(teamId)) return overseasOffer(s, p, teamId, power);
  // 복귀 자격이 없는 선수에게는 어떤 국내 구단도 제안할 수 없다
  if (!canSign(s, p, teamId)) return null;
  let interest = clubInterest(s, p, teamId);
  const own = homeRule(s, p)?.holder === teamId, comp = compOf(s, p, teamId);
  // 해외로 바로 갔던 선수의 첫 계약은 규약으로 정해져 있다: 계약금 없이 1년, 최저 연봉
  if (capped(p) && (kind === '신인' || kind === '입단' || kind === 'FA')) return kind !== '신인' && interest < 32 ? null : { teamId, interest, salary: MIN_SALARY, years: 1, bonus: 0, incentive: 0, ceiling: MIN_SALARY, maxYears: 1, final: true, agreed: false, expires: addDays(s.date, 45), ...(kind !== '신인' && roleOf(s, p, teamId) === '육성' ? { trainee: true as const } : {}) };
  // 보류권을 가진 구단은 다른 구단에 갈 수 없는 선수를 쉽게 포기하지 않고, 보상이 필요한 구단은 조금 망설인다
  if (own) interest = Math.max(interest, 45); if (comp) interest -= COMP[comp].cool;
  // 단기 계약으로 가치를 다시 증명하려는 FA에게는 구단이 덜 망설인다
  const brief = kind === 'FA' && !!faEntry(s, p.id)?.short; if (brief) interest += 8;
  let ceiling: number, maxYears = 1, years = 1, limit = Infinity;
  if (kind === '연봉') {
    // 팀에서 맡는 역할과 구단의 총연봉 여유가 예산을 조금 바꾼다
    // 1년 계약이 기본이다. 우리 선수의 다년계약은 사용자가 고르고, 다른 선수는 구단의 핵심일 때 주로 다년계약을 맺는다
    maxYears = clubYears(s, p, teamId); years = p.agencyId !== 'me' && maxYears > 1 && chance(s, isCore(s, p) ? 0.35 : 0.04) ? Math.max(2, maxYears - (chance(s, 0.5) ? 1 : 0)) : 1;
    ceiling = targetSalary(s, p) * range(s, 0.98, 1.09) * salaryFactor(s, p, teamId) * longPay(raiseStep(s, p), years, buyOut(s, p));
    interest = Math.max(interest, 40);
  } else if (kind === '신인') {
    ceiling = MIN_SALARY + rookieSlot(p) * range(s, 0.98, 1.12) * recoBonus(p, teamId);
    interest = clamp(100 - p.draft!.round * 6, 40, 96);
  } else {
    if (interest < 32) return null;
    const market = marketSalary(s, p);
    limit = kind === '다년' ? Infinity : clubLimit(s, p, teamId);
    // 예산이 모자란 구단은 큰 선수를 넘보지 않는다
    if (market > 8000 && limit < market * 0.55 && !own) return null;
    const capF = limit >= market * 1.3 ? 1 : limit >= market ? 0.95 : own ? 0.8 : 0.88;
    maxYears = kind === '입단' ? (ageOf(s, p) < 34 && interest >= 58 && roleOf(s, p, teamId) === '주전' ? 2 : 1) : brief ? Math.min(2, faYears(s, p)) : Math.max(1, faYears(s, p));
    const base = kind === '입단' ? 0.62 : kind === '다년' ? clamp(0.55 + p.service * 0.05, 0.6, 0.95) : 1;
    ceiling = market * base * outlookOf(s, p, kind === '입단' ? 1 : maxYears) * (0.8 + interest / 260) * capF * range(s, 0.93, 1.09) * (unsignedFa(s, p) ? 0.82 : 1) * (comp ? COMP[comp].pay : 1);
  }
  ceiling = Math.max(MIN_SALARY, ceiling * power * (p.agencyId === 'me' ? (1 + (clubRel(s, teamId) - 50) * 0.0007) * tagPay(s, teamId, kind) * ((kind === '연봉' || kind === '다년') && p.pledge?.t === teamId && p.pledge.y >= s.year ? 1.03 : 1) : 1));
  // 예산은 협상력으로도 넘을 수 없다
  ceiling = Math.max(MIN_SALARY, Math.min(ceiling, limit));
  // 감액 제한보다 더 깎은 연봉은 제안하지 않는다. FA 계약을 마친 선수에게는 적용하지 않는다
  const least = kind === '연봉' && !p.hadFa && p.contract ? cutFloor(p.contract.salary) : MIN_SALARY; ceiling = Math.max(least, ceiling);
  const first = Math.max(least, ceiling * (p.agencyId === 'me' && kind !== '신인' ? firstShare(s, kind === '연봉' || kind === '다년' ? 'own' : 'open', interest, gmOf(teamId, s)?.trait.first ?? 0) : range(s, ...FIRST_OFFER) + (p.agencyId === 'me' ? gmOf(teamId, s)?.trait.first ?? 0 : 0)));
  if (kind === '다년') years = Math.min(maxYears, 4); else if (kind === 'FA' || kind === '입단') years = Math.max(1, maxYears - (maxYears > 1 && chance(s, 0.35) ? 1 : 0));
  // FA는 일부를 출전 조건 인센티브로 돌린다. 나이가 많거나 많이 다친 선수일수록 비중이 크다
  const risk = kind !== 'FA' || first < 8000 ? 0 : 0.05 + (ageOf(s, p) >= 33 ? 0.05 : 0) + Math.min(0.08, p.injuries.slice(0, 4).filter((x) => x.from >= addDays(s.date, -730)).reduce((a, x) => a + x.days, 0) / 1500);
  // 프로 경험이 없고 자리도 없는 선수에게는 육성선수 계약을 제안한다
  const trainee = kind === '입단' && p.agencyId === 'me' && !p.service && roleOf(s, p, teamId) === '육성';
  const terms = shape(kind, first, trainee ? 1 : years, kind === 'FA' ? (p.trip?.k === 'posting' && !p.trip.back ? 0 : 0.35) : 0.2, first * risk);
  return {
    teamId, interest, ...terms, ceiling: Math.round(ceiling), maxYears: trainee ? 1 : maxYears, ...(trainee ? { trainee: true as const } : {}), ...(canStart(s, p, kind, teamId) && !trainee ? { starter: true as const } : {}),
    final: false, agreed: false,
    expires: addDays(s.date, kind === 'FA' ? Math.round(range(s, 18, 40)) : 45),
  };
}

const WANT_F: Record<string, number> = { 야심: 1.06, 다혈질: 1.03, 성실: 1, 신중: 1, 낙천: 0.97, 의리: 0.95 };

export function openNegotiation(s: GameState, pid: string): Negotiation | string {
  const p = s.players[pid];
  if (!p || p.agencyId !== 'me') return '소속 선수만 협상할 수 있습니다.';
  const cur = activeNeg(s, pid);
  if (cur) return cur;
  const a = availableKind(s, p);
  if (!a) return '지금은 협상할 수 있는 계약이 없습니다.';
  if (a.kind === '다년') s.done[`ext:${p.id}:${s.year}`] = true;
  const n = createNegotiation(s, p, a.kind, a.startYear), it = longAsk(s, pid);
  // 구단이 먼저 보낸 제안이 있으면 그 조건에서 시작한다
  if (it) {
    const o = JSON.parse(String(it.data!.offer)) as ClubOffer; s.inbox = s.inbox.filter((i) => i !== it);
    if (n.kind === '다년' && o.teamId === p.teamId) { n.offers = [{ ...o, expires: n.deadline! }]; n.log = [{ date: s.date, text: `${josa(teamName(o.teamId), '이/가')} 비FA 다년계약을 먼저 제안했습니다.` }]; }
  }
  if (n.kind === '다년' && !n.offers.length) {
    s.negotiations = s.negotiations.filter((x) => x !== n);
    return `${josa(teamName(p.teamId), '은/는')} 올해 다년 계약에 관심이 없습니다.`;
  }
  return n;
}

/** 특별 뉴스와 발표 연출을 하는 FA 총액 (80억 원) */
export const BIG_FA = 800000;
const DOMESTIC_MAX = 5;
/** FA는 국내 제안이 밀려나지 않도록 해외 제안 수를 따로 제한한다 */
const overseasMax = (kind: NegotiationKind, p?: Player) => (kind === '해외' ? 5 : kind === 'FA' ? 3 : kind === '입단' ? (p && pioneer(p) ? 5 : 2) : 0);
/** 신분과 리그 규정에 맞는 해외 구단 */
const clubsFor = (s: GameState, p: Player, to?: Negotiation['to']) => { const h = osHold(s, p), hold = h?.club; return OVERSEAS_CLUBS.filter((c) => (!to || c.league === to) && (hold && !(h!.away && c.league !== 'TWL') ? c.id === hold : canMove(p, leagueOf(c.id)!) && scouting(p, c.id))); };

/** 국내 시세와 견준 해외 리그별 시세. 국내 FA 시장의 웃돈이 해외 희망 금액에 겹쳐 붙지 않게 한다. 가장 큰 무대인 미국에는 국내 선수가 조금 낮은 금액으로도 도전한다 */
const osRate = (s: GameState, p: Player): Negotiation['os'] => Object.fromEntries(OPEN.map((k) => [k, (leagueSalary(s, p, LEAGUES[k]) / LEAGUES[k].mult / Math.max(1, marketSalary(s, p))) * (k === 'AMB' && p.nationality === '대한민국' ? 0.86 : 1)]));
/** 협상을 만들고 첫 제안을 받는다 */
export function createNegotiation(s: GameState, p: Player, kind: NegotiationKind, startYear: number, to?: Negotiation['to']): Negotiation {
  const pid = p.id;
  const power = negoPower(s);
  const pool = kind === '해외' ? [] : kind === '신인' ? [p.draft!.teamId] : kind === '연봉' || kind === '다년' ? [p.teamId!] : TEAMS.map((t) => t.id).filter((t) => canSign(s, p, t)), home = p.status !== '프로' && p.status !== '해외' ? homeRule(s, p)?.t.k : undefined;
  const ask = (ids: string[], max: number) => ids.map((t) => makeOffer(s, p, kind, t, power))
    .filter((o): o is ClubOffer => !!o)
    // 시장이 열린 첫날부터 모든 구단이 제안하지는 않는다
    .filter((o) => ids.length === 1 || chance(s, leagueOf(o.teamId) && !isNative(p) ? abroadOdds(o.interest) : 0.25 + o.interest / 160))
    .sort((x, y) => annual(y) - annual(x)).slice(0, max);
  const offers = ask(pool, DOMESTIC_MAX);
  if (overseasMax(kind)) offers.push(...majorFirst(ask(clubsFor(s, p, to).map((c) => c.id), 99)).slice(0, overseasMax(kind, p)));
  const f = WANT_F[p.personality], step = kind === '연봉' ? raiseStep(s, p) : 0;
  const want = kind === '연봉' ? targetSalary(s, p) * f
    : kind === '신인' ? (capped(p) ? MIN_SALARY : MIN_SALARY + rookieSlot(p) * f)
      // 해외로 바로 가려는 학생 선수는 드래프트에서 받을 계약금과 견준다. 하부리그 계약 기간에 맞춰 3년으로 나눈다
      : p.status === '아마추어' ? (MIN_SALARY + draftHope(s, p) / 3) * f
      : kind === '입단' ? Math.max(MIN_SALARY, marketSalary(s, p) * 0.55)
        : kind === '다년' ? longWant(s, p)
          : marketSalary(s, p) * outlookOf(s, p, faYears(s, p)) * f * (unsignedFa(s, p) ? 0.85 : 1);
  const n: Negotiation = {
    id: nextId(s, 'g'), playerId: pid, kind, status: '진행', opened: s.date, startYear,
    deadline: kind === '연봉' ? `${startYear}-01-31` : kind === '신인' ? `${s.year}-10-31` : kind === '다년' ? addDays(s.date, 45) : kind === '해외' && !isNative(p) ? (p.status === '아마추어' ? `${s.year}-09-12` : addDays(s.date, POSTING_DAYS)) : null,
    want: Math.round(want), floor: Math.round(want * 0.85), wantYears: kind === 'FA' || kind === '다년' || kind === '해외' ? faYears(s, p) : 1,
    offers, log: [], ...(to ? { to } : {}), ...(p.status !== '아마추어' ? { os: osRate(s, p) } : {}), ...(home ? { home } : {}), ...(kind === '연봉' && offers.length ? { talk: { first: offers[0].salary, n: 0 }, step, buy: buyOut(s, p) } : {}),
  };
  const hold = osHold(s, p); if (hold) n.log.push({ date: s.date, text: `리그 규정에 따라 FA 자격까지 ${hold.left}시즌이 남아 ${hold.away ? '대만 안에서는 ' : ''}${teamName(hold.club)}하고만 재계약할 수 있습니다.${hold.away ? ' 세 시즌을 채워 다른 나라 구단과는 협상할 수 있습니다.' : ''}` });
  n.log.push({ date: s.date, text: offers.length ? `${offers.map((o) => clubName(o)).join(', ')}의 첫 제안을 받았습니다.` : '아직 제안한 구단이 없습니다. 날짜를 진행하면 관심 구단이 나타날 수 있습니다.' });
  s.negotiations.unshift(n);
  notify(s, n);
  return n;
}

/** 이 구단에 기대하는 연평균 금액. 해외 구단에는 리그 시세만큼 더 기대한다. */
export const wantOf = (n: Negotiation, teamId: string, farm?: FarmId) => {
  const L = leagueOf(teamId);
  // 규약으로 첫해 연봉이 정해진 복귀 선수는 그 금액을 알고 있다
  if (!L && n.home === 'direct') return MIN_SALARY;
  // 하부리그에서는 그 단계의 연봉 표를 받아들이되, 국내에서 받을 금액과 차이가 크면 망설인다
  return farm ? Math.round(clamp(n.want * 0.6, FARM_PAY[farm], FARM_PAY[farm] * (farm === 'SA' || farm === 'RK' ? 1.5 : 1.25))) : L ? Math.round(n.want * L.mult * (n.os?.[L.id] ?? 1) * 1.1) : n.want;
};
/** 이 구단과 계약할 때 선수가 맡긴 가장 낮은 연평균 금액 */
export const floorOf = (n: Negotiation, teamId: string, farm?: FarmId) => Math.round((wantOf(n, teamId, farm) * n.floor) / Math.max(1, n.want));
/** 이 구단에 바라는 계약 기간. 해외 리그는 규정이 허용하는 가장 긴 기간까지만 바란다 */
export const yearsWanted = (n: Negotiation, o: Pick<ClubOffer, 'teamId' | 'maxYears'>) => (leagueOf(o.teamId) ? Math.min(n.wantYears, o.maxYears) : n.wantYears);
/** 같은 리그의 1군 제안이 있으면 하부리그 제안은 받지 않는다 */
const majorFirst = (l: ClubOffer[]) => { const top = new Set(l.filter((o) => !o.farm).map((o) => leagueOf(o.teamId)?.id)); return l.filter((o) => !o.farm || !top.has(leagueOf(o.teamId)?.id)); };

export interface Terms { salary: number; years: number; bonus: number; incentive: number; perf?: number; opt?: Extra; /** 옵트아웃까지 채워야 하는 시즌 수 */ out?: number; /** 첫 시즌 초반의 기용 약속 */ role?: true; /** 주전 보장이 이어지는 시즌 수 */ start?: number; /** 수상·우승 인센티브(연), 포스팅 허용 조항 */ honor?: number; ring?: number; post?: true }

/* ---------- 협상: 구단마다 세 번까지 주고받는다 ---------- */
/** 한 구단에 요구할 수 있는 횟수 */
export const ROUNDS = 3;
export type Push = 'safe' | 'firm' | 'bold' | 'want';
export const PUSH: Record<Push, { label: string; up: number }> = { safe: { label: '안정적으로', up: 0.06 }, firm: { label: '적극적으로', up: 0.12 }, bold: { label: '과감하게', up: 0.2 }, want: { label: '선수 희망 금액 그대로', up: 0 } };
/** 지금 제안에서 올려 달라는 비율 */
export const upOf = (n: Negotiation, o: ClubOffer, push: Push) => (push === 'want' ? Math.max(0.02, wantOf(n, o.teamId, o.farm) / annual(o) - 1) : PUSH[push].up);
/** 희망 금액을 그대로 부르는 요구는 제안이 희망에 못 미칠 때만 뜻이 있다 */
export const pushList = (n: Negotiation, o: ClubOffer) => (Object.keys(PUSH) as Push[]).filter((k) => k !== 'want' || (!o.farm && annual(o) < wantOf(n, o.teamId) * 0.98));

/** 협상 강도별로 우리가 제시할 조건. 기간을 직접 고르지 않으면(fixed가 아니면) 선수의 희망에 맞춘다 */
export function pushTerms(n: Negotiation, o: ClubOffer, push: Push, fixed = false): Terms {
  // 하부리그는 단계마다 연봉이 정해져 있어 계약금만 다툰다
  if (o.farm) return { salary: o.salary, years: o.years, bonus: tidy((annual(o) * (1 + upOf(n, o, push)) - o.salary) * o.years), incentive: 0 };
  const years = fixed ? o.years : Math.min(o.maxYears, Math.max(o.years, n.wantYears));
  const share = o.bonus / Math.max(1, o.bonus + o.salary * o.years);
  return shape(n.kind, annual(o) * (1 + upOf(n, o, push)), years, share, o.incentive, leagueOf(o.teamId)?.min);
}
/** 구단이 받아들일 확률. 예산 상한에 가까울수록, 한 번에 크게 올릴수록 낮아지고, 우리 회사의 성장 단계가 높을수록 오른다. */
export const pushOdds = (o: ClubOffer, t: Terms, grade: number) => { const r = annual(t) / o.ceiling - 1; return clamp(0.6 + grade * EDGE.odds - r * (r > 0 ? 4.5 : 1.6) - Math.max(0, annual(t) / annual(o) - 1.06) * 0.9, 0.05, 0.97); };

/** 여러 구단과 동시에 협상하는 계약인지. 이때만 제안을 거절하거나 구단이 철회할 수 있다 */
export const openMarket = (n: Negotiation) => n.kind === 'FA' || n.kind === '입단' || n.kind === '해외';
/** 요구가 거절됐을 때 구단이 아예 물러날 확률 */
export const walkRisk = (n: Negotiation, push: Push, grade: number) => (openMarket(n) ? { safe: 0, firm: 0.12, bold: 0.35, want: 0.3 }[push] * (1 - grade * EDGE.walk) : 0);
/** 화면에 보이는 확률과 실제 판정에 함께 쓰는 값: 예산, 성장 단계, 단장의 성향, 지난 거래의 기억 */
export const clubOdds = (s: GameState, o: ClubOffer, t: Terms) => clamp(pushOdds(o, t, s.legacy.grade) + gmOdds(s, o.teamId, annual(t) / annual(o) - 1) + jobEdge(s, o) - (o.re ?? 0) * 0.12 - (o.n ?? 0) * 0.08 + (o.lift ?? 0), 0.05, 0.97);
export const clubWalk = (s: GameState, n: Negotiation, o: ClubOffer, push: Push) => clamp((walkRisk(n, push, s.legacy.grade) * (push === 'want' ? clamp(upOf(n, o, push) / 0.18, 0.1, 1.2) : 1) + (openMarket(n) ? (o.re ?? 0) * 0.1 + (o.n ?? 0) * 0.04 : 0)) * (gmOf(o.teamId, s)?.trait.walk ?? 1), 0, 0.9);
export function dropOffer(n: Negotiation, teamId: string) { n.offers = n.offers.filter((x) => x.teamId !== teamId); (n.no ??= []).push(teamId); }
/** 구단의 제안을 거절한다. 이 협상에서는 다시 제안하지 않는다 */
export function rejectOffer(s: GameState, negId: string, teamId: string): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId);
  if (!n || n.status !== '진행' || !openMarket(n) || !n.offers.some((o) => o.teamId === teamId)) return { ok: false, msg: '거절할 수 있는 제안이 아닙니다.' };
  dropOffer(n, teamId);
  addClubRel(s, teamId, -0.5, `${s.players[n.playerId].name} 제안을 거절`); countDeal(s, teamId, 'pass'); remember(s, teamId, `${s.players[n.playerId].name} 제안을 거절당함`, -0.5);
  n.log.unshift({ date: s.date, text: `${teamName(teamId)}의 제안을 거절했습니다.` });
  notify(s, n);
  return { ok: true, msg: `${teamName(teamId)}의 제안을 거절했습니다.` };
}
/** 업무 알림함에 협상별로 하나씩만 두고 내용을 새로 고친다 */
function notify(s: GameState, n: Negotiation) {
  if (!openMarket(n)) return;
  const p = s.players[n.playerId], old = s.inbox.find((i) => i.type === 'notice' && i.negId === n.id);
  if (!n.offers.length || n.status !== '진행') { n.said = 0; if (old) s.inbox = s.inbox.filter((i) => i !== old); return; }
  const best = n.offers.reduce((a, b) => (annual(b) > annual(a) ? b : a));
  const seen = n.said ?? 0;
  n.said = n.offers.length;
  // 사용자가 확인한 알림은 새 구단이 나타났을 때만 다시 올린다
  if (!old && n.offers.length <= seen) return;
  const text = { title: `${p.name} ${negoName(n, p)} 제안 ${n.offers.length}건`, body: `가장 좋은 조건은 ${clubName(best)}의 ${best.years}년, 최대 총액 ${won(totalOf(best))}입니다.` };
  if (old) { if (n.offers.length > seen) delete old.seen; Object.assign(old, text); }
  else s.inbox.unshift({ id: nextId(s, 'i'), type: 'notice', blocking: false, playerId: p.id, negId: n.id, date: s.date, ...text, options: [{ id: 'nego', label: '제안 비교', primary: true }, { id: 'ok', label: '확인' }] });
}

/** 한 구단의 조건이 달라지면 다른 구단도 움직인다. 뒤처진 구단이 값을 올리거나, 셋 이상 남았을 때 가장 낮은 구단이 물러난다 */
export function stir(s: GameState, n: Negotiation, o: ClubOffer, odds = 0.3): string {
  if (!openMarket(n) || n.offers.length < 2) return '';
  const rest = n.offers.filter((x) => x !== o && !x.farm && !x.agreed), up = rest.filter((x) => annual(x) < annual(o) * 1.03 && x.ceiling > annual(x) * 1.03).sort((a, b) => b.interest - a.interest)[0];
  if (up && chance(s, odds)) {
    Object.assign(up, shape(n.kind, Math.min(up.ceiling, annual(up) * range(s, 1.03, 1.1)), up.years, up.bonus / Math.max(1, up.bonus + up.salary * up.years), up.incentive, leagueOf(up.teamId)?.min));
    const t = `${josa(clubName(up), '이/가')} 소식을 듣고 조건을 올렸습니다. (연평균 ${won(annual(up))})`; n.log.unshift({ date: s.date, text: t }); return ` ${t}`;
  }
  const low = rest.sort((a, b) => annual(a) - annual(b))[0];
  if (low && n.offers.length >= 3 && annual(low) < annual(o) * 0.8 && chance(s, odds * 0.5)) { dropOffer(n, low.teamId); countDeal(s, low.teamId, 'fail'); const t = `${josa(clubName(low), '이/가')} 경쟁에서 물러났습니다.`; n.log.unshift({ date: s.date, text: t }); notify(s, n); return ` ${t}`; }
  return '';
}
/** 구단에 더 좋은 조건을 요구한다. 세 번까지 주고받는다. 받아들여지면 그 조건이 새 제안이 되고, 거절되면 구단이 조금 다가오거나 최종안을 통보한다. 무리한 요구에는 구단이 물러날 수 있다. 계약은 체결되지 않는다. */
export function bargain(s: GameState, negId: string, teamId: string, push: Push, years?: number): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId);
  const o = n?.offers.find((x) => x.teamId === teamId);
  if (!n || !o || n.status !== '진행') return { ok: false, msg: '이미 끝난 협상입니다.' };
  if (o.final || (o.n ?? 0) >= ROUNDS) return { ok: false, msg: '이 구단과는 이미 협상을 마쳤습니다.' };
  if (!(push in PUSH)) return { ok: false, msg: '협상 방법을 다시 선택하세요.' };
  // 고른 기간은 구단이 허용한 범위라 그대로 받아들이고, 금액만 다툰다
  if (years) Object.assign(o, termYears(n, o, years));
  const t = pushTerms(n, o, push, !!years), win = chance(s, clubOdds(s, o, t)), risk = clubWalk(s, n, o, push), club = josa(teamName(teamId), '이/가'), who = s.players[n.playerId].name;
  o.n = (o.n ?? 0) + 1; delete o.lift;
  if (win) { Object.assign(o, t, { agreed: true }); o.final = o.n >= ROUNDS; o.say = gmLine(teamId, 'yes', '', s); } else { o.interest = clamp(o.interest - 5, 5, 100); addClubRel(s, teamId, push === 'bold' ? -2 : push === 'firm' ? -1 : -0.5, `${who} 협상의 요구가 거절됨`); if (push !== 'safe') remember(s, teamId, `${who} 협상의 ${push === 'bold' ? '과감한' : '적극적인'} 요구`, push === 'bold' ? -1.5 : -0.5); }
  if (!win && chance(s, risk)) {
    dropOffer(n, teamId); countDeal(s, teamId, 'fail');
    const gm = gmOf(teamId, s), msg = `${club} 요구가 지나치다며 제안을 철회했습니다.${gm ? ` ${gm.name} 단장: “${gmLine(teamId, 'walk', '', s)}”` : ''}`;
    n.log.unshift({ date: s.date, text: msg });
    notify(s, n);
    return { ok: false, msg };
  }
  let msg: string;
  if (win) msg = `${club} 우리 조건을 받아들였습니다. (연평균 ${won(annual(o))})`;
  else {
    // 거절한 구단은 요구 쪽으로 조금 다가오거나 그 자리에서 끝낸다
    const was = annual(o), next = o.farm ? was : Math.min(o.ceiling * 0.985, was + (annual(t) - was) * range(s, 0.1, 0.36) * (gmOf(teamId, s)?.trait.counter ?? 1));
    if (next > was * 1.004) Object.assign(o, shape(n.kind, next, o.years, o.bonus / Math.max(1, o.bonus + o.salary * o.years), o.incentive, leagueOf(teamId)?.min));
    const up = annual(o) > was * 1.002; o.agreed = false; o.final = o.n >= ROUNDS || chance(s, { safe: 0.12, firm: 0.22, bold: 0.35, want: 0.3 }[push]);
    o.say = gmLine(teamId, o.final ? 'no' : up ? 'counter' : 'open', n.id, s);
    msg = `${club} 연평균 ${won(annual(t))} 요구를 거절${up ? `하고 ${won(annual(o))}을 다시 제시했습니다.` : '하고 기존 조건을 고수했습니다.'}${o.final ? ' 이 조건이 최종안입니다.' : ''}`;
  }
  n.log.unshift({ date: s.date, text: msg });
  return { ok: win, msg: msg + (win ? stir(s, n, o) : '') };
}
/* ---------- 막힌 협상 풀기 ---------- */
export const REOPENS = 2, SOFT_DAYS = 7;
/** 최종안을 받은 구단에 재협상을 요청할 수 없는 이유 */
export const reopenBlock = (s: GameState, n: Negotiation, o: ClubOffer) => (n.status !== '진행' ? '끝난 협상' : n.arb?.res === '조정 결정' ? '조정 결정으로 확정된 금액' : n.home === 'direct' && !leagueOf(o.teamId) ? '규약으로 정해진 조건' : !o.final ? '아직 협상 중' : (o.re ?? 0) >= REOPENS ? `구단마다 ${REOPENS}번까지 가능` : s.agency.ap < 1 ? '활동력 부족' : null);
/** 최종안을 물리고 협상을 다시 연다. 지금 조건은 그대로지만, 거듭할수록 구단이 요구를 덜 받아들인다 */
export function reopen(s: GameState, negId: string, teamId: string): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId), o = n?.offers.find((x) => x.teamId === teamId);
  if (!n || !o) return { ok: false, msg: '이미 끝난 협상입니다.' };
  const b = reopenBlock(s, n, o); if (b) return { ok: false, msg: b };
  s.agency.ap -= 1; o.re = (o.re ?? 0) + 1; o.final = false; o.agreed = false; o.n = Math.min(o.n ?? 0, ROUNDS - 1); delete o.say;
  if (n.talk) { n.talk.n = Math.min(n.talk.n, TALKS - 1); delete n.talk.hold; }
  addClubRel(s, teamId, -0.5, `${s.players[n.playerId].name} 재협상 요청`);
  const msg = `${josa(teamName(teamId), '이/가')} 재협상에 응했습니다. 지금 조건에서 한 번 더 요구할 수 있습니다.`;
  n.log.unshift({ date: s.date, text: msg });
  return { ok: true, msg };
}
export const softOdds = (p: Player) => clamp(0.25 + p.trust / 150 + (p.personality === '낙천' || p.personality === '의리' ? 0.08 : p.personality === '야심' || p.personality === '다혈질' ? -0.08 : 0), 0.15, 0.9);
export const softBlock = (s: GameState, n: Negotiation) => (n.status !== '진행' ? '끝난 협상' : n.soft && addDays(n.soft, SOFT_DAYS) > s.date ? `${fmtShort(addDays(n.soft, SOFT_DAYS))}부터 가능` : s.agency.ap < 1 ? '활동력 부족' : null);
/** 선수와 이야기해 희망 금액을 낮춘다. 이미 동의하는 조건에는 쓰지 않는다. 계약은 체결되지 않는다 */
export function persuade(s: GameState, negId: string, teamId: string): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId), o = n?.offers.find((x) => x.teamId === teamId), p = n && s.players[n.playerId];
  if (!n || !o || !p || p.agencyId !== 'me') return { ok: false, msg: '이미 끝난 협상입니다.' };
  const b = consent(s, n, o).ok ? '선수가 이미 동의하는 조건입니다.' : softBlock(s, n); if (b) return { ok: false, msg: b };
  const win = chance(s, softOdds(p));
  s.agency.ap -= 1; n.soft = s.date;
  if (win) { n.want = Math.round(n.want * 0.92); n.floor = Math.round(n.floor * 0.92); } else addTrust(p, -1);
  const msg = win ? `${josa(p.name, '이/가')} 희망 금액을 연평균 ${won(wantOf(n, teamId, o.farm))}으로 낮췄습니다.` : `${josa(p.name, '은/는')} 생각을 바꾸지 않았습니다. ${SOFT_DAYS}일 뒤 다시 이야기할 수 있습니다.`;
  n.log.unshift({ date: s.date, text: msg });
  return { ok: win, msg };
}

/* ---------- 연봉 협상: 최대 세 번 주고받는다 ---------- */
export type TalkMode = 'ask' | 'mid' | 'high' | 'small' | 'inc';
export const TALK: Record<TalkMode, { label: string; hint: string }> = {
  ask: { label: '희망 연봉 요구', hint: '선수가 바라는 금액을 그대로 부릅니다' }, mid: { label: '중간 금액 타협', hint: '희망과 제안의 가운데에서 만납니다' },
  small: { label: '소폭 인상 요청', hint: '적은 폭이라 받아들이기 쉽습니다' }, inc: { label: '인센티브로 절충', hint: '보장은 조금, 출장하면 더 받습니다' }, high: { label: '희망보다 높게 부르기', hint: '거절돼도 구단이 더 많이 다가옵니다' },
};
export const TALKS = 3;
export const HOLD_DAYS = 12;
/** 희망 연봉 또는 구단 제안과의 중간 금액 */
export function talkTerms(n: Negotiation, o: ClubOffer, mode: TalkMode): Terms {
  const want = Math.max(n.want, annual(o) * 1.05);
  const now = annual(o), gap = want - now;
  if (mode === 'inc') return shape('연봉', now + gap * 0.75, o.years, 0, o.incentive + gap * 0.9);
  return shape('연봉', mode === 'ask' ? want : mode === 'high' ? want * 1.1 : mode === 'small' ? now + Math.min(gap / 2, now * 0.04) : (now + want) / 2, o.years, 0, o.incentive);
}
/** 인센티브는 구단이 나중에 달성한 만큼만 내므로 조금 더 쉽게 받아들인다 */
export const talkOdds = (s: GameState, n: Negotiation, o: ClubOffer, mode: TalkMode) => clamp(clubOdds(s, o, talkTerms(n, o, mode)) + (mode === 'inc' ? 0.08 : 0), 0.05, 0.97);
const talkOf = (n: Negotiation, o: ClubOffer) => (n.talk ??= { first: o.salary, n: 0 });
/** 구단에 금액을 제시한다. 거절하면 구단이 조금 다가오거나 최종안을 통보한다. 계약은 체결되지 않는다 */
export function salaryTalk(s: GameState, negId: string, mode: TalkMode): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId), o = n?.offers[0];
  if (!n || !o || n.status !== '진행' || n.kind !== '연봉') return { ok: false, msg: '이미 끝난 협상입니다.' };
  const k = talkOf(n, o), club = josa(clubName(o), '이/가');
  if (o.final || k.n >= TALKS) return { ok: false, msg: '구단이 이미 최종안을 통보했습니다.' };
  if (n.arb && !n.arb.res) return { ok: false, msg: '연봉 조정 결정을 기다리는 중입니다.' };
  if (k.hold) return { ok: false, msg: '협상을 보류하고 구단의 답을 기다리는 중입니다.' };
  const t = talkTerms(n, o, mode), win = chance(s, talkOdds(s, n, o, mode)), gm = gmOf(o.teamId, s)!.trait, hard = mode === 'ask' || mode === 'high';
  k.n++; delete o.lift;
  let msg: string;
  if (win) { Object.assign(o, t, { agreed: true, final: true }); o.say = gmLine(o.teamId, 'yes', '', s); msg = `${club} 연봉 ${won(o.salary)}에 합의했습니다.`; }
  else {
    addClubRel(s, o.teamId, mode === 'high' ? -1 : hard ? -0.6 : -0.3, `${s.players[n.playerId].name} 연봉 협상`);
    const next = Math.min(o.ceiling * 0.985, annual(o) + (annual(t) - annual(o)) * range(s, 0.18, 0.4) * gm.counter), was = o.salary;
    if (hard) remember(s, o.teamId, `${s.players[n.playerId].name} 연봉 협상의 높은 요구`, -0.4);
    if (next > annual(o)) Object.assign(o, shape('연봉', next, o.years, 0, o.incentive));
    const up = o.salary > was;
    if (k.n >= TALKS || (hard && chance(s, mode === 'high' ? 0.35 : 0.2))) o.final = true;
    o.say = gmLine(o.teamId, o.final ? 'final' : up ? 'counter' : 'open', n.id, s);
    msg = `${club} ${won(t.salary)} 요구를 거절하고 ${up ? `연봉 ${won(o.salary)}을 다시 제시했습니다.` : '기존 금액을 고수했습니다.'}${o.final ? ' 이 금액이 최종안입니다.' : ''}`;
  }
  n.log.unshift({ date: s.date, text: msg });
  return { ok: win, msg };
}
/** 에이전트가 권하는 연봉: 성적과 경력으로 매긴 적정액. 구단 제안보다 낮거나 선수 희망보다 높게 권하지 않는다 */
export const adviseSalary = (s: GameState, n: Negotiation, o: ClubOffer) => tidy(clamp(targetSalary(s, s.players[n.playerId]) * 1.03 * longPay(n.step ?? 0, o.years), o.salary, Math.max(o.salary, n.want)));
export const holdBlock = (s: GameState, n: Negotiation) => (n.arb && !n.arb.res ? '조정 결정을 기다리는 중' : n.talk?.held ? '보류는 한 번만 가능' : n.offers[0]?.final ? '최종안 통보됨' : n.deadline && addDays(s.date, HOLD_DAYS) > n.deadline ? '마감이 가까워 불가' : null);
/** 답을 미루고 구단의 생각이 바뀌기를 기다린다 */
export function holdTalk(s: GameState, negId: string): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId), o = n?.offers[0];
  if (!n || !o || n.status !== '진행' || (n.kind !== '연봉' && n.kind !== '신인')) return { ok: false, msg: '이미 끝난 협상입니다.' };
  const b = holdBlock(s, n); if (b) return { ok: false, msg: b };
  const k = talkOf(n, o); k.held = true; k.hold = addDays(s.date, HOLD_DAYS); o.say = gmLine(o.teamId, 'hold', '', s);
  n.log.unshift({ date: s.date, text: `협상을 보류했습니다. ${fmtShort(k.hold)}에 구단이 다시 연락하기로 했습니다.` });
  return { ok: true, msg: `협상을 보류했습니다. ${fmtShort(k.hold)}에 구단의 답이 옵니다. 그 전에도 지금 제안은 받아들일 수 있습니다.` };
}
function resumeTalk(s: GameState, n: Negotiation, p: Player) {
  const o = n.offers[0]; delete n.talk!.hold;
  if (!o) return;
  const kind = n.kind === '신인' ? '신인' : '연봉', was = annual(o), next = Math.min(o.ceiling * 0.985, was * range(s, 1.015, 1.045));
  if (chance(s, 0.55) && next > was) Object.assign(o, shape(kind, next, o.years, 0, o.incentive));
  const up = annual(o) > was;
  o.say = gmLine(o.teamId, up ? 'counter' : 'open', n.id, s);
  if (!up && p.personality === '다혈질') addTrust(p, -1);
  const text = up ? `${josa(clubName(o), '이/가')} 기다린 끝에 ${kind === '신인' ? `계약금 ${won(o.bonus)}` : `연봉 ${won(o.salary)}`}으로 올렸습니다.` : `${josa(clubName(o), '은/는')} 보류 기간이 지나도 금액을 바꾸지 않았습니다.`;
  n.log.unshift({ date: s.date, text });
  addNews(s, '계약', `${p.name}, ${kind === '신인' ? '계약금' : '연봉'} 협상 재개`, text, { playerId: p.id });
}

/** 마감을 넘긴 구단이 조건을 조금 올리고 다시 협상에 나선다 */
export function sweeten(s: GameState, n: Negotiation, o: ClubOffer) {
  if (n.arb?.res === '조정 결정') return;
  const next = Math.min(o.ceiling, annual(o) * 1.06);
  if (next > annual(o)) Object.assign(o, shape(n.kind, next, o.years, 0, o.incentive, leagueOf(o.teamId)?.min));
  o.final = false; o.agreed = false; delete o.say; if (n.talk) { n.talk.n = 0; delete n.talk.hold; }
  n.log.unshift({ date: s.date, text: `${josa(clubName(o), '이/가')} 새 조건을 제시했습니다. (연평균 ${won(annual(o))})` });
}

/** 여러 구단이 경쟁하는 계약의 시세. 연봉·신인 계약은 정해진 구단하고만 맺으므로 0 */
export const fairTotal = (s: GameState, p: Player, kind: NegotiationKind, teamId: string, years: number) =>
  (kind === '연봉' || kind === '신인' ? 0 : (leagueOf(teamId) ? leagueSalary(s, p, leagueOf(teamId)!) : marketSalary(s, p)) * (kind === '다년' ? clamp(0.55 + p.service * 0.05, 0.6, 0.95) : kind === '입단' ? 0.62 : outlookOf(s, p, years)) * years);

/** 선수의 동의 여부. 같은 상황이면 항상 같은 답이 나온다. */
export function consent(s: GameState, n: Negotiation, o: ClubOffer | Terms & { teamId: string }): { ok: boolean; label: string; reasons: string[]; /** 계약 적합도 0~100 */ fit: number } {
  const p = s.players[n.playerId];
  const reasons: string[] = [];
  const ratio = annual(o) / wantOf(n, o.teamId, 'farm' in o ? o.farm : undefined);
  const overseas = !!leagueOf(o.teamId);
  const wantYears = 'maxYears' in o ? yearsWanted(n, o) : n.wantYears;
  // 하부리그 금액은 국내 희망 금액보다 적은 만큼 덜 반긴다
  const farm = 'farm' in o && !!o.farm, short = farm ? 1 - annual(o) / n.want : 0;
  let score = 50 + clamp((ratio - 1) * 180, -70, short > 0 ? 0 : 40) - clamp(short * 25, 0, 18) - clamp((short - 0.8) * 60, 0, 4);
  reasons.push(farm && short > 0.05 && ratio >= 0.95 ? '하부리그에 맞는 금액, 국내 희망보다는 낮음' : ratio >= 1.05 ? '기대보다 좋은 금액' : ratio >= 0.95 ? '기대에 맞는 금액' : ratio >= 0.86 ? '기대보다 조금 낮은 금액' : '기대에 크게 못 미치는 금액');
  if (farm && n.offers.some((x) => !x.farm && leagueOf(x.teamId)?.id === leagueOf(o.teamId)!.id)) { score -= 20; reasons.push('같은 리그의 1군 제안이 있음'); }
  if (n.kind === 'FA' || n.kind === '입단') {
    if (!overseas) { const f = clubFit(s, p, o.teamId); score += f.score; reasons.push(...f.reasons); }
    if (p.favTeams.includes(o.teamId)) { score += 13; reasons.push('희망 구단'); }
    if (p.formerTeam === o.teamId && p.personality === '의리') { score += 9; reasons.push('원소속구단에 대한 애착'); }
  }
  if (p.rel && (n.kind === '다년' || n.kind === 'FA' || n.kind === '입단') && (p.teamId ?? p.formerTeam) === o.teamId) {
    score += (p.rel.club - 50) * 0.14;
    if (p.rel.club >= 65) reasons.push('현 구단에 대한 만족'); else if (p.rel.club < 35) reasons.push('현 구단에 대한 불만');
    if (p.rel.exit === o.teamId || p.rel.want) { score -= 12; reasons.push('새 팀에서 뛰고 싶은 마음'); }
  }
  if (!isNative(p) && p.nationality === '대한민국' && (n.kind === 'FA' || n.kind === '해외' || n.kind === '입단')) { score += landFit(s, p, o.teamId); const w = landWhy(s, p, o.teamId); if (w) reasons.push(w); }
  // 해외를 꿈꾸던 신인은 국내 구단의 신인 계약을 조금 더 망설이고, 한국을 원하던 신인은 반긴다
  if (n.kind === '신인' && !p.trip) { const f = landFit(s, p, o.teamId); score += clamp(f * 0.6, -4, 5); if (f >= 4) reasons.push('한국 리그 선호'); else if (f <= -4) reasons.push('해외 진출에 대한 미련'); }
  if (p.trip?.go && !p.trip.back && !isNative(p)) {
    if (p.trip.go === 'home' && !overseas) { score += 8; reasons.push('국내 복귀 의지'); } else if (p.trip.go === 'stay' && overseas) { score += 8; reasons.push('해외에서 더 뛰고 싶은 마음'); } else score -= 4;
  }
  if (wantYears > 1 && o.years < wantYears) { score -= (wantYears - o.years) * 6; reasons.push('짧은 계약 기간'); }
  if (wantYears > 1 && o.years >= wantYears) { score += 3; reasons.push('안정적인 계약 기간'); }
  if (wantYears === 1 && o.years >= 2 && (n.kind === '연봉' || n.kind === '입단')) { score += 3; reasons.push('안정적인 계약 기간'); }
  for (const x of clubNeeds(s, p, n, o)) {
    score += NEED_SCORE(x);
    if (x.ok) reasons.push(`원하던 조건: ${NEEDS[x.k].name}`); else if (x.ok === false && x.must) reasons.unshift(`필수 조건 미충족: ${NEEDS[x.k].name}`);
  }
  if (o.opt || o.out || o.role || o.start || o.honor || o.ring || o.post) { const m = optionMood(p, o); score += m.score; reasons.push(...m.reasons); }
  if ('warm' in o && o.warm) { score += 7; reasons.push('직접 둘러본 구단'); }
  score += (p.trust - 50) * 0.3;
  if (p.trust >= 70) reasons.push('에이전트에 대한 신뢰'); else if (p.trust < 40) reasons.push('에이전트에 대한 불신');
  if (n.deadline && s.date >= addDays(n.deadline, -10)) { score += s.date > n.deadline ? 22 : 8; reasons.push('마감 임박'); }
  if ((n.kind === 'FA' || n.kind === '입단') && Number(s.date.slice(5, 7)) >= 1 && Number(s.date.slice(5, 7)) < 11) { score += 12; reasons.push('소속팀을 빨리 찾고 싶어함'); }
  if (n.arb?.res === '조정 결정') { score += 30; reasons.push('조정 결정을 존중'); }
  const ok = score >= 40;
  return { ok, label: score >= 62 ? '매우 긍정적' : ok ? '수락 의사 있음' : score >= 28 ? '망설임' : '거부', reasons, fit: Math.round(clamp(score, 0, 100)) };
}

function applyContract(s: GameState, p: Player, kind: NegotiationKind, teamId: string, t: Terms & Pick<ClubOffer, 'trainee' | 'farm' | 'up' | 'prep' | 'invite'>, startYear: number) {
  const c: Contract = {
    type: t.trainee ? '육성' : kind === '연봉' && t.years > 1 ? '다년' : kind, teamId, salary: t.salary, startYear, endYear: startYear + t.years - 1, bonus: t.bonus, incentive: t.incentive, signedOn: s.date,
    ...(t.perf ? { perf: t.perf } : {}), ...(t.opt ? { opt: t.opt } : {}), ...(t.out ? { out: startYear + t.out - 1 } : {}), ...(t.role ? { role: true as const } : {}), ...(t.start ? { start: startYear + t.start - 1 } : {}), ...(t.honor ? { honor: t.honor } : {}), ...(t.ring ? { ring: t.ring } : {}), ...(t.post ? { post: true as const } : {}),
    // 육성선수는 재계약해도 정식 전환을 거쳐야 정식 선수가 된다
    ...(t.trainee || (kind === '연봉' && p.contract?.trainee) ? { trainee: true as const } : {}),
    ...(t.farm ? { farm: t.farm, low: t.salary, up: t.up, ...(t.prep && { prep: t.prep }), ...(t.invite && { invite: t.invite }) } : {}),
  };
  if (kind === '다년' && activeContract(s, p)) { p.nextContract = c; return; }
  if (p.fa || faEntry(s, p.id)) faSigned(s, p, kind, teamId, t);
  freshStart(p, teamId);
  if (leagueOf(teamId)) { if (p.status === '무소속') closeCase(s, p, '해외 잔류', `${josa(teamName(offerClub({ teamId, farm: t.farm })), '과/와')} 계약해 해외에서 계속 뜁니다.`); openTrip(s, p); }
  else if (landHome(s, p, teamId)?.k === 'posting' && kind === 'FA') c.type = t.years > 1 ? '다년' : '입단';
  delete p.fa;
  p.contract = c;
  if ((c.trainee || c.prep) && !p.draft && !p.entry) p.entry = { year: Number(s.date.slice(0, 4)), teamId, by: p.agencyId ?? '' };
  storyDeal(s, p, kind, teamId, totalOf(t));
  if (p.status === '아마추어' || p.status === '무소속') keepTeam(s, p);
  closeYouth(s, p); delete p.indie; delete p.retry; delete p.job; delete p.reco;
  if (kind === 'FA') { if (!leagueOf(teamId)) dealNudge(s, p, t.salary + t.bonus / Math.max(1, t.years), marketSalary(s, p)); p.hadFa = true; p.faService = 0; delete p.faDays; }
  if (t.farm) p.minor = { at: t.farm, ...(t.farm === 'JDL' && !t.prep ? { man: true as const } : {}), log: [{ d: s.date, t: `${josa(teamName(offerClub({ teamId, farm: t.farm })), '과/와')} 계약` }] }; else delete p.minor;
  if (leagueOf(teamId)) {
    const home = p.teamId ?? p.formerTeam; if (home) p.homeTeam = home;
    startAdapt(p, leagueOf(teamId)!.id); delete p.watch;
    p.overseas = teamId; p.teamId = null; p.nextContract = null; p.status = '해외'; p.squad = '2군';
    delete p.favorUntil; delete p.faMarket; delete p.formerTeam; delete p.releasedYear; delete p.school; delete p.early;
    return;
  }
  p.teamId = teamId; if (t.role) p.favorUntil = `${startYear}-06-30`;
  if (p.status !== '프로') { p.status = '프로'; p.squad = '2군'; }
  delete p.faMarket; delete p.formerTeam; delete p.releasedYear; delete p.school; delete p.early;
}

/** 구단이 우리 소속이 아닌 선수를 육성선수로 데려간다. 계약은 1년이다 */
export function signTrainee(s: GameState, p: Player, teamId: string, startYear: number) {
  applyContract(s, p, '입단', teamId, { salary: MIN_SALARY, years: 1, bonus: 0, incentive: 0, trainee: true }, startYear);
}

const big0 = (k: NegotiationKind) => k === 'FA' || k === '다년';
/** plan은 최종 승인 전에 고른 세부 옵션. 규정에 맞지 않는 옵션은 반영되지 않는다 */
export function signDeal(s: GameState, negId: string, teamId: string, plan?: Plan): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId);
  const base = n?.offers.find((x) => x.teamId === teamId);
  if (!n || !base || n.status !== '진행') return { ok: false, msg: '이미 끝난 협상입니다.' };
  const p = s.players[n.playerId], barred = leagueOf(teamId) ? null : signBlock(s, p, teamId);
  if (barred) return { ok: false, msg: `지금은 이 구단과 계약할 수 없습니다. (${barred})` };
  const o = !leagueOf(teamId) && capped(p) ? { ...base, salary: MIN_SALARY, years: 1, bonus: 0, incentive: 0 } : { ...withPlan(n, base, plan), ...(!leagueOf(teamId) && tripOf(s, p)?.k === 'posting' ? { bonus: 0 } : {}) };
  if (p.agencyId !== 'me' || !p.agent) return { ok: false, msg: '더 이상 소속 선수가 아닙니다.' };
  if (overBudget(s, n, p, o)) return { ok: false, msg: `${josa(teamName(teamId), '이/가')} 그사이 다른 선수와 계약해 이 금액을 감당할 수 없습니다. 지금 쓸 수 있는 금액은 한 해 ${won(clubLimit(s, p, teamId))}입니다. 하루가 지나면 구단이 조건을 다시 정합니다.` };
  const c = consent(s, n, o);
  if (!c.ok) {
    addTrust(p, -1.5);
    n.log.unshift({ date: s.date, text: `${josa(p.name, '이/가')} 서명을 거부했습니다. (${c.reasons[0]})` });
    return { ok: false, msg: `${josa(p.name, '이/가')} 이 조건에 동의하지 않았습니다: ${c.reasons.join(', ')}` };
  }
  const back = p.status === '무소속' && !p.faMarket && p.career.length > 0, from0 = p.overseas, from1 = p.formerTeam;
  const school = p.status === '아마추어' ? p.school?.name : undefined, L = leagueOf(teamId), from = p.teamId, met = clubNeeds(s, p, n, o), trust0 = p.trust, rep0 = s.agency.reputation, best0 = s.legacy.deals?.[0]?.v ?? 0, nth = s.legacy.deals?.length ?? 0;
  const trip = tripOf(s, p), again = !!trip && !!L && p.status === '무소속';
  const dev = !!o.trainee || !!o.prep || (n.kind === '연봉' && !!p.contract?.trainee);
  applyContract(s, p, n.kind, teamId, o, n.startYear);
  n.status = '타결'; if (dev) n.dev = true; if (L) delete n.home;
  const word = negoName(n); if (n.arb && !n.arb.res) n.arb.res = '상호 합의';
  // 한 선수의 계약은 하나뿐이다. 남은 구단과의 협상은 모두 끝난다
  const others = n.offers.filter((x) => x !== base).map((x) => clubName(x)); if (others.length) n.log.unshift({ date: s.date, text: `${others.join(', ')}에 협상 종료를 알렸습니다.` });
  for (const x of s.negotiations) if (x !== n && x.playerId === p.id && x.status === '진행') { x.status = '종료'; x.log.unshift({ date: s.date, text: '다른 계약을 맺어 협상을 끝냈습니다.' }); s.inbox = s.inbox.filter((i) => i.negId !== x.id); }
  n.log.unshift({ date: s.date, text: `${josa(clubName(o), '과/와')} ${dev ? '육성선수 ' : ''}계약 체결` });
  for (const i of s.inbox) if (i.negId === n.id) file(s, i, '협상 종료');
  s.inbox = s.inbox.filter((i) => i.negId !== n.id);
  if (o.bonus) post(s, `bonus:${n.id}`, '계약금 수수료', feeOf(o.bonus, bonusFeeOf(p.agent)), `${p.name} ${n.kind} 계약금 ${won(o.bonus)}의 ${bonusFeeOf(p.agent)}%`, p.id);
  const ratio = annual(o) / wantOf(n, teamId, o.farm);
  addTrust(p, clamp((ratio - 0.92) * 60, -5, 10) + 2 + met.reduce((v, x) => v + (x.ok ? 1.5 : x.ok === false ? (x.must ? -4 : -1) : 0), 0));
  if (p.rel) {
    const r = p.rel, moved = !!from && from !== teamId || !!p.formerTeam && p.formerTeam !== teamId || n.kind === 'FA' && from !== teamId;
    r.deal = Math.round(clamp(r.deal * 0.4 + (58 + (ratio - 1) * 120) * 0.6, 0, 100) * 10) / 10;
    if (moved || n.kind === '신인' || n.kind === '입단') r.club = p.favTeams.includes(teamId) ? 68 : 58; else addClubSat(p, 4);
    delete r.exit;
    // 지난 약속을 지켰는지는 실제로 서명한 연봉으로 본다
    if (r.promise?.kind === 'raise' && n.kind !== '다년') { const kept = annual(o) >= r.promise.base * 1.1; delete r.promise; addTrust(p, kept ? 5 : -7); if (!kept) addNews(s, '선수', `${p.name}, 약속보다 적은 인상에 실망`, '다음 협상에서는 약속을 지켜야 신뢰를 되찾을 수 있다.', { playerId: p.id }); }
  }
  dealVow(s, p, ratio);
  addClubRel(s, teamId, 1.5, `${p.name} ${word} 계약 체결`); countDeal(s, teamId, 'ok'); delete p.pledge;
  remember(s, teamId, `${p.name} ${word} 계약`, 1.5);
  // 갈 곳 없던 선수에게 새 팀을 찾아 주면 깊은 신뢰를 얻는다
  if (back) { addTrust(p, 5); addReputation(s, 0.5); }
  const total = totalOf(o);
  recordDeal(s, p, o.trainee ? '육성' : n.kind, total, offerClub(o), o.years, o.farm ? total : fairTotal(s, p, n.kind, teamId, o.years));
  const rookies = n.kind === '신인' ? s.negotiations.filter((x) => x !== n && x.kind === '신인' && x.status === '타결' && x.startYear === n.startYear).length : 0;
  // 여러 해 연봉 계약은 해마다 맺던 계약을 한 번에 맺은 만큼 인정한다
  addReputation(s, clamp(Math.sqrt(n.kind === '연봉' ? total * o.years * 0.75 ** Math.min(1, o.years - 1) : total) / 140, 0.2, 7) * clamp(ratio, 0.6, 1.3) * rookieFade(rookies));
  gain(s, L ? 'global' : 'deal', L ? 6 : big0(n.kind) ? 5 : 3);
  const big = n.kind === 'FA' && total >= BIG_FA, moved = !again && goesAbroad(p, from0, teamId);
  if (n.kind === '신인' && p.draft) s.legacy.queue.push({ type: 'join', id: [p.id, teamId, o.bonus, p.draft.round, p.draft.pick].join('|') });
  // 뜻깊은 계약만 결과 화면으로 알린다. 입단식이 있는 신인 계약은 뺀다
  const scene = moved ? 'abroad' : big ? 'fa' : o.years >= 4 && total >= BIG_FA * 0.4 && teamId === from ? 'renew' : nth >= 5 && total > best0 && total >= BIG_FA * 0.2 && n.kind !== '신인' ? 'best' : null;
  if (scene) queueScene(s, scene, p.id, { team: offerClub(o), years: o.years, total, from: from ?? from1, fee: feeOf(o.bonus, bonusFeeOf(p.agent)), trust: p.trust - trust0, rep: s.agency.reputation - rep0, bonus: o.bonus, salary: o.salary });
  const text = dev && !L ? `연봉 ${won(o.salary)}` : n.kind === '연봉' && o.years < 2 ? `${n.startYear}시즌 연봉 ${won(o.salary)}` : n.kind === '신인' ? `계약금 ${won(o.bonus)}` : `${o.years}년 총액 ${won(total)}`;
  if (again) addNews(s, '선수', `${p.name}, 해외 잔류 결정`, `국내 복귀 대신 ${clubName(o)}에서 해외 도전을 이어간다.`, { playerId: p.id, mine: true, ev: 'overseas_arrival' });
  addNews(s, '계약', `${trip && !L ? '[국내 복귀] ' : big ? '[대형 FA] ' : ''}${p.name}, ${josa(clubName(o), '과/와')} ${dev ? `육성선수 계약${L ? `, ${text}` : ''}` : `${text}에 계약`}`, `${s.agency.name} ${s.agent.name} 에이전트가 협상을 맡았다. ${trip && !L ? `해외 생활을 마치고 국내 무대로 돌아온다. ${trip.k === 'direct' ? '규약에 따라 계약금 없이 첫해 최저 연봉을 받는다. ' : ''}` : ''}${dev && !L ? '육성선수 신분이라 정식 선수로 전환해야 1군 경기에 나설 수 있다. ' : ''}${L && school ? `${school} 졸업을 앞두고 국내 드래프트 대신 해외로 직행한다. ` : ''}${o.farm ? `${o.prep ? '육성선수' : '하부리그'} 계약이며, 1군에 오르면 있는 동안 연봉 ${won(o.up!)}을 받는다. 승격은 보장되지 않는다. ` : ''}${o.bonus ? `계약금 ${won(o.bonus)}, ` : ''}연봉 ${won(o.salary)}${incOf(o) ? `, 연간 인센티브 최대 ${won(incOf(o))}` : ''}.${o.opt || o.out || o.role || o.start || o.post ? ` ${optionText(o, n.startYear)} 조항이 있다.` : ''}${L?.posting && from && n.kind === '해외' ? ` ${josa(teamName(from), '은/는')} 포스팅 비용 ${won(postingFeeOf(L, o))}을 받는다.` : ''}`, { playerId: p.id, teamId, mine: true, ev: dealPic(n.kind, { abroad: !!L, big, moved: L ? teamId !== from0 : teamId !== (from ?? from1) }) });
  if (p.goal === '해외 진출' && L) hitGoal(s, p);
  if (p.goal === 'FA 대박' && n.kind === 'FA' && ratio >= 1.02 && !p.goalDone) { p.goalDone = true; addTrust(p, 10); addReputation(s, 2); }
  checkLegacy(s);
  const gm = gmOf(teamId, s);
  return { ok: true, msg: `${dev ? '육성선수 ' : ''}계약 체결: ${text}${gm ? ` ${gm.name} 단장: “${gmLine(teamId, 'sign', '', s)}”` : ''}` };
}

/** 열려야 할 협상을 자동으로 연다. 제안을 받아 두기만 하고 체결하지는 않는다. 새 제안이 오면 true */
export function openDue(s: GameState): boolean {
  let any = false;
  for (const p of clients(s)) {
    if (activeNeg(s, p.id)) continue;
    const a = availableKind(s, p);
    // 다년 계약은 원하는 때에 사용자가 직접 시작한다
    if (a && a.kind !== '다년' && createNegotiation(s, p, a.kind, a.startYear).offers.length) any = true;
  }
  return any;
}

/** 구단끼리의 경쟁. 뒤처진 구단이 예산 안에서 조건을 올리거나, 돈을 다 쓴 구단이 물러난다 */
function bidWar(s: GameState, n: Negotiation, p: Player) {
  const home = n.offers.filter((o) => !o.farm);
  if (home.length >= 2 && chance(s, n.kind === 'FA' ? 0.16 : 0.08)) {
    const top = Math.max(...home.map(annual));
    const o = home.filter((x) => !x.agreed && annual(x) < top && x.ceiling > annual(x) * 1.02).sort((a, b) => b.interest - a.interest)[0];
    if (o) {
      Object.assign(o, shape(n.kind, Math.min(o.ceiling, annual(o) * range(s, 1.03, 1.1)), o.years, o.bonus / Math.max(1, o.bonus + o.salary * o.years), o.incentive, leagueOf(o.teamId)?.min));
      if (o.expires < addDays(s.date, 10)) o.expires = addDays(s.date, 10);
      const text = `${josa(clubName(o), '이/가')} 경쟁에서 밀리지 않으려고 조건을 올렸습니다. (연평균 ${won(annual(o))})`;
      n.log.unshift({ date: s.date, text });
      addNews(s, '계약', `${clubName(o)}, ${p.name} 제안 상향`, `${o.years}년, 연평균 ${won(annual(o))}. 경쟁 구단은 ${home.length - 1}곳이다.`, { playerId: p.id, ...(leagueOf(o.teamId) ? {} : { teamId: o.teamId }), ev: 'phone_negotiation' });
    }
  }
}
/** 다른 계약으로 예산이 줄어든 구단은 제안을 낮추거나 거둬들인다 */
function trimOffers(s: GameState, n: Negotiation, p: Player) {
  for (const o of [...n.offers]) {
    const bar = leagueOf(o.teamId) ? null : signBlock(s, p, o.teamId);
    if (bar && p.fa) { dropOffer(n, o.teamId); n.log.unshift({ date: s.date, text: `${josa(clubName(o), '이/가')} 제안을 거둬들였습니다. (${bar})` }); continue; }
    if (!overBudget(s, n, p, o)) continue;
    const limit = clubLimit(s, p, o.teamId), cost = yearCost(o);
    if (limit < cost * 0.7) { dropOffer(n, o.teamId); n.log.unshift({ date: s.date, text: `${josa(clubName(o), '이/가')} 다른 선수를 영입하며 예산을 다 써 제안을 거둬들였습니다.` }); continue; }
    const k = limit / cost; o.salary = Math.max(MIN_SALARY, tidy(o.salary * k)); o.bonus = Math.floor((o.bonus * k) / 100) * 100; o.ceiling = Math.min(o.ceiling, limit); o.agreed = false;
    n.log.unshift({ date: s.date, text: `${josa(clubName(o), '이/가')} 줄어든 예산에 맞춰 조건을 낮췄습니다. (연평균 ${won(annual(o))})` });
  }
}

/** 하루치 협상 시장 변화: 새 구단 참여, 제안 만료 */
export function updateNegotiations(s: GameState) {
  for (const n of s.negotiations) {
    if (n.status !== '진행') continue;
    const p = s.players[n.playerId];
    if (!p || p.agencyId !== 'me' || p.status === '은퇴') { n.status = '종료'; continue; }
    if (n.kind === '다년' && n.deadline && s.date > n.deadline) {
      n.status = '종료'; countDeal(s, p.teamId!, 'fail');
      n.log.unshift({ date: s.date, text: '구단이 다년 계약 논의를 중단했습니다.' }); queueScene(s, 'fail', p.id, { team: p.teamId });
      addNews(s, '계약', `${p.name}의 다년 계약 협상 결렬`, '기한 안에 합의하지 못했습니다. 시즌이 끝나면 원소속구단과 연봉 협상을 하고, 자격을 채웠다면 FA를 신청할 수 있습니다.', { playerId: p.id, ev: 'negotiation_failed' });
      continue;
    }
    if (n.kind === '해외' && n.deadline && s.date > n.deadline) {
      if (p.status === '아마추어') { endDirect(s, n); continue; }
      n.status = '종료';
      n.log.unshift({ date: s.date, text: '포스팅 협상 기한이 끝났습니다.' }); queueScene(s, 'fail', p.id, { team: p.teamId });
      addNews(s, '계약', `${p.name}, 해외 진출 무산`, `포스팅 기한 안에 계약하지 못해 ${teamName(p.teamId)}에 남는다.`, { playerId: p.id, ev: 'negotiation_failed' });
      continue;
    }
    if (n.talk?.hold && n.talk.hold <= s.date) resumeTalk(s, n, p);
    if (n.kind !== 'FA' && n.kind !== '입단' && n.kind !== '해외') continue;
    const gone = n.offers.filter((o) => o.expires < s.date);
    if (gone.length) {
      n.offers = n.offers.filter((o) => o.expires >= s.date);
      n.log.unshift({ date: s.date, text: `${gone.map((o) => clubName(o)).join(', ')}의 제안이 만료됐습니다.` });
    }
    if (n.kind === 'FA' && s.date.slice(5) === '02-01') {
      n.want = Math.round(n.want * 0.85); n.floor = Math.round(n.floor * 0.85);
      addNews(s, '계약', `${p.name}, 미계약 FA로 스프링캠프 맞아`, '아직 새 팀을 찾지 못했다. 구단들의 예산이 줄어 제안 금액이 낮아지지만 시즌 중에도 계약할 수 있다.', { playerId: p.id, ev: 'negotiation_failed' });
      addTrust(p, -2); addReputation(s, -0.4);
    }
    trimOffers(s, n, p); bidWar(s, n, p);
    const p0 = Number(s.date.slice(5, 7)) >= 11 || s.date.slice(5) < '02-15' ? 0.16 : 0.07;
    const abroad = n.offers.filter((o) => leagueOf(o.teamId)).length;
    // 하부리그 제안이 1군 제안의 자리를 막지 않는다
    if (n.offers.filter((o) => leagueOf(o.teamId) && !o.farm).length < overseasMax(n.kind) && chance(s, n.kind === '해외' || pioneer(p) ? 0.16 : 0.05)) {
      const rest = clubsFor(s, p, n.to).filter((c) => !n.offers.some((o) => o.teamId === c.id) && !n.no?.includes(c.id));
      const c = rest[Math.floor(rnd(s) * rest.length)];
      const o = c && overseasOffer(s, p, c.id, negoPower(s));
      if (o && (!o.farm || (abroad < overseasMax(n.kind, p) && majorFirst([...n.offers, o]).includes(o))) && (isNative(p) || chance(s, abroadOdds(o.interest)))) {
        n.offers.push(o);
        n.log.unshift({ date: s.date, text: `${josa(clubName(o), '이/가')} 새로 제안했습니다. (연평균 ${won(annual(o))})` });
        addNews(s, '계약', `${clubName(o)}, ${p.name} 영입 제안`, `연평균 ${won(annual(o))}, ${o.years}년.`, { playerId: p.id, ev: 'international_meeting' });
      }
    }
    if (n.kind === '해외') { if (isNative(p)) n.startYear = availableKind(s, p)?.startYear ?? n.startYear; continue; }
    if (n.offers.length - abroad < DOMESTIC_MAX && chance(s, p0)) {
      const rest = TEAMS.filter((t) => !n.offers.some((o) => o.teamId === t.id) && !n.no?.includes(t.id) && canSign(s, p, t.id));
      const t = rest[Math.floor(rnd(s) * rest.length)];
      let o = t ? makeOffer(s, p, n.kind, t.id, negoPower(s)) : null;
      // 오래 남은 선수에게는 최저 연봉 수준의 테스트 계약이 들어온다
      if (t && !o && ageOf(s, p) <= 36 && chance(s, 0.3)) {
        o = { teamId: t.id, interest: 30, salary: MIN_SALARY, years: 1, bonus: 0, incentive: 0, ceiling: Math.round(MIN_SALARY * 1.1), maxYears: 1, final: false, agreed: false, expires: addDays(s.date, 30) };
      }
      if (o) {
        n.offers.push(o);
        n.log.unshift({ date: s.date, text: `${josa(teamName(t.id), '이/가')} 새로 제안했습니다. (연평균 ${won(annual(o))})` });
        addNews(s, '계약', `${teamName(t.id)}, ${p.name} 영입 제안`, `연평균 ${won(annual(o))}, ${o.years}년. 제안은 ${fmtShort(o.expires)}까지 유효합니다.`, { playerId: p.id, teamId: t.id, ev: 'phone_negotiation' });
      }
    }
    n.startYear = availableKind(s, p)?.startYear ?? n.startYear;
  }
  for (const n of s.negotiations) notify(s, n);
  // 종료된 협상은 최근 60건만 보관
  let kept = 0;
  s.negotiations = s.negotiations.filter((n) => n.status === '진행' || ++kept <= 60);
}

/** NPC 선수의 계약 처리 */
export function npcSign(s: GameState, p: Player, kind: NegotiationKind, startYear: number): boolean {
  const rival = s.rivals.find((r) => r.id === p.agencyId);
  const power = rival ? 0.96 + rival.negotiation * 0.0011 : 0.95;
  const pool = kind === '연봉' ? [p.teamId!] : kind === '신인' ? [p.draft!.teamId] : TEAMS.map((t) => t.id).filter((t) => canSign(s, p, t) && !(kind === 'FA' && faEntry(s, p.id)?.no?.includes(t))), trip = tripOf(s, p);
  let best: ClubOffer | null = null, bv = -1;
  for (const t of pool) {
    const o = makeOffer(s, p, kind, t, power);
    if (!o) continue;
    const v = o.ceiling * (p.favTeams.includes(t) ? 1.08 : 1) * (p.formerTeam === t ? 1.05 : 1) * (pool.length > 1 ? clubPull(s, p, t) : 1) * (kind === 'FA' ? 1 + clubFit(s, p, t).score * 0.012 : 1);
    if (v > bv) { bv = v; best = o; }
  }
  if (!best) return false;
  const t = shape(kind, best.ceiling * range(s, 0.9, 1), best.years, kind === 'FA' && trip?.k !== 'posting' ? 0.35 : 0, 0);
  const from = p.formerTeam, shock = kind === 'FA' && faShock(s, p.id, best.teamId);
  applyContract(s, p, kind, best.teamId, t, startYear);
  addDeal(s, p.agencyId, totalOf(t), undefined, fairTotal(s, p, kind, best.teamId, t.years));
  if (trip) addNews(s, '계약', `[국내 복귀] ${p.name}, ${josa(clubName(best), '과/와')} ${kind === '신인' ? '신인 계약' : `${t.years}년 ${won(totalOf(t))}에 계약`}`, `해외 생활을 마치고 국내 무대로 돌아온다. ${trip.k === 'direct' ? '규약에 따라 계약금 없이 첫해 최저 연봉을 받는다.' : trip.k === 'posting' && !trip.free ? '보류권을 가진 원소속 구단으로 복귀했다.' : rival ? `${josa(rival.name, '이/가')} 협상을 맡았다.` : ''}`, { playerId: p.id, teamId: best.teamId, ev: 'contract_success' });
  else if (kind === 'FA') {
    addNews(s, '계약', `${totalOf(t) >= BIG_FA ? '[대형 FA] ' : shock && totalOf(t) >= BIG_FA * 0.2 ? '[깜짝 이적] ' : 'FA '}${p.name}, ${clubName(best)}${from === best.teamId ? ' 잔류' : '행'}`, `${t.years}년 총액 ${won(totalOf(t))}(계약금 ${won(t.bonus)}, 연봉 ${won(t.salary)}). ${shock ? '그동안 관심을 드러내지 않던 구단이 막판에 데려갔다. ' : ''}${rival ? `${josa(rival.name, '이/가')} 협상을 맡았다.` : ''}`, { playerId: p.id, teamId: best.teamId, ev: from === best.teamId ? 'contract_renewal' : totalOf(t) >= BIG_FA ? 'mega_deal' : 'fa_introduction' });
  }
  return true;
}

/** NPC 선수의 해외 이적. 포스팅, FA, 방출 뒤 새 출발 */
export function npcOverseas(s: GameState, p: Player, kind: '해외' | 'FA' | '입단'): boolean {
  const rival = s.rivals.find((r) => r.id === p.agencyId);
  const offers = clubsFor(s, p).map((c) => overseasOffer(s, p, c.id, rival ? 0.96 + rival.negotiation * 0.0011 : 0.95)).filter((o): o is ClubOffer => !!o && chance(s, abroadOdds(o.interest)));
  if (!offers.length) return false;
  const like = (o: ClubOffer) => o.ceiling * (1 + landFit(s, p, o.teamId) / 60), best = offers.reduce((a, b) => (like(b) > like(a) ? b : a));
  const t = best.farm ? best : shape('해외', best.ceiling * range(s, 0.9, 1), best.years, 0.12, 0, leagueOf(best.teamId)!.min);
  const from = teamName(p.teamId ?? p.formerTeam), school = p.status === '아마추어' ? p.school?.name : undefined;
  applyContract(s, p, kind, best.teamId, t, s.year + 1);
  addDeal(s, p.agencyId, totalOf(t), best.farm ? undefined : leagueOf(best.teamId)!.id, best.farm ? totalOf(t) : fairTotal(s, p, '해외', best.teamId, t.years));
  addNews(s, '계약', `${p.name}, ${clubName(best)}행`, `${school ? `${school} ` : p.teamId ?? p.formerTeam ? `${from} 출신 ` : ''}${p.pos}. ${best.farm ? '하부리그 계약, ' : ''}${t.years}년 총액 ${won(totalOf(t))}에 ${school ? '국내 드래프트를 거치지 않고 해외로 직행한다' : kind === '해외' ? '포스팅으로 해외에 진출한다' : kind === 'FA' ? 'FA 자격으로 해외에 진출한다' : '해외에서 새 기회를 찾는다'}.`, { playerId: p.id, ev: 'overseas_departure' });
  return true;
}
