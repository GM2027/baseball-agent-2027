/** v1.64: 해외 희망 금액, 계약 기간 선택, 새 옵션, 리그 우승 기록 */
import { describe, expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { annual, bargain, consent, createNegotiation, floorOf, pushTerms, signDeal, wantOf, yearsWanted } from '../src/engine/negotiation';
import { honorMet, payIncentives, termBlock, termYears, withPlan } from '../src/engine/options';
import { ensureRings } from '../src/engine/rings';
import { farmOffer } from '../src/engine/minors';
import { postingChance } from '../src/engine/overseas';
import { LEAGUES, OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { emptyBat } from '../src/engine/stats';
import { dealTotal, incOf } from '../src/engine/util';
import type { ClubOffer, GameState, Negotiation, Player } from '../src/engine/types';

const make = () => { const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 5 }); s.year = 2028; s.date = '2028-11-20'; return s; };
const free = (s: GameState, ovr: number): Player => { const p = Object.values(s.players).find((x) => x.status === '프로' && x.nationality === '대한민국' && x.pos !== 'SP' && x.pos !== 'RP' && s.year - x.birthYear <= 29)!; Object.assign(p, { ovr, status: '무소속', faMarket: true, hadFa: true, teamId: null, contract: null, nextContract: null, agencyId: 'me', agent: { since: s.date, end: '2035-12-31', fee: 5 }, trust: 90, service: 8 }); return p; };
const offer = (teamId: string, over: Partial<ClubOffer> = {}): ClubOffer => ({ teamId, interest: 60, salary: 50000, years: 2, bonus: 10000, incentive: 0, ceiling: 70000, maxYears: 4, final: false, agreed: false, expires: '2099-01-01', ...over });
const nego = (s: GameState, p: Player, offers: ClubOffer[]): Negotiation => { const n = createNegotiation(s, p, 'FA', 2029); n.offers = offers; if (!s.negotiations.includes(n)) s.negotiations.push(n); return n; };

describe('해외 희망 금액', () => {
  test('국내 FA 웃돈이 해외 희망 금액에 겹쳐 붙지 않는다', () => {
    const s = make(), p = free(s, 82), n = nego(s, p, []), L = LEAGUES.JPL;
    expect(n.os!.JPL).toBeLessThan(1);
    expect(wantOf(n, 'JPL-TK')).toBe(Math.round(n.want * L.mult * n.os!.JPL! * 1.1));
    expect(floorOf(n, 'JPL-TK')).toBeLessThan(wantOf(n, 'JPL-TK'));
    expect(wantOf(n, 'SD')).toBe(n.want); expect(floorOf(n, 'SD')).toBe(n.floor);
  });
  test('같은 리그의 1군 제안이 있으면 하부리그 계약을 덜 반긴다', () => {
    const s = make(), p = free(s, 77), low = offer('JPL-TK', { farm: 'JDL', salary: 6000, bonus: 0, years: 1, maxYears: 1 });
    const n = nego(s, p, [low]), alone = consent(s, n, low).fit; n.offers.push(offer('JPL-SP', { salary: wantOf(n, 'JPL-SP'), bonus: 0 }));
    const both = consent(s, n, low), top = consent(s, n, n.offers[1]);
    expect(both.fit).toBeLessThan(alone); expect(both.reasons.join()).toContain('1군 제안이 있음'); expect(top.fit).toBeGreaterThan(both.fit);
  });
  test('1군 기준에 가까운 선수는 하부리그 제안을 받지 않는다', () => {
    const s = make(), p = free(s, 78), got = (l: string) => OVERSEAS_CLUBS.filter((c) => c.league === l).flatMap((c) => farmOffer(s, p, c.id) ?? []).length;
    expect(got('JPL')).toBe(0); p.ovr = 84; expect(got('AMB')).toBe(0);
  });
});

describe('계약 기간과 옵션', () => {
  test('기간을 골라도 연평균은 그대로이고, 제안보다 길면 해마다 3%씩 낮아진다', () => {
    const s = make(), p = free(s, 80), o = offer('SD'), n = nego(s, p, [o]);
    expect(termYears(n, o)).toBe(o); expect(termYears(n, o, 9)).toBe(o);
    expect(annual(termYears(n, o, 1)) / annual(o)).toBeCloseTo(1, 2); expect(annual(termYears(n, o, 4)) / annual(o)).toBeCloseTo(0.94, 2);
    expect(termBlock(n, { ...o, maxYears: 1 })).toBeTruthy(); expect(termBlock(n, { ...o, farm: 'AAA' })).toBeTruthy();
    expect(yearsWanted(n, { teamId: 'JPL-TK', maxYears: 3 })).toBeLessThanOrEqual(3);
  });
  test('요구할 때 고른 기간이 그대로 이어진다', () => {
    const s = make(), p = free(s, 80), o = offer('SD'), n = nego(s, p, [o]);
    expect(pushTerms(n, termYears(n, o, 3), 'safe', true).years).toBe(3);
    bargain(s, n.id, 'SD', 'safe', 3); expect(n.offers.find((x) => x.teamId === 'SD')?.years ?? 3).toBe(3);
  });
  test('수상·우승 인센티브와 해외 진출 허용이 계약에 남고, 인센티브는 한 해에 한 번만 받는다', () => {
    const s = make(), p = free(s, 80), o = offer('SD'), n = nego(s, p, [o]); o.salary = Math.round(n.want * 1.5); o.bonus = 0; o.ceiling = o.salary * 2;
    const plan = { years: 3, honor: true, ring: true, post: true }, t = withPlan(n, o, plan);
    expect([t.years, t.honor! > 0, t.ring! > 0, t.post]).toEqual([3, true, true, true]); expect(annual(t)).toBeLessThan(annual(o)); expect(annual(t)).toBeGreaterThan(annual(o) * 0.9);
    expect(dealTotal(t, 3)).toBe((t.salary + t.honor! + t.ring!) * 3 + t.bonus);
    expect(signDeal(s, n.id, 'SD', plan)).toMatchObject({ ok: true });
    const c = (p.nextContract ?? p.contract)!; expect([c.honor, c.ring, c.post, c.endYear - c.startYear]).toEqual([t.honor, t.ring, true, 2]);
    s.year = c.startYear; s.date = `${s.year}-11-01`; p.contract = c; p.nextContract = null; p.status = '프로'; p.teamId = 'SD';
    expect(postingChance(s, p)).toBe(1);
    p.awards = [`${s.year} 국가대표`]; expect(honorMet(p, s.year)).toBe(false); p.awards.push(`${s.year} 베스트9`); expect(honorMet(p, s.year)).toBe(true);
    p.rings = [{ y: s.year, t: 'SD' }]; payIncentives(s, p, emptyBat()); expect(c.earned).toBe(c.honor! + c.ring!);
    expect(incOf(c)).toBe(c.honor! + c.ring!);
  });
});

test('예전 저장의 우승은 남은 기록으로 한 번만 채운다', () => {
  const s = make(), [a, b, c] = Object.values(s.players).filter((x) => x.status === '프로'); delete s.ringBook;
  s.history = [{ year: 2027, champion: 'SD', standings: [] } as never]; s.osLog = [{ y: 2027, win: { JPL: { id: 'JPL-TK' } } } as never];
  const rec = (o: object) => [{ year: 2027, ovr: 70, teamId: null, regDays: 0, salary: 1, awards: [], ...o }] as never;
  a.career = rec({ teamId: 'SD', regDays: 50 }); b.career = rec({ teamId: 'SD' }); c.career = rec({ overseas: 'JPL-TK' });
  ensureRings(s); ensureRings(s); delete s.ringBook; ensureRings(s);
  expect([a.rings, b.rings, c.rings]).toEqual([[{ y: 2027, t: 'SD' }], undefined, [{ y: 2027, t: 'JPL-TK' }]]);
});
