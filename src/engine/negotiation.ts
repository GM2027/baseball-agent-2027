/**
 * 구단과의 계약 협상. 세 단계로 끝난다: 조건 확인 → 협상 한 번(선택) → 최종 승인(signDeal).
 * 최종 승인은 사용자의 클릭으로만 호출된다. NPC 선수도 같은 구단 평가식을 사용한다. */
import type { ClubOffer, Contract, GameState, Negotiation, NegotiationKind, Player } from './types';
import { DIFF, MIN_SALARY } from './data/config';
import { TEAMS, teamName } from './data/teams';
import {
  addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, clients, fmtShort, josa, nextId, range, rnd, teamSkill, tidy, won,
} from './util';
import { faYears, marketSalary, targetSalary, valueOvr } from './value';
import { feeOf, post } from './finance';
import { effect, learn } from './founding';
import { leagueOf, OVERSEAS_CLUBS } from './data/overseas';
import { overseasOffer, POSTING_DAYS } from './overseas';
import { addDeal } from './feats';
import { checkLegacy, recordDeal } from './legacy';
import { addClubRel, addClubSat, clubRel } from './relations';
import { storyDeal } from './story';

/** 연평균 환산 금액. 인센티브는 달성 확률을 감안해 절반만 인정한다. */
export const annual = (o: { salary: number; years: number; bonus: number; incentive: number }) =>
  o.salary + o.bonus / Math.max(1, o.years) + o.incentive * 0.5;
export const totalOf = (o: { salary: number; years: number; bonus: number; incentive: number }) =>
  (o.salary + o.incentive) * o.years + o.bonus;

export const negoPower = (s: GameState) =>
  (1 + s.agency.reputation * 0.0006 + teamSkill(s) * 0.0008 + effect.nego(s)) * DIFF[s.difficulty].ceiling;

export const activeContract = (s: GameState, p: Player) =>
  !!p.contract && p.contract.startYear <= s.year && p.contract.endYear >= s.year;

/** 지금 이 선수에게 열 수 있는 협상 종류 */
export function availableKind(s: GameState, p: Player): { kind: NegotiationKind; startYear: number } | null {
  const md = s.date.slice(5);
  if (p.status === '은퇴' || p.status === '해외' || p.nationality !== '대한민국') return null;
  if (p.status === '아마추어') {
    return p.draft?.year === s.year && !p.contract ? { kind: '신인', startYear: s.year + 1 } : null;
  }
  if (p.status === '무소속') return { kind: p.faMarket ? 'FA' : '입단', startYear: md >= '08-01' ? s.year + 1 : s.year };
  if (p.nextContract || !p.contract || p.contract.startYear > s.year) return null;
  if (p.contract.endYear < s.year) return { kind: '연봉', startYear: s.year };
  if (p.contract.endYear === s.year && md >= '12-01') return { kind: '연봉', startYear: s.year + 1 };
  if (p.contract.endYear === s.year && md >= '02-01' && md < '11-01' && p.service >= 3 && !s.done[`ext:${p.id}:${s.year}`]) {
    return { kind: '다년', startYear: s.year + 1 };
  }
  return null;
}

export const activeNeg = (s: GameState, pid: string) => s.negotiations.find((n) => n.playerId === pid && n.status === '진행');

/* ---------- 구단 평가 ---------- */
export function payroll(s: GameState, teamId: string, year = s.year): number {
  let sum = 0;
  for (const p of Object.values(s.players)) {
    if (p.teamId !== teamId || p.status !== '프로' || p.nationality !== '대한민국') continue;
    const c = p.nextContract && p.nextContract.startYear <= year ? p.nextContract : p.contract;
    if (c) sum += c.salary + c.bonus / Math.max(1, c.endYear - c.startYear + 1);
  }
  return Math.round(sum);
}

export function clubInterest(s: GameState, p: Player, teamId: string): number {
  const v = valueOvr(p);
  const same = Object.values(s.players)
    .filter((x) => x.teamId === teamId && x.status === '프로' && x.pos === p.pos && x.id !== p.id && x.nationality === '대한민국')
    .map((x) => x.ovr).sort((a, b) => b - a);
  const starter = same[p.pos === 'SP' ? 2 : p.pos === 'RP' ? 3 : 0] ?? 50;
  const depth = same[p.pos === 'SP' ? 6 : p.pos === 'RP' ? 9 : 2] ?? 40;
  const age = ageOf(s, p);
  let i = 48 + (v - starter) * 3.2;
  if (v > depth) i = Math.max(i, 30 + (v - depth) * 1.2);
  if (age <= 25) i += clamp((p.pot - 60) * 0.9, 0, 22);
  if (age >= 35) i -= (age - 34) * 4;
  return Math.round(clamp(i, 0, 98));
}

/** 구단의 첫 제안이 예산 상한에서 차지하는 비율 */
export const FIRST_OFFER = [0.84, 0.94] as const;
const SLOT = [0, 25000, 13000, 9000, 7000, 5500, 4500, 3500, 3000];
export function rookieSlot(p: Player): number {
  const d = p.draft!;
  const base = d.round === 1 ? 42000 - d.pick * 2400 : SLOT[Math.min(8, d.round)] * (1.12 - d.pick * 0.024);
  return tidy(base * clamp(0.92 + (p.ovr - 42) * 0.012, 0.8, 1.25));
}

function shape(kind: NegotiationKind, ann: number, years: number, share: number, incentive: number, min = MIN_SALARY) {
  if (kind === '신인') return { salary: MIN_SALARY, years: 1, bonus: Math.max(0, tidy(ann - MIN_SALARY)), incentive: 0 };
  const inc = tidy(incentive);
  const net = Math.max(min, ann - inc * 0.5);
  if (kind === '연봉' || kind === '입단') return { salary: Math.max(MIN_SALARY, tidy(net)), years, bonus: 0, incentive: inc };
  const total = net * years;
  const salary = Math.max(min, tidy((total * (1 - share)) / years));
  return { salary, years, bonus: Math.max(0, tidy(total - salary * years)), incentive: inc };
}

/** 구단의 첫 제안. power는 에이전트의 협상력 */
export function makeOffer(s: GameState, p: Player, kind: NegotiationKind, teamId: string, power: number): ClubOffer | null {
  if (leagueOf(teamId)) return overseasOffer(s, p, teamId, power);
  let interest = clubInterest(s, p, teamId);
  let ceiling: number, maxYears = 1;
  if (kind === '연봉') {
    ceiling = targetSalary(s, p) * range(s, 0.98, 1.09);
    interest = Math.max(interest, 40);
  } else if (kind === '신인') {
    ceiling = MIN_SALARY + rookieSlot(p) * range(s, 0.98, 1.12);
    interest = clamp(100 - p.draft!.round * 6, 40, 96);
  } else {
    if (interest < 32) return null;
    const market = marketSalary(s, p);
    const room = s.teams[teamId].cap - payroll(s, teamId);
    const capF = room >= market ? 1 : room > market * 0.5 ? 0.88 : room > 0 ? 0.74 : 0.6;
    if (capF <= 0.6 && market > 8000 && kind !== '다년') return null;
    maxYears = kind === '입단' ? (interest >= 60 ? 2 : 1) : Math.max(1, faYears(s, p));
    const base = kind === '입단' ? 0.62 : kind === '다년' ? clamp(0.55 + p.service * 0.05, 0.6, 0.95) : 1;
    ceiling = market * base * (0.8 + interest / 260) * capF * range(s, 0.93, 1.09);
  }
  ceiling = Math.max(MIN_SALARY, ceiling * power * (p.agencyId === 'me' ? 1 + (clubRel(s, teamId) - 50) * 0.0007 : 1));
  const first = Math.max(MIN_SALARY, ceiling * range(s, ...FIRST_OFFER));
  const years = kind === '다년' ? Math.min(maxYears, 4) : kind === 'FA' ? Math.max(1, maxYears - (chance(s, 0.35) ? 1 : 0)) : 1;
  const terms = shape(kind, first, years, kind === 'FA' ? 0.35 : 0.2, 0);
  return {
    teamId, interest, ...terms, ceiling: Math.round(ceiling), maxYears,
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
  const n = createNegotiation(s, p, a.kind, a.startYear);
  if (n.kind === '다년' && !n.offers.length) {
    s.negotiations = s.negotiations.filter((x) => x !== n);
    return `${josa(teamName(p.teamId), '은/는')} 올해 다년 계약에 관심이 없습니다.`;
  }
  return n;
}

const DOMESTIC_MAX = 5;
/** FA는 국내 제안이 밀려나지 않도록 해외 제안 수를 따로 제한한다 */
const overseasMax = (kind: NegotiationKind) => (kind === '해외' ? 5 : kind === 'FA' ? 3 : 0);

/** 협상을 만들고 첫 제안을 받는다 */
export function createNegotiation(s: GameState, p: Player, kind: NegotiationKind, startYear: number): Negotiation {
  const pid = p.id;
  const power = negoPower(s);
  const pool = kind === '해외' ? [] : kind === '신인' ? [p.draft!.teamId] : kind === '연봉' || kind === '다년' ? [p.teamId!] : TEAMS.map((t) => t.id);
  const ask = (ids: string[], max: number) => ids.map((t) => makeOffer(s, p, kind, t, power))
    .filter((o): o is ClubOffer => !!o)
    // 시장이 열린 첫날부터 모든 구단이 제안하지는 않는다
    .filter((o) => ids.length === 1 || chance(s, 0.25 + o.interest / 160))
    .sort((x, y) => annual(y) - annual(x)).slice(0, max);
  const offers = ask(pool, DOMESTIC_MAX);
  if (overseasMax(kind)) offers.push(...ask(OVERSEAS_CLUBS.map((c) => c.id), overseasMax(kind)));
  const f = WANT_F[p.personality];
  const want = kind === '연봉' ? targetSalary(s, p) * f
    : kind === '신인' ? MIN_SALARY + rookieSlot(p) * f
      : kind === '입단' ? Math.max(MIN_SALARY, marketSalary(s, p) * 0.55)
        : kind === '다년' ? marketSalary(s, p) * clamp(0.55 + p.service * 0.05, 0.6, 0.95) * f
          : marketSalary(s, p) * f;
  const n: Negotiation = {
    id: nextId(s, 'g'), playerId: pid, kind, status: '진행', opened: s.date, startYear,
    deadline: kind === '연봉' ? `${startYear}-01-31` : kind === '신인' ? `${s.year}-10-31` : kind === '다년' ? addDays(s.date, 45) : kind === '해외' ? addDays(s.date, POSTING_DAYS) : null,
    want: Math.round(want), floor: Math.round(want * 0.85), wantYears: kind === 'FA' || kind === '다년' || kind === '해외' ? faYears(s, p) : 1,
    offers, log: [],
  };
  n.log.push({ date: s.date, text: offers.length ? `${offers.map((o) => teamName(o.teamId)).join(', ')}의 첫 제안을 받았습니다.` : '아직 제안한 구단이 없습니다. 날짜를 진행하면 관심 구단이 나타날 수 있습니다.' });
  s.negotiations.unshift(n);
  return n;
}

/** 이 구단에 기대하는 연평균 금액. 해외 구단에는 리그 시세만큼 더 기대한다. */
export const wantOf = (n: Negotiation, teamId: string) => {
  const L = leagueOf(teamId);
  return L ? Math.round(n.want * L.mult * 0.85) : n.want;
};

export interface Terms { salary: number; years: number; bonus: number; incentive: number }

/* ---------- 협상: 구단마다 한 번 ---------- */
export type Push = 'safe' | 'firm' | 'bold';
export const PUSH: Record<Push, { label: string; up: number }> = { safe: { label: '안정적으로', up: 0.06 }, firm: { label: '적극적으로', up: 0.12 }, bold: { label: '과감하게', up: 0.2 } };

/** 협상 강도별로 우리가 제시할 조건. 기간은 선수의 희망에 맞춰 자동으로 조정한다. */
export function pushTerms(n: Negotiation, o: ClubOffer, push: Push): Terms {
  const years = Math.min(o.maxYears, Math.max(o.years, n.wantYears));
  const share = o.bonus / Math.max(1, o.bonus + o.salary * o.years);
  return shape(n.kind, annual(o) * (1 + PUSH[push].up), years, share, o.incentive, leagueOf(o.teamId)?.min);
}
/** 구단이 받아들일 확률. 예산 상한에 가까울수록 낮아진다. */
export const pushOdds = (o: ClubOffer, t: Terms) => clamp(0.6 - (annual(t) / o.ceiling - 1) * 4, 0.05, 0.97);

/** 구단에 더 좋은 조건을 요구한다. 성공하면 그 조건이, 실패하면 처음 제안이 최종안이 된다. 계약은 체결되지 않는다. */
export function bargain(s: GameState, negId: string, teamId: string, push: Push): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId);
  const o = n?.offers.find((x) => x.teamId === teamId);
  if (!n || !o || n.status !== '진행') return { ok: false, msg: '이미 끝난 협상입니다.' };
  if (o.final) return { ok: false, msg: '이 구단과는 이미 협상을 마쳤습니다.' };
  if (!(push in PUSH)) return { ok: false, msg: '협상 방법을 다시 선택하세요.' };
  const t = pushTerms(n, o, push), win = chance(s, pushOdds(o, t)), club = josa(teamName(teamId), '이/가');
  learn(s, 'nego', 0.3);
  o.final = true;
  if (win) Object.assign(o, t, { agreed: true }); else { o.interest = clamp(o.interest - 5, 5, 100); addClubRel(s, teamId, push === 'bold' ? -2 : push === 'firm' ? -1 : -0.5); }
  const msg = win ? `${club} 우리 조건을 받아들였습니다. (연평균 ${won(annual(o))})` : `${club} 요구를 거절하고 처음 제안을 최종안으로 확정했습니다.`;
  n.log.unshift({ date: s.date, text: msg });
  return { ok: win, msg };
}
/** 마감을 넘긴 구단이 조건을 조금 올리고 다시 협상에 나선다 */
export function sweeten(s: GameState, n: Negotiation, o: ClubOffer) {
  const next = Math.min(o.ceiling, annual(o) * 1.06);
  if (next > annual(o)) Object.assign(o, shape(n.kind, next, o.years, 0, o.incentive, leagueOf(o.teamId)?.min));
  o.final = false; o.agreed = false;
  n.log.unshift({ date: s.date, text: `${josa(teamName(o.teamId), '이/가')} 새 조건을 제시했습니다. (연평균 ${won(annual(o))})` });
}

/** 선수의 동의 여부. 같은 상황이면 항상 같은 답이 나온다. */
export function consent(s: GameState, n: Negotiation, o: ClubOffer | Terms & { teamId: string }): { ok: boolean; label: string; reasons: string[] } {
  const p = s.players[n.playerId];
  const reasons: string[] = [];
  const ratio = annual(o) / wantOf(n, o.teamId);
  const overseas = !!leagueOf(o.teamId);
  const wantYears = overseas && 'maxYears' in o ? Math.min(n.wantYears, o.maxYears) : n.wantYears;
  let score = 50 + clamp((ratio - 1) * 180, -70, 40);
  reasons.push(ratio >= 1.05 ? '기대보다 좋은 금액' : ratio >= 0.95 ? '기대에 맞는 금액' : ratio >= 0.86 ? '기대보다 조금 낮은 금액' : '기대에 크게 못 미치는 금액');
  if (n.kind === 'FA' || n.kind === '입단') {
    if (p.favTeams.includes(o.teamId)) { score += 13; reasons.push('희망 구단'); }
    if (p.formerTeam === o.teamId && p.personality === '의리') { score += 9; reasons.push('원소속구단에 대한 애착'); }
  }
  if (p.rel && (n.kind === '다년' || n.kind === 'FA' || n.kind === '입단') && (p.teamId ?? p.formerTeam) === o.teamId) {
    score += (p.rel.club - 50) * 0.14;
    if (p.rel.club >= 65) reasons.push('현 구단에 대한 만족'); else if (p.rel.club < 35) reasons.push('현 구단에 대한 불만');
    if (p.rel.exit === o.teamId) { score -= 12; reasons.push('새 팀에서 뛰고 싶은 마음'); }
  }
  if (overseas) {
    if (p.personality === '야심') { score += 10; reasons.push('해외 도전 의지'); }
    if (p.personality === '의리') { score -= 8; reasons.push('국내 생활 선호'); }
  }
  if (wantYears > 1 && o.years < wantYears) { score -= (wantYears - o.years) * 6; reasons.push('짧은 계약 기간'); }
  if (wantYears > 1 && o.years >= wantYears) { score += 3; reasons.push('안정적인 계약 기간'); }
  score += (p.trust - 50) * 0.3;
  if (p.trust >= 70) reasons.push('에이전트에 대한 신뢰'); else if (p.trust < 40) reasons.push('에이전트에 대한 불신');
  if (n.deadline && s.date >= addDays(n.deadline, -10)) { score += s.date > n.deadline ? 22 : 8; reasons.push('마감 임박'); }
  if ((n.kind === 'FA' || n.kind === '입단') && Number(s.date.slice(5, 7)) >= 1 && Number(s.date.slice(5, 7)) < 11) { score += 12; reasons.push('소속팀을 빨리 찾고 싶어함'); }
  const ok = score >= 40;
  return { ok, label: score >= 62 ? '매우 긍정적' : ok ? '수락 의사 있음' : score >= 28 ? '망설임' : '거부', reasons };
}

function applyContract(s: GameState, p: Player, kind: NegotiationKind, teamId: string, t: Terms, startYear: number) {
  const c: Contract = {
    type: kind, teamId, salary: t.salary, startYear, endYear: startYear + t.years - 1, bonus: t.bonus, incentive: t.incentive, signedOn: s.date,
  };
  if (kind === '다년' && activeContract(s, p)) { p.nextContract = c; return; }
  p.contract = c;
  storyDeal(s, p, kind, teamId, totalOf(t));
  if (kind === 'FA') { p.hadFa = true; p.faService = 0; }
  if (leagueOf(teamId)) {
    p.homeTeam = p.teamId ?? p.formerTeam;
    p.overseas = teamId; p.teamId = null; p.nextContract = null; p.status = '해외'; p.squad = '2군';
    delete p.favorUntil; delete p.faMarket; delete p.formerTeam; delete p.releasedYear;
    return;
  }
  p.teamId = teamId;
  if (p.status !== '프로') { p.status = '프로'; p.squad = '2군'; }
  delete p.faMarket; delete p.formerTeam; delete p.releasedYear; delete p.school;
}

export function signDeal(s: GameState, negId: string, teamId: string): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId);
  const o = n?.offers.find((x) => x.teamId === teamId);
  if (!n || !o || n.status !== '진행') return { ok: false, msg: '이미 끝난 협상입니다.' };
  const p = s.players[n.playerId];
  if (p.agencyId !== 'me' || !p.agent) return { ok: false, msg: '더 이상 소속 선수가 아닙니다.' };
  const c = consent(s, n, o);
  if (!c.ok) {
    addTrust(p, -1.5);
    n.log.unshift({ date: s.date, text: `${josa(p.name, '이/가')} 서명을 거부했습니다. (${c.reasons[0]})` });
    return { ok: false, msg: `${josa(p.name, '이/가')} 이 조건에 동의하지 않았습니다: ${c.reasons.join(', ')}` };
  }
  const L = leagueOf(teamId), from = p.teamId;
  applyContract(s, p, n.kind, teamId, o, n.startYear);
  n.status = '타결';
  n.log.unshift({ date: s.date, text: `${josa(teamName(teamId), '과/와')} 계약 체결` });
  s.inbox = s.inbox.filter((i) => i.negId !== n.id);
  if (o.bonus) post(s, `bonus:${n.id}`, '계약금 수수료', feeOf(o.bonus, p.agent.fee), `${p.name} ${n.kind} 계약금 ${won(o.bonus)}의 ${p.agent.fee}%`, p.id);
  const ratio = annual(o) / wantOf(n, teamId);
  addTrust(p, clamp((ratio - 0.92) * 60, -5, 10) + 2);
  if (p.rel) {
    const r = p.rel, moved = !!from && from !== teamId || !!p.formerTeam && p.formerTeam !== teamId || n.kind === 'FA' && from !== teamId;
    r.deal = Math.round(clamp(r.deal * 0.4 + (58 + (ratio - 1) * 120) * 0.6, 0, 100) * 10) / 10;
    if (moved || n.kind === '신인' || n.kind === '입단') r.club = p.favTeams.includes(teamId) ? 68 : 58; else addClubSat(p, 4);
    delete r.exit;
    // 지난 약속을 지켰는지는 실제로 서명한 연봉으로 본다
    if (r.promise?.kind === 'raise' && n.kind !== '다년') { const kept = annual(o) >= r.promise.base * 1.1; delete r.promise; addTrust(p, kept ? 5 : -7); if (!kept) addNews(s, '선수', `${p.name}, 약속보다 적은 인상에 실망`, '다음 협상에서는 약속을 지켜야 신뢰를 되찾을 수 있다.', { playerId: p.id }); }
  }
  addClubRel(s, L ? null : teamId, 1.5);
  const total = totalOf(o);
  recordDeal(s, p, n.kind, total, teamId);
  addReputation(s, clamp(Math.sqrt(total) / 90, 0.2, 7) * clamp(ratio, 0.6, 1.3));
  const text = n.kind === '연봉' ? `${n.startYear}시즌 연봉 ${won(o.salary)}` : n.kind === '신인' ? `계약금 ${won(o.bonus)}` : `${o.years}년 총액 ${won(total)}`;
  learn(s, 'nego', 0.5);
  addNews(s, '계약', `${p.name}, ${josa(teamName(teamId), '과/와')} ${text}에 계약`, `${s.agency.name} ${s.agent.name} 에이전트가 협상을 맡았다. 계약금 ${won(o.bonus)}, 연봉 ${won(o.salary)}, 연간 인센티브 최대 ${won(o.incentive)}.${L && n.kind === '해외' ? ` ${josa(teamName(from), '은/는')} 포스팅 비용 ${won(tidy(total * L.postingFee))}을 받는다.` : ''}`, { playerId: p.id, teamId, mine: true });
  if (p.goal === 'FA 대박' && n.kind === 'FA' && ratio >= 1.02 && !p.goalDone) { p.goalDone = true; addTrust(p, 10); addReputation(s, 2); }
  checkLegacy(s);
  return { ok: true, msg: `계약 체결: ${text}` };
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

/** 하루치 협상 시장 변화: 새 구단 참여, 제안 만료 */
export function updateNegotiations(s: GameState) {
  for (const n of s.negotiations) {
    if (n.status !== '진행') continue;
    const p = s.players[n.playerId];
    if (!p || p.agencyId !== 'me' || p.status === '은퇴') { n.status = '종료'; continue; }
    if (n.kind === '다년' && n.deadline && s.date > n.deadline) {
      n.status = '종료';
      n.log.unshift({ date: s.date, text: '구단이 다년 계약 논의를 중단했습니다.' });
      addNews(s, '계약', `${p.name}의 다년 계약 협상 결렬`, '기한 안에 합의하지 못했습니다. 시즌이 끝난 뒤 연봉 협상 또는 FA로 이어집니다.', { playerId: p.id });
      continue;
    }
    if (n.kind === '해외' && n.deadline && s.date > n.deadline) {
      n.status = '종료';
      n.log.unshift({ date: s.date, text: '포스팅 협상 기한이 끝났습니다.' });
      addNews(s, '계약', `${p.name}, 해외 진출 무산`, `포스팅 기한 안에 계약하지 못해 ${teamName(p.teamId)}에 남는다.`, { playerId: p.id });
      continue;
    }
    if (n.kind !== 'FA' && n.kind !== '입단' && n.kind !== '해외') continue;
    const gone = n.offers.filter((o) => o.expires < s.date);
    if (gone.length) {
      n.offers = n.offers.filter((o) => o.expires >= s.date);
      n.log.unshift({ date: s.date, text: `${gone.map((o) => teamName(o.teamId)).join(', ')}의 제안이 만료됐습니다.` });
    }
    const p0 = Number(s.date.slice(5, 7)) >= 11 || s.date.slice(5) < '02-15' ? 0.16 : 0.07;
    const abroad = n.offers.filter((o) => leagueOf(o.teamId)).length;
    if (abroad < overseasMax(n.kind) && chance(s, n.kind === '해외' ? 0.16 : 0.05)) {
      const rest = OVERSEAS_CLUBS.filter((c) => !n.offers.some((o) => o.teamId === c.id));
      const c = rest[Math.floor(rnd(s) * rest.length)];
      const o = overseasOffer(s, p, c.id, negoPower(s));
      if (o) {
        n.offers.push(o);
        n.log.unshift({ date: s.date, text: `${josa(c.name, '이/가')} 새로 제안했습니다. (연평균 ${won(annual(o))})` });
        addNews(s, '계약', `${c.name}, ${p.name} 영입 제안`, `연평균 ${won(annual(o))}, ${o.years}년.`, { playerId: p.id });
      }
    }
    if (n.kind === '해외') continue;
    if (n.offers.length - abroad < DOMESTIC_MAX && chance(s, p0)) {
      const rest = TEAMS.filter((t) => !n.offers.some((o) => o.teamId === t.id));
      const t = rest[Math.floor(rnd(s) * rest.length)];
      let o = makeOffer(s, p, n.kind, t.id, negoPower(s));
      // 오래 남은 선수에게는 최저 연봉 수준의 테스트 계약이 들어온다
      if (!o && ageOf(s, p) <= 36 && chance(s, 0.3)) {
        o = { teamId: t.id, interest: 30, salary: MIN_SALARY, years: 1, bonus: 0, incentive: 0, ceiling: Math.round(MIN_SALARY * 1.1), maxYears: 1, final: false, agreed: false, expires: addDays(s.date, 30) };
      }
      if (o) {
        n.offers.push(o);
        n.log.unshift({ date: s.date, text: `${josa(teamName(t.id), '이/가')} 새로 제안했습니다. (연평균 ${won(annual(o))})` });
        addNews(s, '계약', `${teamName(t.id)}, ${p.name} 영입 제안`, `연평균 ${won(annual(o))}, ${o.years}년. 제안은 ${fmtShort(o.expires)}까지 유효합니다.`, { playerId: p.id, teamId: t.id });
      }
    }
    n.startYear = availableKind(s, p)?.startYear ?? n.startYear;
  }
  // 종료된 협상은 최근 60건만 보관
  let kept = 0;
  s.negotiations = s.negotiations.filter((n) => n.status === '진행' || ++kept <= 60);
}

/** NPC 선수의 계약 처리 */
export function npcSign(s: GameState, p: Player, kind: NegotiationKind, startYear: number): boolean {
  const rival = s.rivals.find((r) => r.id === p.agencyId);
  const power = rival ? 0.96 + rival.negotiation * 0.0011 : 0.95;
  const pool = kind === '연봉' ? [p.teamId!] : kind === '신인' ? [p.draft!.teamId] : TEAMS.map((t) => t.id);
  let best: ClubOffer | null = null, bv = -1;
  for (const t of pool) {
    const o = makeOffer(s, p, kind, t, power);
    if (!o) continue;
    const v = o.ceiling * (p.favTeams.includes(t) ? 1.08 : 1) * (p.formerTeam === t ? 1.05 : 1);
    if (v > bv) { bv = v; best = o; }
  }
  if (!best) return false;
  const t = shape(kind, best.ceiling * range(s, 0.9, 1), best.years, kind === 'FA' ? 0.35 : 0, 0);
  const from = p.formerTeam;
  applyContract(s, p, kind, best.teamId, t, startYear);
  addDeal(s, p.agencyId, totalOf(t));
  if (kind === 'FA') {
    addNews(s, '계약', `FA ${p.name}, ${teamName(best.teamId)}${from === best.teamId ? ' 잔류' : '행'}`, `${t.years}년 총액 ${won(totalOf(t))}. ${rival ? `${josa(rival.name, '이/가')} 협상을 맡았다.` : ''}`, { playerId: p.id, teamId: best.teamId });
  }
  return true;
}

/** NPC 선수의 해외 이적. posted면 포스팅, 아니면 FA */
export function npcOverseas(s: GameState, p: Player, posted: boolean): boolean {
  const rival = s.rivals.find((r) => r.id === p.agencyId);
  const offers = OVERSEAS_CLUBS.map((c) => overseasOffer(s, p, c.id, rival ? 0.96 + rival.negotiation * 0.0011 : 0.95)).filter((o): o is ClubOffer => !!o);
  if (!offers.length) return false;
  const best = offers.reduce((a, b) => (b.ceiling > a.ceiling ? b : a));
  const t = shape('해외', best.ceiling * range(s, 0.9, 1), best.years, 0.12, 0, leagueOf(best.teamId)!.min);
  const from = teamName(p.teamId ?? p.formerTeam);
  applyContract(s, p, posted ? '해외' : 'FA', best.teamId, t, s.year + 1);
  addDeal(s, p.agencyId, totalOf(t), leagueOf(best.teamId)!.id);
  addNews(s, '계약', `${p.name}, ${teamName(best.teamId)}행`, `${from} 출신 ${p.pos}. ${t.years}년 총액 ${won(totalOf(t))}에 ${posted ? '포스팅으로' : 'FA 자격으로'} 해외에 진출한다.`, { playerId: p.id });
  return true;
}
