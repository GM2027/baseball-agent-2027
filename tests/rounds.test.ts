/** v1.65: 여러 번 주고받는 협상, 협상 전술, 포스팅 리그 선택, 위임 진행 내역, 해외 선수 정보 */
import { describe, expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { annual, bargain, clubOdds, consent, createNegotiation, firstShare, pushList, pushTerms, ROUNDS, salaryTalk, talkTerms, wantOf } from '../src/engine/negotiation';
import { MOVES, moveBlock, movesFor, playMove } from '../src/engine/moves';
import { LEAGUES, leagueOf, postingFeeOf } from '../src/engine/data/overseas';
import { faSeasons, foreignBrief } from '../src/engine/brief';
import { isNative } from '../src/engine/foreign';
import { actWork, addWork, dailyWorks, DOING, waysFor, WAYS_MAX } from '../src/engine/work';
import { requestPosting } from '../src/engine/overseas';
import { addDays } from '../src/engine/util';
import type { ClubOffer, GameState, Move, Negotiation, Player } from '../src/engine/types';

const BASE = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 5 });
/** 한 세계를 복사하고 난수만 다르게 한다 */
const make = (seed = 5): GameState => { const s = structuredClone(BASE); s.rng = seed * 7919; s.year = 2028; s.date = '2028-11-20'; s.agency.ap = 50; s.legacy.grade = s.legacy.top = 4; return s; };
const free = (s: GameState, ovr = 72): Player => { const p = Object.values(s.players).find((x) => x.status === '프로' && x.nationality === '대한민국' && x.pos !== 'SP' && x.pos !== 'RP' && s.year - x.birthYear <= 29)!; Object.assign(p, { ovr, status: '무소속', faMarket: true, hadFa: true, teamId: null, contract: null, nextContract: null, agencyId: 'me', agent: { since: s.date, end: '2035-12-31', fee: 5 }, trust: 90, service: 8 }); return p; };
const offer = (teamId: string, over: Partial<ClubOffer> = {}): ClubOffer => ({ teamId, interest: 60, salary: 40000, years: 3, bonus: 0, incentive: 0, ceiling: 70000, maxYears: 4, final: false, agreed: false, expires: '2099-01-01', ...over });
const nego = (s: GameState, p: Player, offers: ClubOffer[]): Negotiation => { const n = createNegotiation(s, p, 'FA', 2029); n.offers = offers; if (!s.negotiations.includes(n)) s.negotiations.push(n); return n; };

describe('구단과의 줄다리기', () => {
  test('우리 선수의 첫 제안은 대부분 희망 금액보다 낮고, 관심이 큰 구단일수록 높게 부른다', () => {
    let under = 0, all = 0;
    for (let seed = 1; seed <= 6; seed++) { const s = make(seed), n = createNegotiation(s, free(s), 'FA', 2029); for (const o of n.offers.filter((x) => !x.farm)) { all++; if (annual(o) < wantOf(n, o.teamId)) under++; expect(annual(o)).toBeLessThanOrEqual(o.ceiling * 1.02); } }
    expect(all).toBeGreaterThan(5); expect(under / all).toBeGreaterThan(0.45);
    const a = make(3), b = make(3); expect(firstShare(b, 'open', 90)).toBeGreaterThan(firstShare(a, 'open', 45));
  });
  test('구단마다 세 번까지 요구하고, 거절돼도 조건이 내려가지 않으며, 예산을 넘지 않는다', () => {
    let twice = 0, up = 0, last = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const s = make(seed), p = free(s), n = nego(s, p, [offer('SD'), offer('DL', { salary: 30000 })]), o = n.offers[0]; let k = 0;
      while (!o.final && n.offers.includes(o) && k < 9) { const was = annual(o), r = bargain(s, n.id, 'SD', 'firm'); k++; if (!n.offers.includes(o)) break; if (r.ok) expect(annual(o)).toBeGreaterThan(was); else { expect(annual(o)).toBeGreaterThanOrEqual(was); if (annual(o) > was) up++; } expect(annual(o)).toBeLessThanOrEqual(o.ceiling * 1.25); }
      expect(k).toBeLessThanOrEqual(ROUNDS); if (k > 1) twice++; if (o.final) { last++; expect(bargain(s, n.id, 'SD', 'safe').ok).toBe(false); } expect(p.contract).toBeNull(); expect(n.status).toBe('진행');
    }
    expect(twice).toBeGreaterThan(8); expect(up).toBeGreaterThan(2); expect(last).toBeGreaterThan(8);
  });
  test('요구를 거듭할수록 받아들여지기 어렵고, 희망 금액 그대로는 제안이 못 미칠 때만 나온다', () => {
    const s = make(), n = nego(s, free(s), [offer('SD')]), o = n.offers[0], t = pushTerms(n, o, 'safe'), a = clubOdds(s, o, t); o.n = 2; expect(clubOdds(s, o, t)).toBeLessThan(a);
    n.want = 60000; o.n = 0; expect(pushList(n, o)).toContain('want'); expect(annual(pushTerms(n, o, 'want'))).toBeGreaterThan(57000); n.want = 30000; expect(pushList(n, o)).not.toContain('want');
  });
  test('연봉 협상의 다섯 가지 요구는 금액의 크기가 서로 다르다', () => {
    const s = make(), p = Object.values(s.players).find((x) => x.status === '프로' && x.contract && x.nationality === '대한민국')!, n = createNegotiation(s, p, '연봉', 2029); n.offers = [offer(p.teamId!, { salary: 20000, years: 1 })]; n.want = 30000; if (!s.negotiations.includes(n)) s.negotiations.push(n);
    p.agencyId = 'me'; const o = n.offers[0], v = (['small', 'mid', 'ask', 'high'] as const).map((m) => annual(talkTerms(n, o, m))); expect([...v].sort((a, b) => a - b)).toEqual(v); expect(new Set(v).size).toBe(4);
    const inc = talkTerms(n, o, 'inc'); expect(inc.salary).toBeLessThan(v[2]); expect(inc.incentive).toBeGreaterThan(0); salaryTalk(s, n.id, 'inc'); expect(n.status).toBe('진행'); expect(p.nextContract ?? null).toBeNull();
  });
});

describe('협상 전술', () => {
  test('구단마다 한 번씩만 쓰고, 어떤 전술도 계약을 체결하거나 예산을 넘기지 않는다', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 25; seed++) {
      const s = make(seed), p = free(s), n = nego(s, p, [offer('SD'), offer('DL', { salary: 30000 }), offer('JPL-TK', { ceiling: 90000 })]), o = n.offers[0], cash = s.agency.cash, list = movesFor(n, o, p); expect(list.length).toBe(Object.keys(MOVES).length);
      for (const k of list) {
        if (!n.offers.includes(o) || moveBlock(s, n, o, k)) continue;
        const ap = s.agency.ap, r = playMove(s, n.id, 'SD', k); seen.add(k + r.ok); expect(ap - s.agency.ap).toBe(MOVES[k].ap); expect(r.msg).not.toMatch(/undefined|NaN/);
        if (n.offers.includes(o)) { expect(o.did).toContain(k); expect(playMove(s, n.id, 'SD', k).ok).toBe(false); expect(o.lift ?? 0).toBeLessThanOrEqual(0.35); }
        for (const x of n.offers) expect(annual(x)).toBeLessThanOrEqual(x.ceiling * 1.02);
      }
      expect(p.contract).toBeNull(); expect(s.agency.cash).toBe(cash);
    }
    for (const k of Object.keys(MOVES) as Move[]) expect(seen.has(k + 'true'), k).toBe(true);
  });
  test('구단을 둘러본 선수는 그 구단에 마음을 더 연다', () => { const s = make(), n = nego(s, free(s), [offer('SD')]), o = n.offers[0]; n.want = 50000; const a = consent(s, n, o).fit; o.warm = true; expect(consent(s, n, o).fit).toBeGreaterThan(a); });
});

describe('포스팅', () => {
  test('비용은 미국은 구간마다, 일본은 한 비율로, 하부리그는 계약금에서 정해진다', () => {
    const L = LEAGUES.AMB, step = (25e6 * L.rate) / 10000, at = (m: number) => postingFeeOf(L, { salary: step * m, years: 1, bonus: 0 }) / step;
    expect(at(1)).toBeCloseTo(0.2, 3); expect(at(2)).toBeCloseTo(0.375, 3); expect(at(4)).toBeCloseTo(0.675, 3); expect(postingFeeOf(LEAGUES.JPL, { salary: 100000, years: 2, bonus: 0 })).toBe(200000 * LEAGUES.JPL.postingFee); expect(postingFeeOf(L, { salary: 4000, years: 1, bonus: 10000, farm: 'AAA' })).toBe(2500);
  });
  test('고른 리그의 구단만 제안하고, 우리 회사의 돈은 줄지 않는다', () => {
    let n = 0;
    for (const to of ['AMB', 'JPL'] as const) for (let seed = 1; seed <= 6; seed++) {
      const s = make(seed), p = Object.values(s.players).find((x) => x.status === '프로' && x.nationality === '대한민국' && x.contract && x.pos !== 'SP' && x.pos !== 'RP')!;
      Object.assign(p, { ovr: 86, agencyId: 'me', agent: { since: s.date, end: '2035-12-31', fee: 5 }, trust: 80, service: 8, military: '군필', injury: null, birthYear: 2000 }); p.contract!.endYear = 2030; p.rel = { ...(p.rel ?? {}), club: 90 } as Player['rel']; const cash = s.agency.cash, r = requestPosting(s, p.id, to), g = s.negotiations.find((x) => x.playerId === p.id && x.kind === '해외');
      if (r.ok && g) { n++; expect(g.to).toBe(to); for (const o of g.offers) expect(leagueOf(o.teamId)!.id).toBe(to); } expect(s.agency.cash).toBe(cash);
    }
    expect(n).toBeGreaterThan(0);
  });
});

test('전적으로 위임받은 일은 사이사이 한 일이 기록에 남는다', () => {
  let seen = 0;
  for (const id of ['raise', 'play', 'extend', 'interest', 'fee']) {
    const s = make(7), p = Object.values(s.players).find((x) => x.status === '프로' && x.contract)!; p.agencyId = 'me'; const w = addWork(s, p, id); if (!w) continue; const l = waysFor(s, w); expect(l.length).toBeLessThanOrEqual(WAYS_MAX); expect(l.length).toBeGreaterThanOrEqual(5);
    w.op = { way: 'g2', t: '' }; if (!waysFor(s, w).some((x) => x.id === 'g2')) continue; expect(actWork(s, w.id, 'go:g2').ok).toBe(true); for (let i = 0; i < 40 && w.ans; i++) { s.date = addDays(s.date, 1); dailyWorks(s); }
    const d = w.log.filter((x) => x.who === DOING); expect(d.length, id).toBeGreaterThanOrEqual(2); expect(new Set(d.map((x) => x.t)).size).toBe(d.length); for (const x of d) expect(x.t).not.toMatch(/undefined|NaN/); seen++;
  }
  expect(seen).toBeGreaterThan(0);
});

test('해외 현지 선수의 영입 정보: 리그마다 핵심 항목을 채우고 잠재력은 적지 않는다', () => {
  const s = make(), l = Object.values(s.players).filter((p) => p.status === '해외' && isNative(p)); expect(l.length).toBeGreaterThan(20);
  for (const k of ['AMB', 'JPL', 'TWL']) for (const p of l.filter((x) => leagueOf(x.overseas)?.id === k).slice(0, 12)) {
    const b = foreignBrief(s, p)!; expect(b.rows.length).toBeGreaterThanOrEqual(8); const t = JSON.stringify(b); expect(t).not.toMatch(/undefined|NaN|잠재력|POT/); const v = JSON.stringify(foreignBrief(s, { ...p, pot: 99 })); expect(v).toBe(t); expect(faSeasons(s, p) ?? 0).toBeGreaterThanOrEqual(0);
  }
  expect(foreignBrief(s, Object.values(s.players).find((p) => p.status === '프로')!)).toBeNull();
});
