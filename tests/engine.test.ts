import { describe, expect, test } from 'vitest';
import type { GameState } from '../src/engine/types';
import { newGame, validateNewGame } from '../src/engine/newGame';
import { advance, blockers, nextDay, resolveInbox } from '../src/engine/advance';
import { feeOf, installment, issueBill, payCommissions, post } from '../src/engine/finance';
import { activeNeg, annual, availableKind, consent, counter, openNegotiation, signDeal, validateTerms } from '../src/engine/negotiation';
import { propose, recruitBlock, startMission, terminate, wishes } from '../src/engine/recruiting';
import { addDays, addYears, clients, diffDays, josa, weekday, won } from '../src/engine/util';
import { START_CASH } from '../src/engine/data/config';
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
    expect(s.agency).toMatchObject({ cash: 5000, reputation: 0, office: 0, staff: [] });
    expect(clients(s)).toHaveLength(0);
    expect(s.year).toBe(2027);
    expect(s.rivals).toHaveLength(50);
    expect(new Set(s.rivals.map((r) => r.name)).size).toBe(50);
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
  test('자금이 부족하면 지급되지 않고, 3회 연기하면 폐업한다', () => {
    const s = start();
    post(s, 'x', '스카우팅', -4990, '테스트');
    for (let k = 0; k < 3; k++) {
      while (!blockers(s).length) nextDay(s);
      const b = blockers(s)[0];
      expect(resolveInbox(s, b.id, 'pay').ok).toBe(false);
      expect(s.agency.cash).toBe(10);
      expect(resolveInbox(s, b.id, 'defer').ok).toBe(true);
    }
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
    const s = start(7, 'easy');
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
    expect(Object.values(s.players).filter((p) => p.shortlist)).toHaveLength(3);
    ledgerOk(s);
  });
});

describe('구단 협상', () => {
  test('연봉 협상: 검증, 상한, 이중 체결 방지', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = start(seed);
      const p = own(s, (x) => x.status === '프로' && x.contract?.endYear === 2026 && x.ovr > 60);
      const n = openNegotiation(s, p.id);
      if (typeof n === 'string') throw new Error(n);
      expect(openNegotiation(s, p.id)).toBe(n);
      const o = n.offers[0];
      expect(validateTerms(n, o, { salary: 100, years: 1, bonus: 0, incentive: 0 })).toBeTruthy();
      expect(validateTerms(n, o, { salary: 5000.5, years: 1, bonus: 0, incentive: 0 })).toBeTruthy();
      expect(validateTerms(n, o, { salary: 5000, years: 9, bonus: 0, incentive: 0 })).toBeTruthy();
      expect(validateTerms(n, o, { salary: 5000, years: 1, bonus: 500, incentive: 0 })).toBeTruthy();
      let prev = annual(o);
      while (!o.final) {
        const r = counter(s, n.id, o.teamId, { salary: Math.round(o.salary * 1.15), years: 1, bonus: 0, incentive: 0 });
        expect(r.msg).not.toBe('');
        expect(annual(o)).toBeGreaterThanOrEqual(prev);
        expect(annual(o)).toBeLessThanOrEqual(o.ceiling * 1.02 + 100);
        prev = annual(o);
      }
      const ok = consent(s, n, o).ok;
      const r = signDeal(s, n.id, o.teamId);
      expect(r.ok).toBe(ok);
      if (ok) {
        expect(p.contract).toMatchObject({ salary: o.salary, startYear: 2027, endYear: 2027, teamId: p.teamId });
        expect(signDeal(s, n.id, o.teamId).ok).toBe(false);
        expect(availableKind(s, p)).toBeNull();
      }
    }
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
