/** 경쟁 에이전시의 독립 활동. 새 게임은 30곳으로 시작하고, 해마다 문을 닫거나 새로 생긴다. */
import type { AgencySpecialty, AgencyStyle, Feats, GameState, Player, RivalAgency } from './types';
import { AGENCY_NAMES, agencyName, RENAMED } from './data/names';
import { LOGO_OF, SPARE_LOGOS } from './data/logos';
import { DIFF, FEE_MAX, FEE_MIN } from './data/config';
import { addNews, ageOf, chance, clamp, clients, gauss, hash01, int, isPitcher, josa, nextId, pick, range, rnd, shuffle } from './util';
import { agencyDemand } from './value';
import { feeOf, isPaid } from './finance';
import { rivalSign } from './recruiting';
import { emptyFeats, fresh, LEAGUE_W, partsOf, scoreOf, type Parts } from './feats';
import { GRADES, skillOf } from './legacy';
import { AREA } from './world';
import { REGIONS } from './founding';
import { newBase, prizePull } from './gala';

const SPEC: AgencySpecialty[] = ['투수', '야수', '유망주', '베테랑', '스타', '종합'];
const STYLE: AgencyStyle[] = ['공격적', '안정적', '관계 중시', '실리형'];

export const RIVALS = 30;
export function makeRivals(s: GameState): RivalAgency[] {
  return AGENCY_NAMES.slice(0, RIVALS).map((name, i) => {
    const reputation = Math.round(clamp(82 - i * 2.6 + gauss(s, 0, 4), 4, 90) * 10) / 10;
    return {
      id: nextId(s, 'r'), name, reputation, prevReputation: reputation, cash: Math.round(4000 + Math.pow(reputation, 2) * range(s, 8, 16)),
      specialty: pick(s, SPEC), negotiation: Math.round(clamp(reputation * 0.7 + gauss(s, 22, 10), 15, 98)), style: pick(s, STYLE),
    } as RivalAgency;
  });
}

/** 본사, 로고, 발굴 능력이 없는 회사에 채운다. 회사 id로 정하므로 난수를 쓰지 않고, 여러 번 불러도 같다 */
export function fillRivals(s: GameState) {
  const used = new Set([s.agency.logo, ...s.rivals.map((r) => r.logo)]), year = Number(s.startDate.slice(0, 4));
  for (const r of s.rivals) {
    const h = (k: string) => hash01(r.id + r.name + k);
    r.region ??= REGIONS[Math.floor(Math.pow(h('region'), 1.6) * REGIONS.length)].id;
    r.scouting ??= Math.round(clamp(r.reputation * 0.5 + 10 + h('scout') * 38 + (r.specialty === '유망주' ? 14 : 0), 12, 97));
    r.founded ??= year - 2 - Math.floor(h('founded') * 26);
    r.moves ??= [];
    if (!r.logo) { const at = Math.floor(h('logo') * SPARE_LOGOS.length); r.logo = [LOGO_OF[r.name], ...SPARE_LOGOS.slice(at), ...SPARE_LOGOS.slice(0, at)].find((x) => x && !used.has(x)) ?? 'm5'; used.add(r.logo); }
  }
}
export function noteMove(s: GameState, id: string, t: string) {
  const r = s.rivals.find((x) => x.id === id);
  if (r && s.date > s.startDate) r.moves = [{ d: s.date, t }, ...(r.moves ?? [])].slice(0, 8);
}
export const sizeOf = (n: number) => (n >= 26 ? '대형' : n >= 15 ? '중견' : n >= 7 ? '중소' : '소형');

/** 이전 저장의 경쟁사 이름과 지난 뉴스를 새 이름으로 바꾼다. id는 그대로라 소속 선수와 기록은 변하지 않는다 */
export function renameAgencies(s: GameState) {
  const all = [...s.rivals, ...(s.world?.agencies ?? [])], me = s.agency.name;
  const done = all.filter((a) => RENAMED[a.name] && a.name !== me && RENAMED[a.name] !== me).map((a) => { const old = a.name; a.name = RENAMED[old]; return old; });
  if (!done.length) return;
  const re = new RegExp(`(${done.join('|')})(과|와|이|가|을|를|은|는)?(?=[\\s,.]|\\(|$)`, 'g'), pair: Record<string, string> = { 과: '과/와', 와: '과/와', 이: '이/가', 가: '이/가', 을: '을/를', 를: '을/를', 은: '은/는', 는: '은/는' };
  const fix = (t: string) => t.replace(re, (_m, n: string, j?: string) => (j ? josa(RENAMED[n], pair[j]) : RENAMED[n]));
  for (const n of s.news) if (n.category === '업계' || n.category === '계약') { n.title = fix(n.title); n.body = fix(n.body); }
}

export const fits = (s: GameState, r: RivalAgency, p: Player) => {
  switch (r.specialty) {
    case '투수': return isPitcher(p);
    case '야수': return !isPitcher(p);
    case '유망주': return ageOf(s, p) <= 23;
    case '베테랑': return ageOf(s, p) >= 30;
    case '스타': return p.fame >= 50;
    default: return true;
  }
};

/** 영입 전략. 전문 분야에서 정하고, 투수·야수 전문 회사는 회사마다 국내나 해외에 힘을 쏟는다 */
export type Aim = '스타 선수' | '신인 발굴' | '해외 진출' | '베테랑 관리' | '국내 계약' | '종합 관리';
export const aimOf = (r: RivalAgency): Aim => (r.specialty === '스타' ? '스타 선수' : r.specialty === '유망주' ? '신인 발굴' : r.specialty === '베테랑' ? '베테랑 관리' : r.specialty === '종합' ? '종합 관리' : hash01(r.id + 'aim') < 0.45 ? '해외 진출' : '국내 계약');
/** 선수의 목표와 회사의 전략이 맞는 정도 0~5 */
export const aimFit = (s: GameState, r: RivalAgency, p: Player) => { const a = aimOf(r); return a === '해외 진출' ? (p.goal === '해외 진출' ? 5 : 0) : a === '국내 계약' ? (p.goal === '해외 진출' ? 0 : p.status === '프로' ? 3 : 1) : a === '종합 관리' ? 2 : fits(s, r, p) ? 3 : 0; };
/** 소속 선수가 많은 구단. 그 구단과 자주 만난다 */
export function clubNet(s: GameState, id: string): [string, number][] {
  const m = new Map<string, number>();
  for (const p of Object.values(s.players)) if (p.agencyId === id && p.status === '프로' && p.teamId) m.set(p.teamId, (m.get(p.teamId) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3);
}
export const VERSUS = ['회사 명성', '제시한 조건', '선수 관리', '선수와의 관계', '해외 지원', '목표 적합성'] as const;
/** 한 선수를 두고 우리와 경쟁사를 항목마다 0~100점으로 견준다. 명성만 높다고 이기지 않는다 */
export function versus(s: GameState, p: Player, r: RivalAgency, myFee: number, fee: number): { me: number[]; them: number[] } {
  const mine = clients(s), cost = (v: number) => clamp(100 - (v - FEE_MIN) * 13, 0, 100), abroad = s.legacy.ids.abroad.length, part = s.partners?.length ?? 0;
  const me = [s.agency.reputation, cost(myFee), mine.length ? mine.reduce((n, c) => n + c.trust, 0) / mine.length : 50, clamp(30 + (p.tie ?? 0) * 0.7, 0, 100), clamp(10 + abroad * 9 + part * 18, 0, 100), p.goal === '해외 진출' ? clamp(25 + abroad * 9 + part * 18, 0, 100) : ageOf(s, p) <= 23 ? clamp(45 + s.legacy.ids.debut.length * 4, 0, 90) : 60];
  const them = [r.reputation, cost(fee), clamp(48 + (r.style === '관계 중시' ? 18 : r.style === '실리형' ? -6 : 0) + r.negotiation * 0.12, 0, 100), clamp(30 + hash01(r.id + p.id) * 25 + (ageOf(s, p) <= 23 ? r.scouting * 0.2 : 0), 0, 100), clamp(10 + (r.feats?.abroad ?? 0) * 9 + (aimOf(r) === '해외 진출' ? 25 : 0), 0, 100), clamp(38 + aimFit(s, r, p) * 11, 0, 100)];
  return { me: me.map(Math.round), them: them.map(Math.round) };
}
const CUT: Record<AgencyStyle, number> = { 공격적: -0.8, 실리형: -0.3, 안정적: 0.1, '관계 중시': 0.2 };
/** 이 회사가 선수에게 부르는 수수료율 */
export const rivalFee = (s: GameState, r: RivalAgency, p: Player) =>
  clamp(Math.round((5 + hash01(p.id + 'fee') * 1.5 - (p.fame / 100) * 1.2 + r.reputation / 45 + CUT[r.style] - (p.priority === '낮은 수수료' ? 1.2 : 0) + hash01(r.id + p.id + s.year) - 0.5) * 2) / 2, FEE_MIN, FEE_MAX);
/** 선수가 느끼는 매력: 명성, 수수료, 협상력과 관리, 전문 분야, 성향 */
export function appeal(s: GameState, p: Player, r: RivalAgency, fee: number): number {
  const gap = r.reputation - agencyDemand(p);
  return clamp(gap * 0.3, -15, 9) - (fee - 5.5) * (p.priority === '낮은 수수료' ? 4.5 : 2.5) + r.negotiation * 0.05 + (fits(s, r, p) ? 5 : 0) + aimFit(s, r, p) * 0.6 + (p.priority === '에이전시 명성' ? r.reputation * 0.08 : 0)
    + (p.priority === '세심한 관리' && r.style === '관계 중시' ? 5 : 0) + (p.personality === '야심' ? r.reputation * 0.05 : 0) + (ageOf(s, p) <= 23 ? r.scouting * 0.05 : 0) + prizePull(s, r.id);
}

/** 선수에게 어울리는 에이전시를 고른다 */
export function matchRival(s: GameState, p: Player): RivalAgency | null {
  const demand = agencyDemand(p);
  let best: RivalAgency | null = null, bv = -1e9;
  for (const r of s.rivals) {
    if (r.reputation < demand - 18) continue;
    const gap = r.reputation - demand - 8;
    // 명성이 모자란 쪽은 크게, 남는 쪽은 조금만 불리하다
    const v = -Math.abs(gap) * (gap < 0 ? 0.5 : 0.16) + (fits(s, r, p) ? 9 : 0) + aimFit(s, r, p) + (r.style === '공격적' ? 5 : 0) + (p.status === '아마추어' ? ((r.scouting ?? 50) - 50) * 0.12 : 0) + rnd(s) * 26;
    if (v > bv) { bv = v; best = r; }
  }
  return best;
}

export function rivalsWeekly(s: GameState) {
  const free = Object.values(s.players).filter((p) => !p.agencyId && p.status !== '은퇴' && p.nationality === '대한민국' && !p.promised && (p.status !== '아마추어' || p.pot >= 66));
  const n = Math.round(range(s, 1.5, 4.5) * DIFF[s.difficulty].rivals);
  for (const p of shuffle(s, free).sort((a, b) => b.ovr + b.fame + range(s, 0, 40) - (a.ovr + a.fame + range(s, 0, 40))).slice(0, n)) {
    const r = matchRival(s, p);
    if (!r) continue;
    rivalSign(s, p, r.id);
    if (p.shortlist || p.ovr >= 74) addNews(s, '업계', `${p.name}, ${josa(r.name, '과/와')} 계약`, p.shortlist ? '관심 선수로 등록했던 선수입니다.' : `${josa(r.name, '이/가')} 새 고객을 확보했다.`, { playerId: p.id, mine: !!p.shortlist });
  }
}

/** 하루치 계약 만료·경쟁 입찰 처리 */
export function rivalsDaily(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.rivalBid && p.agencyId !== 'me' && p.rivalBid.date < s.date) {
      const r = s.rivals.find((x) => x.id === p.rivalBid!.agencyId);
      if (!r) delete p.rivalBid; else {
        rivalSign(s, p, r.id, p.rivalBid.fee);
        addNews(s, '업계', `${p.name}, ${r.name} 선택`, '우리가 추가 제안을 하지 않아 경쟁 에이전시와 계약했다.', { playerId: p.id, mine: true });
      }
    }
    if (p.agencyId && p.agencyId !== 'me' && p.agent && p.agent.end <= s.date) {
      if (chance(s, 0.35 + p.trust / 200)) rivalSign(s, p, p.agencyId, p.agent.fee);
      else { const b = s.rivals.find((r) => r.id === p.agencyId)?.base; if (b) b.lost++; p.agencyId = null; p.agent = null; delete p.joined; }
    }
  }
}

export function rivalsMonthly(s: GameState) {
  const m = Number(s.date.slice(5, 7));
  const income: Record<string, number> = {}, count: Record<string, number> = {};
  for (const p of Object.values(s.players)) {
    if (!p.agencyId || p.agencyId === 'me' || p.status === '은퇴') continue;
    count[p.agencyId] = (count[p.agencyId] ?? 0) + 1;
    if (m >= 2 && m <= 11 && p.agent && isPaid(s, p)) income[p.agencyId] = (income[p.agencyId] ?? 0) + feeOf(p.contract!.salary, p.agent.fee) / 10;
    p.trust = clamp(p.trust + Math.round(gauss(s, 0, 2.5)), 10, 95);
  }
  for (const r of s.rivals) {
    r.cash = Math.round(r.cash + (income[r.id] ?? 0) * 1.6 - (60 + r.reputation * 4) - (count[r.id] ?? 0) * 6);
    if (r.cash < 0) {
      r.trouble = (r.trouble ?? 0) + 1;
      r.reputation = clamp(r.reputation - 1.5, 2, 98); r.cash = Math.round(range(s, 300, 1200)); }
  }
}

export interface RankRow { id: string; name: string; area: string; reputation: number; specialty: string; style: string; n: number; pay: number; feats: Feats; parts: Parts; score: number; world: number; domestic: number }
/** 국내와 해외 회사의 현재 순위. 모두 같은 식으로 계산한 종합 점수 순서다. */
export function worldRanking(s: GameState): RankRow[] {
  const stat: Record<string, { n: number; pay: number; skill: number }> = {};
  const add = (id: string, pay: number, skill: number) => { const x = (stat[id] ??= { n: 0, pay: 0, skill: 0 }); x.n++; x.pay += pay; x.skill += skill; };
  for (const p of Object.values(s.players)) if (p.agencyId && p.agencyId !== 'overseas' && p.status !== '은퇴') add(p.agencyId, p.contract && (p.status === '프로' || p.status === '해외') ? p.contract.salary : 0, skillOf(p));
  for (const x of s.world.stars) add(x.agencyId, x.salary, Math.max(0, x.ovr - 55) * LEAGUE_W[x.league]);
  const rows = [
    { id: 'me', name: s.agency.name, area: '국내', reputation: s.agency.reputation, specialty: '-', style: '-', feats: s.legacy.feats, worn: s.legacy.worn, w: 1 },
    ...s.rivals.map((r) => ({ ...r, area: '국내', feats: r.feats ?? emptyFeats(), w: 1 })),
    ...s.world.agencies.map((a) => ({ ...a, area: AREA[a.league], specialty: '스타', style: '-', w: LEAGUE_W[a.league] })),
  ].map(({ id, name, area, reputation, specialty, style, feats, worn, w }) => {
    const x = stat[id] ?? { n: 0, pay: 0, skill: 0 }, parts = partsOf(fresh(feats, worn), reputation, x.skill, w);
    return { id, name, area, reputation, specialty, style, feats, n: x.n, pay: x.pay, parts, score: scoreOf(parts), world: 0, domestic: 0 };
  }).sort((a, b) => b.score - a.score || (a.id === 'me' ? 1 : b.id === 'me' ? -1 : a.id < b.id ? -1 : 1));
  let home = 0;
  rows.forEach((r, i) => { r.world = i + 1; if (r.area === '국내') r.domestic = ++home; });
  return rows;
}
export const ranking = (s: GameState) => worldRanking(s).filter((r) => r.domestic).map((r) => ({ ...r, rank: r.domestic }));
export const myRank = (s: GameState) => worldRanking(s).find((r) => r.id === 'me')!.domestic;
/** 1월 1일: 지난 시즌의 순위를 확정한다 */
export function confirmRanks(s: GameState, year: number) {
  const rows = worldRanking(s), me = rows.find((r) => r.id === 'me')!, L = s.legacy, last = L.ranks.at(-1), d = last?.world ? last.domestic - me.domestic : 0;
  L.prev = Object.fromEntries(rows.map((r) => [r.id, [r.domestic, r.world]]));
  L.ranks.push({ year, domestic: me.domestic, world: me.world, score: Math.round(me.score * 10) / 10, grade: L.grade });
  addNews(s, '업계', `${year}시즌 에이전시 순위 확정`, `국내 1위 ${rows.find((r) => r.domestic === 1)!.name}, 세계 1위 ${rows[0].name}. 우리 회사는 국내 ${me.domestic}위, 세계 ${me.world}위(${GRADES[L.grade].name})${d ? `로 지난해보다 국내 순위가 ${Math.abs(d)}계단 ${d > 0 ? '올랐다' : '내려갔다'}` : ''}.`, { mine: true });
}

export function rivalsYearly(s: GameState) {
  const rows = ranking(s).filter((r) => r.id !== 'me');
  const avg = rows.reduce((n, r) => n + r.pay, 0) / rows.length || 1;
  for (const r of s.rivals) {
    const row = rows.find((x) => x.id === r.id)!;
    r.prevReputation = r.reputation;
    // 고객 규모에 맞는 명성으로 서서히 이동하며 매년 성장·쇠퇴한다
    const fair = clamp(18 + Math.sqrt(row.pay / avg) * 32, 5, 92);
    r.reputation = Math.round(clamp(r.reputation + (fair - r.reputation) * 0.2 + gauss(s, 0, 3.5), 2, 97) * 10) / 10;
    r.negotiation = Math.round(clamp(r.negotiation + gauss(s, 0, 3), 10, 99));
  }
  openAndClose(s, Object.fromEntries(rows.map((r) => [r.id, r.n])));
  const up = [...s.rivals].sort((a, b) => b.reputation - b.prevReputation - (a.reputation - a.prevReputation));
  const u = up[0], d = up[up.length - 1];
  addNews(s, '업계', `${u.name} 급성장, ${d.name} 하락세`, `지난해 업계 평가에서 ${u.name}의 명성이 ${(u.reputation - u.prevReputation).toFixed(1)} 올랐고, ${josa(d.name, '은/는')} ${(d.prevReputation - d.reputation).toFixed(1)} 떨어졌다. 우리 에이전시는 ${myRank(s)}위, 소속 선수 ${clients(s).length}명이다.`);
}

/** 자금난이 길었던 작은 회사는 문을 닫고, 빈자리에 새 회사가 생긴다. 우리 소속 선수는 영향을 받지 않는다 */
function openAndClose(s: GameState, count: Record<string, number>) {
  const weak = s.rivals.filter((r) => (r.trouble ?? 0) >= 3 && (count[r.id] ?? 0) <= 16 && r.reputation < 45).sort((a, b) => b.trouble! - a.trouble! || a.reputation - b.reputation).slice(0, s.rivals.length > RIVALS - 3 ? 2 : 0);
  for (const r of weak) {
    s.rivals = s.rivals.filter((x) => x !== r);
    let n = 0;
    for (const p of Object.values(s.players)) {
      if (p.agencyId === r.id) { p.agencyId = null; p.agent = null; n++; }
      if (p.rivalBid?.agencyId === r.id) delete p.rivalBid;
      if (p.rel?.suitor?.agencyId === r.id) delete p.rel.suitor;
      if (p.rel?.raid?.agencyId === r.id) delete p.rel.raid;
    }
    addNews(s, '업계', `${r.name} 폐업`, `자금난을 넘기지 못했다. 소속 선수 ${n}명이 새 에이전시를 찾는다.`);
  }
  // 고비를 넘긴 해가 지나면 한 번씩 잊는다
  for (const r of s.rivals) if (r.trouble && --r.trouble <= 0) delete r.trouble;
  if (s.rivals.length < RIVALS || (s.rivals.length < RIVALS + 4 && chance(s, 0.3))) {
    const taken = new Set([s.agency.name, ...s.rivals.map((r) => r.name), ...(s.world?.agencies ?? []).map((a) => a.name)]);
    const free = AGENCY_NAMES.filter((n) => !taken.has(n) && !s.done[`agency:${n}`]);
    let name = free.length ? pick(s, free) : agencyName(s, s.agency.name);
    while (taken.has(name)) name = agencyName(s, s.agency.name);
    s.done[`agency:${name}`] = true;
    const reputation = int(s, 12, 30);
    s.rivals.push({ id: nextId(s, 'r'), name, reputation, prevReputation: reputation, cash: int(s, 6000, 14000), specialty: pick(s, SPEC), negotiation: int(s, 25, 60), style: pick(s, STYLE), feats: emptyFeats(), base: newBase(emptyFeats()), founded: s.year } as RivalAgency);
    fillRivals(s);
    addNews(s, '업계', `${name} 설립`, `${s.rivals.at(-1)!.region}에 새 에이전시가 문을 열었다. 전문 분야는 ${s.rivals.at(-1)!.specialty}다.`);
  }
}
