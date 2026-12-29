/** 계약 옵션, 인센티브, 연봉 협상, 해외 관심도와 해외 리그 */
import { describe, expect, test } from 'vitest';
import type { ClubOffer, ContractType, GameState, Player } from '../src/engine/types';
import { newGame } from '../src/engine/newGame';
import { resolveInbox } from '../src/engine/advance';
import { activeNeg, annual, availableKind, createNegotiation, holdBlock, holdTalk, openNegotiation, salaryTalk, signDeal, TALKS, updateNegotiations } from '../src/engine/negotiation';
import { allowed, optionDay, payIncentives, withPlan } from '../src/engine/options';
import { LEAGUES, leagueOf, OVERSEAS_CLUBS, type LeagueId } from '../src/engine/data/overseas';
import { fillNatives, isNative, nativesYear } from '../src/engine/foreign';
import { scouting, canMove, canRegister, overseasInterest, stageOf, updateWatch, watchersOf, abroadOdds, interestParts, MIN_INTEREST } from '../src/engine/interest';
import { midseasonCut, monthlyAdapt, startAdapt } from '../src/engine/overseas';
import { declareFa } from '../src/engine/offseason';
import { recruitBlock } from '../src/engine/recruiting';
import { feeOf } from '../src/engine/finance';
import { emptyBat } from '../src/engine/stats';
import { addDays, addYears, dealTotal } from '../src/engine/util';
import { upgrade } from '../src/save/migrate';

const start = (seed = 11) => { const s = newGame({ agentName: '김대리', agentAge: 33, agencyName: '테스트 스포츠', difficulty: 'normal', slot: 1, seed }); s.agency.scope = 2; return s; };
const own = (s: GameState, p: Player, fee = 5) => Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: addYears(s.date, 9), fee }, trust: 90, injury: null, nextContract: null });
const pro = (s: GameState, f: (p: Player) => boolean = () => true) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.squad === '1군' && f(p)).sort((a, b) => b.ovr - a.ovr);
const offer = (o: Partial<ClubOffer>): ClubOffer => ({ teamId: 'SD', interest: 70, salary: 100000, years: 4, bonus: 200000, incentive: 0, ceiling: 160000, maxYears: 5, final: false, agreed: false, expires: '2099-01-01', ...o });

describe('세부 계약 옵션', () => {
  test('계약 종류와 리그 규정에 따라 쓸 수 있는 옵션이 다르다', () => {
    expect([...allowed({ kind: '신인' }, offer({}))]).toEqual([]);
    expect([...allowed({ kind: '연봉' }, offer({ years: 1, bonus: 0 }))].sort()).toEqual(['honor', 'perf', 'play', 'ring']);
    expect(allowed({ kind: 'FA' }, offer({})).has('out')).toBe(true);
    expect(allowed({ kind: 'FA' }, offer({ years: 2 })).has('out')).toBe(false);
    const club = (l: LeagueId) => OVERSEAS_CLUBS.find((c) => c.league === l)!.id;
    expect(allowed({ kind: '해외' }, offer({ teamId: club('JPL'), years: 3 })).has('out')).toBe(false);
    expect([...allowed({ kind: 'FA' }, offer({ teamId: club('AUL'), years: 1, bonus: 0 }))]).toEqual(['play']);
    expect(allowed({ kind: '연봉' }, offer({ salary: 3000, years: 1, bonus: 0 })).size).toBe(0);
  });
  test('옵션을 골라도 계약 가치는 크게 바뀌지 않고, 고르지 않으면 제안 그대로다', () => {
    const o = offer({}), n = { kind: 'FA' } as Parameters<typeof withPlan>[0];
    expect(withPlan(n, o, {})).toBe(o);
    for (const plan of [{ play: true }, { perf: true }, { bonus: 'high' as const }, { bonus: 'none' as const }, { extra: '선수' as const }, { play: true, perf: true, out: true, extra: '구단' as const }]) {
      const t = withPlan(n, o, plan);
      expect(annual(t) / annual(o)).toBeGreaterThan(0.93);
      expect(annual(t) / annual(o)).toBeLessThan(1.05);
      expect(t.salary * t.years + t.bonus).toBeLessThanOrEqual(dealTotal(t, t.years));
    }
  });
  test('인센티브는 달성했을 때만, 한 번만 지급된다', () => {
    const s = start(), p = own(s, pro(s, (x) => x.pos === 'CF' || x.pos === 'RF')[0]);
    p.contract = { type: 'FA', teamId: p.teamId!, salary: 50000, startYear: 2027, endYear: 2029, bonus: 0, incentive: 10000, perf: 6000, signedOn: s.date };
    const bat = { ...emptyBat(), g: 120, pa: 450, ab: 400, h: 90 }, cash = s.agency.cash;
    payIncentives(s, p, bat); payIncentives(s, p, bat);
    expect(s.agency.cash - cash).toBe(feeOf(10000, 5));
    expect(p.contract.earned).toBe(10000);
    const q = structuredClone(s); q.year = 2028;
    payIncentives(q, q.players[p.id], { ...bat, pa: 100 });
    expect(q.agency.cash).toBe(s.agency.cash);
  });
  test('선수 옵션과 옵트아웃은 사용자가 고르기 전까지 정해지지 않는다', () => {
    const s = start(), p = own(s, pro(s)[0]);
    const deal = (x: object) => ({ type: 'FA' as ContractType, teamId: p.teamId!, salary: 80000, startYear: 2027, endYear: 2027, bonus: 0, incentive: 0, signedOn: s.date, ...x });
    s.date = '2027-11-07'; p.contract = deal({ opt: '선수' });
    optionDay(s);
    const it = s.inbox.find((i) => i.type === 'option')!;
    expect(it.blocking).toBe(true); expect(p.contract.endYear).toBe(2027);
    expect(resolveInbox(s, it.id, 'use').ok).toBe(true);
    expect(p.contract).toMatchObject({ endYear: 2028, salary: 80000 }); expect(p.contract.opt).toBeUndefined();
    p.contract = deal({ out: 2027, endYear: 2030 }); optionDay(s);
    resolveInbox(s, s.inbox.find((i) => i.type === 'option')!.id, 'leave');
    expect(p).toMatchObject({ status: '무소속', faMarket: true });
    expect(availableKind(s, p)?.kind).toBe('FA');
  });
});

describe('연봉 협상', () => {
  const open = (seed: number, nth = 3) => { const s = start(seed), p = own(s, pro(s)[nth]); s.date = '2027-12-05'; s.done['settle:2027'] = true; p.contract = { ...p.contract!, endYear: 2027 }; p.hadFa = false; const n = openNegotiation(s, p.id); if (typeof n === 'string') throw new Error(n); return { s, p, n }; };
  test('정해진 횟수 안에서만 요구할 수 있고, 저절로 체결되지 않는다', () => {
    let wins = 0, up = 0;
    for (let i = 0; i < 30; i++) {
      const { s, p, n } = open(20 + i, 3 + i * 7), o = n.offers[0], first = o.salary;
      expect(n.talk).toEqual({ first, n: 0 });
      for (let k = 0; k < 6; k++) salaryTalk(s, n.id, 'ask');
      expect(n.talk!.n).toBeLessThanOrEqual(TALKS);
      expect(o.final).toBe(true); expect(n.status).toBe('진행'); expect(p.nextContract).toBeNull();
      expect(annual(o)).toBeLessThanOrEqual(o.ceiling * 1.06);
      if (o.agreed) wins++; if (o.salary > first) up++;
    }
    expect(up).toBeGreaterThan(3); expect(wins).toBeLessThan(30);
  });
  test('보류는 한 번만 할 수 있고 기한 뒤 구단이 답한다', () => {
    const { s, n } = open(40), was = n.offers[0].salary;
    expect(holdTalk(s, n.id).ok).toBe(true); expect(holdTalk(s, n.id).ok).toBe(false);
    expect(salaryTalk(s, n.id, 'ask').ok).toBe(false);
    s.date = addDays(s.date, 12); updateNegotiations(s);
    expect(n.talk!.hold).toBeUndefined(); expect(holdBlock(s, n)).toBeTruthy();
    expect(n.offers[0].salary).toBeGreaterThanOrEqual(was);
  });
});

describe('해외 구단의 관심', () => {
  test('한 달에 한 단계씩 움직이고, 관심만으로 제안이나 협상이 생기지 않는다', () => {
    const s = start(), p = own(s, pro(s, (x) => x.ovr >= 76)[0]);
    updateWatch(s);
    const before = { ...p.watch!.st }, negs = s.negotiations.length;
    for (const k of Object.keys(p.ratings)) (p.ratings as unknown as Record<string, number>)[k] = 95;
    p.ovr = 95; s.date = '2027-05-01'; updateWatch(s);
    for (const c of OVERSEAS_CLUBS) expect(Math.abs((p.watch!.st[c.id] ?? 0) - (before[c.id] ?? 0))).toBeLessThanOrEqual(1);
    expect(Math.max(...watchersOf(s, p).map((x) => x.stage))).toBeLessThan(5);
    expect(s.negotiations).toHaveLength(negs); expect(activeNeg(s, p.id)).toBeUndefined();
    expect(p.watch!.log.length).toBeGreaterThan(0);
  });
  test('부상 이력과 나이는 관심을 낮추고, 숨은 성장 데이터는 쓰지 않는다', () => {
    const s = start(), p = pro(s)[0], c = OVERSEAS_CLUBS.find((x) => scouting(p, x.id))!.id, v = () => overseasInterest(s, p, c), base = v();
    p.pot = 99; expect(v()).toBe(base);
    p.injuries = [{ from: '2026-05-01', name: '어깨', days: 200 } as never]; expect(v()).toBeLessThanOrEqual(base);
    p.birthYear -= 12; expect(stageOf(v())).toBe(0);
    expect([stageOf(0), stageOf(38), stageOf(98)]).toEqual([0, 2, 4]);
  });
  test('구단과 계약 중이면 포스팅 리그만, 소속이 없으면 대만까지 갈 수 있다', () => {
    const s = start(), p = pro(s)[0], can = () => (Object.keys(LEAGUES) as LeagueId[]).filter((l) => canMove(p, LEAGUES[l]));
    expect(can()).toEqual(['AMB', 'JPL']);
    p.status = '무소속'; p.ovr = 80; expect(can()).toEqual(['AMB', 'JPL', 'TWL']);
    p.faMarket = true; expect(can()).toEqual(['AMB', 'JPL']); p.ovr = 70; expect(can()).toEqual(['AMB', 'JPL', 'TWL']);
    p.birthYear = s.year - 36; expect(canRegister(s, p, LEAGUES.AUL)).toBe(false); expect(canRegister(s, p, LEAGUES.MXL)).toBe(true);
  });
  test('닫은 리그는 제안하지 않고, 다른 해외 제안은 리그 규정을 지킨다', () => {
    let got = 0;
    for (let i = 0; i < 10; i++) {
      const s = start(60 + i), p = own(s, pro(s, (x) => x.ovr >= 74 && x.service >= 1)[0]);
      s.date = '2027-11-08'; declareFa(s, p); p.hadFa = true;
      const n = createNegotiation(s, p, 'FA', 2028);
      if (n.offers.some((o) => ['MXL', 'AUL'].includes(leagueOf(o.teamId)?.id ?? ''))) got++;
      for (const o of n.offers) { const L = leagueOf(o.teamId); if (L) { expect(o.years).toBeLessThanOrEqual(L.years); expect(o.farm ? o.up! : o.salary).toBeGreaterThanOrEqual(L.min); } }
    }
    expect(got).toBe(0);
  });
});

describe('해외 현지 선수', () => {
  test('리그마다 있고, 새로 영입할 수는 없지만 맡고 있던 선수는 계약이 끝나면 현지 구단과 협상한다', () => {
    const s = start(), list = Object.values(s.players).filter(isNative);
    for (const l of ['AMB', 'JPL']) expect(list.filter((p) => leagueOf(p.overseas)?.id === l).length).toBeGreaterThanOrEqual(12);
    expect(list.every((p) => ['AMB', 'JPL', 'TWL'].includes(leagueOf(p.overseas)!.id))).toBe(true);
    expect(list.every((p) => recruitBlock(s, p))).toBe(true);
    const p = own(s, list.filter((x) => leagueOf(x.overseas)?.id === 'JPL').sort((a, b) => b.ovr - a.ovr)[0]);
    p.birthYear = s.year - 27; p.contract!.endYear = 2027; s.date = '2027-11-09';
    expect(availableKind(s, p)).toEqual({ kind: '해외', startYear: 2028 });
    let n = createNegotiation(s, p, '해외', 2028);
    for (let i = 0; i < 20 && !n.offers.length; i++) n = createNegotiation(s, p, '해외', 2028);
    expect(n.deadline).toBeNull(); expect(n.offers.every((o) => leagueOf(o.teamId))).toBe(true);
    s.negotiations.unshift(n); Object.assign(n.offers[0], { interest: 98 }); n.want = 1;
    expect(signDeal(s, n.id, n.offers[0].teamId).ok).toBe(true);
    expect(p.status).toBe('해외'); expect(p.homeTeam).toBeUndefined();
  });
  test('해가 바뀌어도 인원이 유지되고 우리 선수는 남는다', () => {
    const s = start(), mine = own(s, Object.values(s.players).filter(isNative)[0]);
    for (let y = 0; y < 5; y++) { s.date = `${s.year}-11-08`; if (mine.contract!.endYear === s.year) mine.contract!.endYear++; nativesYear(s, () => {}); s.year++; fillNatives(s); }
    const n = Object.values(s.players).filter((p) => isNative(p) && p.status === '해외');
    expect(n.length).toBeGreaterThanOrEqual(32 + 84); expect(n.length).toBeLessThan(45 + 95);
    expect(s.players[mine.id]).toBe(mine);
  });
});

test('해외 적응은 시간이 지나며 오르고, 중도 방출은 한 번만 정산되며 돌아올 길이 열린다', () => {
  const s = start(), p = own(s, pro(s)[0]), home = p.teamId!;
  Object.assign(p, { status: '해외', teamId: null, homeTeam: home, overseas: 'AMB-NY', squad: '1군' });
  p.contract = { type: '해외', teamId: 'AMB-NY', salary: 200000, startYear: 2027, endYear: 2028, bonus: 0, incentive: 0, signedOn: s.date };
  startAdapt(p, 'AMB'); const v = p.adapt!.v;
  for (let i = 0; i < 6; i++) monthlyAdapt(s);
  expect(p.adapt!.v).toBeGreaterThan(v + 8);
  for (const k of Object.keys(p.ratings)) (p.ratings as unknown as Record<string, number>)[k] = 45;
  p.ovr = 45; s.date = '2027-07-15';
  const free = (_: GameState, x: Player) => { Object.assign(x, { status: '무소속', contract: null, teamId: null }); };
  for (let i = 0; i < 30 && p.status === '해외'; i++) midseasonCut(s, free);
  expect(p).toMatchObject({ status: '무소속', formerTeam: home }); expect(p.overseas).toBeUndefined();
  midseasonCut(s, free);
  expect(s.ledger.filter((l) => l.key === `cut:${p.id}:2027`)).toHaveLength(1);
});

test('이전 저장을 불러오면 현지 선수가 생기고 기존 선수와 자금은 그대로다', () => {
  const s = start(), old = structuredClone(s); old.version = 8;
  for (const p of Object.values(old.players)) { if (isNative(p)) delete old.players[p.id]; else delete p.adapt; }
  const g = upgrade(structuredClone(old));
  expect(g.agency.cash).toBe(old.agency.cash);
  expect(Object.values(g.players).filter(isNative).length).toBeGreaterThan(30);
  for (const p of Object.values(old.players)) expect(g.players[p.id].contract).toEqual(p.contract);
  expect(upgrade(structuredClone(g))).toEqual(g);
});

describe('해외 진출 난이도', () => {
  const plain = (s: GameState, ovr: number) => { const p = own(s, pro(s)[0]); Object.assign(p, { ovr, birthYear: s.year - 28, career: [], awards: [], injuries: [], personality: '성실' }); delete p.bat; delete p.pit; return p; };
  const near = (s: GameState, p: Player, l: string) => OVERSEAS_CLUBS.filter((c) => c.league === l && scouting(p, c.id)).map((c) => overseasInterest(s, p, c.id));
  test('미국은 88, 일본은 82를 기준으로 보고, 기준에 못 미치면 관심이 빠르게 준다', () => {
    expect([LEAGUES.AMB.bar, LEAGUES.JPL.bar, LEAGUES.AMB.need, LEAGUES.JPL.need]).toEqual([88, 82, 79, 74]);
    const s = start(), many = (ovr: number, l: string) => near(s, plain(s, ovr), l).filter((v) => v >= MIN_INTEREST).length;
    expect([many(76, 'JPL'), many(80, 'AMB'), many(82, 'AMB')]).toEqual([0, 0, 0]);
    expect(many(82, 'JPL')).toBeGreaterThan(0); expect(many(88, 'AMB')).toBeGreaterThan(0);
    expect(many(86, 'JPL')).toBeGreaterThanOrEqual(many(82, 'JPL'));
  });
  test('기준을 채워도 제안을 보장하지 않고, 조건이 좋을수록 제안이 잦다', () => {
    const rate = (ovr: number) => { let n = 0; for (let i = 0; i < 40; i++) { const s = start(), p = plain(s, ovr); s.rng = i * 7919; s.date = '2027-11-08'; declareFa(s, p); p.hadFa = true; if (createNegotiation(s, p, 'FA', 2028).offers.some((o) => leagueOf(o.teamId) && !o.farm)) n++; } return n / 40; };
    const a = rate(82), b = rate(90);
    expect(rate(76)).toBe(0); expect(a).toBeGreaterThan(0.1); expect(a).toBeLessThan(1); expect(b).toBeGreaterThan(a);
    expect(abroadOdds(44)).toBeLessThan(0.4); expect(abroadOdds(98)).toBeLessThanOrEqual(0.8);
  });
  test('성적, 수상, 부상, 해외 경험, 성장세가 따로 반영된다', () => {
    const s = start(), p = plain(s, 82), c = OVERSEAS_CLUBS.find((x) => x.league === 'JPL' && scouting(p, x.id))!.id, part = (k: string) => interestParts(s, p, c).find((x) => x.name === k)!.v;
    expect(['능력치', '최근 3시즌 성적', '국가대표와 수상', '부상 이력', '성장세'].map(part).every((v) => Math.abs(v) < 0.001)).toBe(true);
    p.awards = ['2026 국가대표', '2026 MVP']; expect(part('국가대표와 수상')).toBeGreaterThan(0);
    p.injuries = [{ from: '2026-05-01', name: '어깨', days: 120 } as never]; expect(part('부상 이력')).toBeLessThan(0);
    const was = part('적응 가능성'); p.birthYear = s.year - 25; p.career = [{ year: 2026, ovr: 78, teamId: null, overseas: c, regDays: 0, salary: 0, awards: [] }];
    expect(part('적응 가능성')).toBeGreaterThan(was); expect(part('성장세')).toBeGreaterThan(0);
  });
});
