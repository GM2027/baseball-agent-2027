import { SAVE_VERSION } from '../src/engine/types';
import { describe, expect, test } from 'vitest';
import type { GameState } from '../src/engine/types';
import { newGame, validateNewGame } from '../src/engine/newGame';
import { advance, blockers, nextDay, resolveInbox } from '../src/engine/advance';
import { feeOf, installment, issueBill, payCommissions, post } from '../src/engine/finance';
import { activeNeg, annual, availableKind, bargain, consent, openNegotiation, pushOdds, pushTerms, signDeal } from '../src/engine/negotiation';
import { propose, recruitBlock, startMission, terminate, wishes } from '../src/engine/recruiting';
import { addDays, addYears, clients, diffDays, josa, weekday, won } from '../src/engine/util';
import { monthlyClients, moveOffice } from '../src/engine/management';
import { shiftPotential } from '../src/engine/season';
import { perfOvr } from '../src/engine/value';
import { upgrade } from '../src/save/migrate';
import { OFFICES, START_CASH } from '../src/engine/data/config';
import { applyRosterPatch, exportRoster } from '../src/engine/rosterPatch';
import { decide } from './bot';

export const start = (seed = 7, difficulty: 'easy' | 'normal' | 'hard' = 'normal') =>
  newGame({ agentName: '김대리', agentAge: 33, agencyName: '테스트 스포츠', difficulty, slot: 1, seed });

/** 조건에 맞는 선수를 강제로 소속시킨다 (협상 테스트용) */
function own(s: GameState, f: (p: GameState['players'][string]) => boolean, fee = 5) {
  const p = Object.values(s.players).find(f)!;
  p.agencyId = 'me';
  p.agent = { since: s.date, end: addYears(s.date, 3), fee };
  p.trust = 60;
  return p;
}
const ledgerOk = (s: GameState) => {
  expect(s.agency.cash).toBe(START_CASH + s.ledger.reduce((n, l) => n + l.amount, 0));
  expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length);
};

describe('기본 유틸', () => {
  test('날짜와 금액 표기', () => {
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addYears('2028-02-29', 1)).toBe('2029-02-28');
    expect(diffDays('2027-01-01', '2028-01-01')).toBe(365);
    expect(weekday('2027-01-04')).toBe(1);
    expect(won(12500)).toBe('1억 2,500만 원');
    expect(won(-300)).toBe('-300만 원');
    expect(won(0)).toBe('0원');
    expect(josa('김민수', '이/가')).toBe('김민수가');
    expect(josa('서울', '으로/로')).toBe('서울로');
  });
});

describe('신규 게임', () => {
  test('초기 조건', () => {
    const s = start();
    expect(s.agency).toMatchObject({ cash: 5000, reputation: 0, office: 0 });
    expect(clients(s)).toHaveLength(0);
    expect(s.year).toBe(2027);
    expect(s.rivals).toHaveLength(30);
    expect(new Set(s.rivals.map((r) => r.name)).size).toBe(30);
    expect(Object.keys(s.teams)).toHaveLength(10);
  });
  test('같은 시드는 같은 결과', () => {
    const a = start(3), b = start(3);
    for (const g of [a, b]) for (let i = 0; i < 20; i++) nextDay(g);
    expect(a.players).toEqual(b.players);
  });
  test('입력 검증', () => {
    const o = { agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal' as const, slot: 1 };
    expect(validateNewGame(o)).toBeNull();
    expect(validateNewGame({ ...o, agentName: ' ' })).toBeTruthy();
    expect(validateNewGame({ ...o, agentAge: NaN })).toBeTruthy();
    expect(validateNewGame({ ...o, agentAge: 19 })).toBeTruthy();
  });
  test('일정: 팀당 144경기, 상대별 16경기, 하루 한 경기', () => {
    const s = start();
    expect(s.schedule).toHaveLength(720);
    const n: Record<string, number> = {}, pair: Record<string, number> = {};
    const day = new Set<string>();
    for (const g of s.schedule) {
      for (const t of [g.h, g.a]) { n[t] = (n[t] ?? 0) + 1; expect(day.has(g.d + t)).toBe(false); day.add(g.d + t); }
      const k = [g.h, g.a].sort().join(); pair[k] = (pair[k] ?? 0) + 1;
    }
    expect(Object.values(n).every((v) => v === 144)).toBe(true);
    expect(Object.values(pair)).toHaveLength(45);
    expect(Object.values(pair).every((v) => v === 16)).toBe(true);
  });
});

describe('사용자 승인 원칙', () => {
  test('청구서를 승인하기 전에는 출금도 날짜 진행도 없다', () => {
    const s = start();
    while (!blockers(s).length) nextDay(s);
    expect(s.date).toBe('2027-02-01');
    const { date } = s;
    expect(s.agency.cash).toBe(5000);
    expect(nextDay(s).moved).toBe(false);
    expect(advance(s, 'week').days).toBe(0);
    expect(s.date).toBe(date);
    const bill = blockers(s)[0];
    expect(resolveInbox(s, bill.id, 'pay').ok).toBe(true);
    expect(s.agency.cash).toBe(5000 - bill.amount!);
    // 같은 항목 재처리와 같은 달 재발행 불가
    expect(resolveInbox(s, bill.id, 'pay').ok).toBe(false);
    issueBill(s);
    expect(blockers(s)).toHaveLength(0);
    ledgerOk(s);
  });
  test('월 정산 자동 승인은 직접 켰을 때만, 자금이 충분할 때만 동작한다', () => {
    const s = start();
    expect(s.agency.autoPay).toBeUndefined();
    s.agency.autoPay = true;
    while (s.date < '2027-02-03') expect(nextDay(s).moved).toBe(true);
    expect(s.ledger.filter((l) => l.category === '사무실 임대료')).toHaveLength(1);
    post(s, 'x', '스카우팅', -(s.agency.cash - 10), '테스트');
    while (!blockers(s).length) nextDay(s);
    expect(s.date).toBe('2027-03-01');
    expect(s.agency.cash).toBe(10);
    ledgerOk(s);
  });
  test('한 달 진행은 정산일이나 결정할 일에서 멈추고 계약을 대신 맺지 않는다', () => {
    const s = start();
    const first = advance(s, 'month');
    expect(first.days).toBe(28);
    expect(first.msg).toContain('월 정산');
    expect(s.date).toBe('2027-02-01');
    expect(advance(s, 'month').days).toBe(0);
    decide(s);
    advance(s, 'month');
    expect(s.date).toBe('2027-03-01');
    const p = own(s, (x) => x.status === '프로' && x.contract?.endYear === 2027 && x.nationality === '대한민국' && x.faService < 3);
    p.duty = { done: true }; // 입대하면 협상이 열리지 않는다
    while (s.date < '2027-12-01') { decide(s); advance(s, 'month'); }
    // 연봉 협상은 자동으로 열리지만 승인 전에는 계약이 바뀌지 않는다
    if (p.status === '프로') { expect(activeNeg(s, p.id)?.kind).toBe('연봉'); expect(p.nextContract).toBeNull(); expect(p.contract!.endYear).toBe(2027); }
    ledgerOk(s);
  });
  test('자금이 부족하면 지급되지 않고, 3회 연기하면 회생과 폐업을 고른다', () => {
    const s = start();
    post(s, 'x', '스카우팅', -4990, '테스트');
    for (let k = 0; k < 3; k++) {
      while (!blockers(s).length) nextDay(s);
      const b = blockers(s)[0];
      expect(resolveInbox(s, b.id, 'pay').ok).toBe(false);
      expect(s.agency.cash).toBe(10);
      expect(resolveInbox(s, b.id, 'defer').ok).toBe(true);
    }
    // 저절로 문을 닫지 않는다. 폐업은 사용자가 확정할 때만 일어난다
    expect(s.gameOver).toBeUndefined();
    const c = blockers(s)[0]; expect(c.type).toBe('crisis'); expect(nextDay(s).moved).toBe(false);
    expect(resolveInbox(s, c.id, 'close').ok).toBe(true);
    expect(s.gameOver).toBeTruthy();
    expect(nextDay(s).moved).toBe(false);
  });
  test('소속 선수의 계약은 사용자가 체결하기 전까지 바뀌지 않는다', () => {
    const s = start();
    const p = own(s, (x) => x.status === '프로' && !!x.contract && x.contract.endYear === 2026);
    const before = JSON.stringify(p.contract);
    while (s.date < '2027-01-31') nextDay(s);
    expect(JSON.stringify(p.contract)).toBe(before);
    const item = blockers(s).find((b) => b.type === 'negDeadline')!;
    expect(item.playerId).toBe(p.id);
    expect(resolveInbox(s, item.id, 'hold').ok).toBe(true);
    expect(JSON.stringify(p.contract)).toBe(before);
  });
});

describe('재정', () => {
  test('분할 수수료 합계는 연간 수수료와 같다', () => {
    for (const sal of [3000, 3333, 12500, 99999, 300000]) for (const fee of [3, 3.5, 4.7, 5, 9.9, 10]) {
      let sum = 0;
      for (let i = 1; i <= 10; i++) sum += installment(sal, fee, i);
      expect(sum).toBe(feeOf(sal, fee));
    }
    expect(feeOf(10000, 5)).toBe(500);
    expect(feeOf(3000, 3.5)).toBe(105);
  });
  test('같은 급여일에 두 번 호출해도 한 번만 입금된다', () => {
    const s = start();
    const p = own(s, (x) => x.status === '프로' && x.contract?.endYear === 2027 && x.contract.salary > 5000);
    s.date = '2027-02-05';
    payCommissions(s); payCommissions(s);
    expect(s.ledger).toHaveLength(1);
    expect(s.ledger[0].amount).toBe(installment(p.contract!.salary, 5, 1));
    ledgerOk(s);
  });
  test('NaN은 장부에 들어갈 수 없다', () => {
    expect(() => post(start(), 'k', '영입 비용', NaN, '')).toThrow();
  });
});

describe('영입', () => {
  test('제안 → 계약 → 해지', () => {
    const s = start(7, 'easy'); s.agency.scope = 2;
    let signed = '';
    for (let w = 0; w < 6 && !signed; w++) {
      for (const p of Object.values(s.players)) {
        if (s.agency.ap < 1) break;
        if (p.status !== '프로' || p.agencyId || p.ovr > 50 || recruitBlock(s, p)) continue;
        const q = wishes(s, p);
        let r = propose(s, p.id, q.fee, q.years);
        if (r.again) r = propose(s, p.id, p.promised?.fee ?? q.fee, p.promised?.years ?? q.years);
        if (r.ok) { signed = p.id; break; }
      }
      s.agency.ap = 10;
    }
    expect(signed).not.toBe('');
    const p = s.players[signed];
    expect(p.agencyId).toBe('me');
    expect(p.agent!.end > s.date).toBe(true);
    ledgerOk(s);
    expect(propose(s, signed, 5, 2).ok).toBe(false); // 갱신 기간이 아님
    expect(terminate(s, signed).ok).toBe(true);
    expect(clients(s)).toHaveLength(0);
  });
  test('잘못된 조건 거부', () => {
    const s = start();
    const p = Object.values(s.players).find((x) => !recruitBlock(s, x))!;
    for (const [f, y] of [[2, 1], [11, 1], [NaN, 1], [5, 0], [5, 4], [5.55, 1]]) expect(propose(s, p.id, f, y).ok).toBe(false);
    expect(s.agency.ap).toBe(10);
  });
  test('발굴 결과는 예정일에 도착한다', () => {
    const s = start();
    expect(startMission(s, '고교').ok).toBe(true);
    expect(startMission(s, '고교').ok).toBe(false);
    const due = s.missions[0].due;
    while (s.date < due) nextDay(s);
    expect(s.missions).toHaveLength(0);
    expect(Object.values(s.players).filter((p) => p.shortlist)).toHaveLength(5);
    ledgerOk(s);
  });
});

describe('구단 협상', () => {
  test('연봉 협상: 세 번까지 요구하고, 승인해야 체결되며, 이중 체결은 없다', () => {
    let won1 = 0, lost = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const s = start(seed);
      const p = own(s, (x) => x.status === '프로' && x.contract?.endYear === 2026 && x.ovr > 60);
      const n = openNegotiation(s, p.id);
      if (typeof n === 'string') throw new Error(n);
      expect(openNegotiation(s, p.id)).toBe(n);
      const o = n.offers[0], before = annual(o);
      const odds = (['safe', 'firm', 'bold'] as const).map((k) => pushOdds(o, pushTerms(n, o, k), 0));
      expect(odds[0]).toBeGreaterThanOrEqual(odds[1]); expect(odds[1]).toBeGreaterThanOrEqual(odds[2]);
      const want = annual(pushTerms(n, o, 'firm')), r1 = bargain(s, n.id, o.teamId, 'firm');
      if (r1.ok) expect(annual(o)).toBe(want); else { expect(annual(o)).toBeGreaterThanOrEqual(before); expect(annual(o)).toBeLessThan(want); }
      if (r1.ok) won1++; else lost++;
      for (let i = 0; i < 2 && !o.final; i++) bargain(s, n.id, o.teamId, 'safe');
      expect(o.final).toBe(true);
      expect(bargain(s, n.id, o.teamId, 'safe').ok).toBe(false);
      expect(p.contract!.endYear).toBe(2026);
      const ok = consent(s, n, o).ok;
      expect(signDeal(s, n.id, o.teamId).ok).toBe(ok);
      if (ok) {
        expect(p.contract).toMatchObject({ salary: o.salary, startYear: 2027, endYear: 2026 + o.years, teamId: p.teamId });
        expect(signDeal(s, n.id, o.teamId).ok).toBe(false);
        expect(availableKind(s, p)).toBeNull();
      }
    }
    expect(won1).toBeGreaterThan(0); expect(lost).toBeGreaterThan(0);
  });
  test('소속이 아닌 선수는 협상할 수 없다', () => {
    const s = start();
    const p = Object.values(s.players).find((x) => x.agencyId !== 'me')!;
    expect(typeof openNegotiation(s, p.id)).toBe('string');
  });
  test('무소속 입단과 FA: 계약금 수수료는 한 번만', () => {
    const s = start(5);
    const p = own(s, (x) => x.status === '프로' && x.ovr >= 74 && x.nationality === '대한민국');
    p.contract = null; p.status = '무소속'; p.faMarket = true; p.formerTeam = p.teamId!; p.teamId = null;
    const n = openNegotiation(s, p.id);
    if (typeof n === 'string') throw new Error(n);
    expect(n.kind).toBe('FA');
    for (let i = 0; i < 25 && !n.offers.length; i++) { nextDay(s); decide(s); }
    const o = n.offers[0];
    n.want = Math.round(annual(o)); // 동의하도록 기대치를 맞춘다
    expect(signDeal(s, n.id, o.teamId).ok).toBe(true);
    expect(p).toMatchObject({ status: '프로', teamId: o.teamId, hadFa: true, faService: 0 });
    expect(p.contract!.endYear - p.contract!.startYear + 1).toBe(o.years);
    expect(s.ledger.filter((l) => l.category === '계약금 수수료').reduce((a, l) => a + l.amount, 0)).toBe(feeOf(o.bonus, 5));
    expect(activeNeg(s, p.id)).toBeUndefined();
    ledgerOk(s);
  });
});

describe('성장과 경영', () => {
  test('신인의 잠재력은 부진해도 1년에 1까지만 떨어진다', () => {
    const s = start();
    const p = Object.values(s.players).find((x) => x.status === '프로' && x.pos === 'CF' && x.nationality === '대한민국')!;
    p.birthYear = s.year - 20; p.ovr = 55;
    p.bat = { g: 100, pa: 400, ab: 360, h: 60, d: 5, t: 0, hr: 1, r: 10, rbi: 10, bb: 20, so: 120, sb: 0, cs: 0, hbp: 0, sf: 0 } as unknown as typeof p.bat;
    expect(perfOvr(p)!.v).toBeLessThan(50);
    for (let i = 0; i < 300; i++) { p.pot = 80; shiftPotential(s, p); expect(p.pot).toBeGreaterThanOrEqual(79); expect(p.pot).toBeLessThanOrEqual(83); }
    p.birthYear = s.year - 28; p.pot = 80; shiftPotential(s, p); expect(p.pot).toBe(80);
  });
  test('사무실 등급: 정원과 인건비가 바뀌고 명성은 등급마다 한 번만 오른다', () => {
    const s = start();
    expect(moveOffice(s, 1).ok).toBe(true);
    expect(s.agency).toMatchObject({ office: 1, reputation: OFFICES[1].rep, cash: START_CASH - OFFICES[1].price });
    moveOffice(s, 0); post(s, 'x', '광고 수수료', 10000, ''); moveOffice(s, 1);
    expect(s.agency.reputation).toBe(OFFICES[1].rep);
    expect(moveOffice(s, 3).ok).toBe(false);
    ledgerOk(s);
  });
  test('선수 관리는 돈을 쓰지 않고, 광고 계약은 승인 전까지 입금되지 않는다', () => {
    const s = start();
    const list = Object.values(s.players).filter((x) => x.status === '프로' && x.nationality === '대한민국').sort((a, b) => b.fame - a.fame).slice(0, 12);
    for (const p of list) { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; p.trust = 60; }
    for (let i = 0; i < 5 && !s.inbox.some((x) => x.type === 'sponsor'); i++) monthlyClients(s);
    const ads = s.inbox.filter((i) => i.type === 'sponsor');
    expect(ads.length).toBeGreaterThan(0);
    expect(s.agency.cash).toBe(START_CASH);
    expect(resolveInbox(s, ads[0].id, 'accept').ok).toBe(true);
    expect(resolveInbox(s, ads[0].id, 'accept').ok).toBe(false);
    expect(s.agency.cash).toBe(START_CASH + s.ads[0].fee);
    ledgerOk(s);
  });
  test('버전 3 저장: 직원은 전담팀으로 바뀌고 자금, 선수, 장부는 그대로다', () => {
    const old = structuredClone(start()) as unknown as Record<string, unknown> & GameState;
    old.version = 3;
    Object.assign(old.agency, { staff: [{ id: 'f1', name: '김직원', role: '스카우터', skill: 60, salary: 300 }], candidates: [], goalAsk: true });
    old.inbox.push({ id: 'i9', type: 'issue' as never, title: '', body: '', date: old.date, blocking: false, options: [] });
    const s = upgrade(old);
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.agency).not.toHaveProperty('staff');
    expect(s.inbox.some((i) => i.id === 'i9')).toBe(false);
    expect([s.agency.cash, s.players, s.ledger]).toEqual([old.agency.cash, old.players, old.ledger]);
    expect(new Set(s.news.map((n) => n.id)).size).toBe(s.news.length);
    nextDay(s);
  });
});

describe('로스터 패치', () => {
  test('수정·추가·원자성', () => {
    const s = start();
    const ex = exportRoster(s);
    expect(ex.players.length).toBeGreaterThan(450);
    const t = ex.players[0];
    const r = applyRosterPatch(s, { type: 'baseball-agent-roster', players: [{ id: t.id, name: '홍길동', salary: 50000 }, { name: '새선수', pos: 'SP', teamId: 'SD', age: 25 }] });
    expect(r).toMatchObject({ updated: 1, added: 1 });
    expect(r.state.players[t.id!].name).toBe('홍길동');
    expect(s.players[t.id!].name).toBe(t.name);
    expect(() => applyRosterPatch(s, { type: 'baseball-agent-roster', players: [{ id: t.id, name: 'A' }, { id: 'none' }] })).toThrow('2번째');
    expect(() => applyRosterPatch(s, { players: [] })).toThrow();
    expect(applyRosterPatch(s, JSON.parse(JSON.stringify(ex))).updated).toBe(ex.players.length);
  });
});
