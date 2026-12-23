/** 경쟁 에이전시 50곳의 독립 활동 */
import type { AgencySpecialty, AgencyStyle, Feats, GameState, Player, RivalAgency } from './types';
import { AGENCY_NAMES, RENAMED } from './data/names';
import { DIFF } from './data/config';
import { addNews, ageOf, chance, clamp, clients, gauss, isPitcher, josa, nextId, pick, range, rnd, shuffle } from './util';
import { agencyDemand } from './value';
import { feeOf, isPaid } from './finance';
import { rivalSign } from './recruiting';
import { emptyFeats, partsOf, scoreOf, type Parts } from './feats';
import { GRADES, skillOf } from './legacy';
import { AREA } from './world';

const SPEC: AgencySpecialty[] = ['투수', '야수', '유망주', '베테랑', '스타', '종합'];
const STYLE: AgencyStyle[] = ['공격적', '안정적', '관계 중시', '실리형'];

export function makeRivals(s: GameState): RivalAgency[] {
  return AGENCY_NAMES.map((name, i) => {
    const reputation = Math.round(clamp(82 - i * 1.55 + gauss(s, 0, 4), 4, 90) * 10) / 10;
    return {
      id: nextId(s, 'r'), name, reputation, prevReputation: reputation, cash: Math.round(4000 + Math.pow(reputation, 2) * range(s, 8, 16)),
      specialty: pick(s, SPEC), negotiation: Math.round(clamp(reputation * 0.7 + gauss(s, 22, 10), 15, 98)), style: pick(s, STYLE),
    } as RivalAgency;
  });
}

/** 이전 저장의 경쟁사 이름과 지난 뉴스를 새 이름으로 바꾼다. id는 그대로라 소속 선수와 기록은 변하지 않는다 */
export function renameAgencies(s: GameState) {
  const all = [...s.rivals, ...(s.world?.agencies ?? [])], me = s.agency.name;
  const done = all.filter((a) => RENAMED[a.name] && a.name !== me && RENAMED[a.name] !== me).map((a) => { const old = a.name; a.name = RENAMED[old]; return old; });
  if (!done.length) return;
  const re = new RegExp(`(${done.join('|')})(과|와|이|가|을|를|은|는)?(?=[\\s,.]|\\(|$)`, 'g'), pair: Record<string, string> = { 과: '과/와', 와: '과/와', 이: '이/가', 가: '이/가', 을: '을/를', 를: '을/를', 은: '은/는', 는: '은/는' };
  const fix = (t: string) => t.replace(re, (_m, n: string, j?: string) => (j ? josa(RENAMED[n], pair[j]) : RENAMED[n]));
  for (const n of s.news) if (n.category === '업계' || n.category === '계약') { n.title = fix(n.title); n.body = fix(n.body); }
}

const fits = (s: GameState, r: RivalAgency, p: Player) => {
  switch (r.specialty) {
    case '투수': return isPitcher(p);
    case '야수': return !isPitcher(p);
    case '유망주': return ageOf(s, p) <= 23;
    case '베테랑': return ageOf(s, p) >= 30;
    case '스타': return p.fame >= 50;
    default: return true;
  }
};

/** 선수에게 어울리는 에이전시를 고른다 */
export function matchRival(s: GameState, p: Player): RivalAgency | null {
  const demand = agencyDemand(p);
  let best: RivalAgency | null = null, bv = -1e9;
  for (const r of s.rivals) {
    if (r.reputation < demand - 18) continue;
    const gap = r.reputation - demand - 8;
    // 명성이 모자란 쪽은 크게, 남는 쪽은 조금만 불리하다
    const v = -Math.abs(gap) * (gap < 0 ? 0.5 : 0.16) + (fits(s, r, p) ? 9 : 0) + (r.style === '공격적' ? 5 : 0) + rnd(s) * 26;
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
      if (r) {
        rivalSign(s, p, r.id, p.rivalBid.fee);
        addNews(s, '업계', `${p.name}, ${r.name} 선택`, '우리가 추가 제안을 하지 않아 경쟁 에이전시와 계약했다.', { playerId: p.id, mine: true });
      }
    }
    if (p.agencyId && p.agencyId !== 'me' && p.agent && p.agent.end <= s.date) {
      if (chance(s, 0.35 + p.trust / 200)) rivalSign(s, p, p.agencyId, p.agent.fee);
      else { p.agencyId = null; p.agent = null; }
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
    if (r.cash < 0) { r.reputation = clamp(r.reputation - 1.5, 2, 98); r.cash = Math.round(range(s, 300, 1200)); }
  }
}

export interface RankRow { id: string; name: string; area: string; reputation: number; specialty: string; style: string; n: number; pay: number; feats: Feats; parts: Parts; score: number; world: number; domestic: number }
/** 국내 51곳과 해외 50곳의 현재 순위. 모두 같은 식으로 계산한 종합 점수 순서다. */
export function worldRanking(s: GameState): RankRow[] {
  const stat: Record<string, { n: number; pay: number; skill: number }> = {};
  const add = (id: string, pay: number, skill: number) => { const x = (stat[id] ??= { n: 0, pay: 0, skill: 0 }); x.n++; x.pay += pay; x.skill += skill; };
  for (const p of Object.values(s.players)) if (p.agencyId && p.agencyId !== 'overseas' && p.status !== '은퇴') add(p.agencyId, p.contract && (p.status === '프로' || p.status === '해외') ? p.contract.salary : 0, skillOf(p));
  for (const x of s.world.stars) add(x.agencyId, x.salary, Math.max(0, x.ovr - 55));
  const rows = [
    { id: 'me', name: s.agency.name, area: '국내', reputation: s.agency.reputation, specialty: '-', style: '-', feats: s.legacy.feats },
    ...s.rivals.map((r) => ({ ...r, area: '국내', feats: r.feats ?? emptyFeats() })),
    ...s.world.agencies.map((a) => ({ ...a, area: AREA[a.league], specialty: '스타', style: '-' })),
  ].map(({ id, name, area, reputation, specialty, style, feats }) => {
    const x = stat[id] ?? { n: 0, pay: 0, skill: 0 }, parts = partsOf(feats, reputation, x.skill);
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
  const rows = worldRanking(s), me = rows.find((r) => r.id === 'me')!, L = s.legacy;
  L.prev = Object.fromEntries(rows.map((r) => [r.id, [r.domestic, r.world]]));
  L.ranks.push({ year, domestic: me.domestic, world: me.world, score: Math.round(me.score * 10) / 10, grade: L.grade });
  addNews(s, '업계', `${year}시즌 에이전시 순위 확정`, `국내 1위 ${rows.find((r) => r.domestic === 1)!.name}, 세계 1위 ${rows[0].name}. 우리 회사는 국내 ${me.domestic}위, 세계 ${me.world}위(${GRADES[L.grade].name}).`, { mine: true });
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
  const up = [...s.rivals].sort((a, b) => b.reputation - b.prevReputation - (a.reputation - a.prevReputation));
  const u = up[0], d = up[up.length - 1];
  addNews(s, '업계', `${u.name} 급성장, ${d.name} 하락세`, `지난해 업계 평가에서 ${u.name}의 명성이 ${(u.reputation - u.prevReputation).toFixed(1)} 올랐고, ${josa(d.name, '은/는')} ${(d.prevReputation - d.reputation).toFixed(1)} 떨어졌다. 우리 에이전시는 ${myRank(s)}위, 소속 선수 ${clients(s).length}명이다.`);
}
