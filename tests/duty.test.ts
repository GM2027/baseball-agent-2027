import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay, resolveInbox } from '../src/engine/advance';
import { MIL, dutyText, planBlock, serving, setPlan, smMen, unserved } from '../src/engine/duty';
import { ageOf } from '../src/engine/util';
import { canPlay } from '../src/engine/sim';
import { isPaid } from '../src/engine/finance';
import { availableKind } from '../src/engine/negotiation';
import { startRelation } from '../src/engine/relations';
import { fromJson, toJson } from '../src/save/db';
import { TEAMS } from '../src/engine/data/teams';
import type { GameState, Player } from '../src/engine/types';

const fresh = (seed = 7) => newGame({ agentName: '시험', agentAge: 32, agencyName: '시험 에이전시', difficulty: 'normal', slot: 1, seed });
const mine = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { fee: 5, since: s.date, end: '2035-12-31' } as unknown as Player['agent']; startRelation(s, p); };
/** 처리할 일은 답하지 않고 하루씩 넘긴다 */
const to = (s: GameState, d: string) => { while (s.date < d) { for (const i of [...s.inbox]) if (i.blocking) resolveInbox(s, i.id, (i.options.find((o) => o.primary) ?? i.options[0]).id); s.agency.cash = Math.max(s.agency.cash, 50000); const was = s.date; nextDay(s); if (s.date === was) throw new Error(`멈춤 ${was}`); } };
const men = (s: GameState, f: (p: Player) => boolean) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && f(p));

describe('병역', () => {
  it('처음에는 나이에 맞게 군필과 미필이 섞인다', () => {
    const s = fresh();
    expect(men(s, (p) => ageOf(s, p) >= 28 && unserved(s, p))).toHaveLength(0);
    const l = men(s, (p) => ageOf(s, p) === 26), n = l.filter((p) => unserved(s, p)).length;
    expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(l.length);
  });
  it('지원과 취소, 상무 합격, 입대, 복무, 전역까지 이어진다', () => {
    const s = fresh(), pool = men(s, (p) => unserved(s, p) && ageOf(s, p) <= 25 && !!p.contract && !p.contract.trainee).sort((a, b) => b.ovr - a.ovr), a = pool[9], b = pool[14], c = pool[15];
    for (const p of [a, b, c]) { mine(s, p); p.contract!.endYear = 2029; p.contract!.startYear = 2027; }
    b.contract!.endYear = 2027; for (const p of [a, b]) s.done[`rest:${p.id}:2028:og`] = true; // 올림픽 메달로 일찍 전역하지 않게 대표팀에서 뺀다
    to(s, '2027-10-20'); if (b.agencyId !== 'me') mine(s, b); // 그사이 다른 회사로 옮겼으면 다시 데려온다
    expect(s.inbox.some((i) => i.data?.kind === 'duty' && i.playerId === a.id) || ageOf(s, a) < 22).toBe(true);
    expect(setPlan(s, a.id, 'SM').ok).toBe(true); expect(setPlan(s, a.id, null).ok).toBe(true); expect(a.mil).toBeUndefined();
    expect(setPlan(s, a.id, 'SM').ok).toBe(true); expect(setPlan(s, b.id, 'army').ok).toBe(true);
    to(s, '2027-11-21');
    expect(a.mil).toBe('in'); expect(s.mil!.pass!.ids).toContain(a.id); expect(s.mil!.pass!.ids.length).toBeLessThanOrEqual(28);
    to(s, '2027-12-02');
    expect(a.duty).toMatchObject({ sm: true }); expect(b.duty!.until!.slice(0, 7)).toBe('2029-06'); expect(b.duty!.sm).toBeUndefined();
    expect(c.duty).toBeUndefined(); expect(c.mil).toBeUndefined();
    // 남은 계약은 한 해 뒤로, 올해 끝나는 계약은 전역하는 해까지
    expect(a.contract!.endYear).toBe(2030); expect(b.contract!.endYear).toBe(2029);
    expect(canPlay(s, a)).toBe(false); expect(isPaid(s, a)).toBe(false); expect(availableKind(s, b)).toBeNull();
    expect(planBlock(s, a, 'army')).toBe('복무 중');
    const pay = b.contract!.salary, ovr = b.ovr;
    to(s, '2028-08-01');
    expect(a.minorBat ?? a.minorPit).toBeTruthy(); expect(b.minorBat ?? b.minorPit).toBeFalsy();
    expect(smMen(s)).toContain(a); expect(s.ledger.some((l) => l.playerId === a.id && l.key.startsWith('sal:') && l.date > '2028-01-31')).toBe(false);
    const back = fromJson(toJson(s), 1); expect(back.players[a.id].duty).toEqual(a.duty); expect(back.mil).toEqual(s.mil);
    to(s, '2029-06-10');
    expect(serving(a) || serving(b)).toBe(false); expect(a.duty).toEqual({ done: true, sm: true }); expect(dutyText(s, a)).toMatch(/^군필/);
    expect(b.contract!.salary).toBe(pay); expect(Math.abs(b.ovr - ovr)).toBeLessThanOrEqual(5); expect(b.teamId).toBeTruthy();
    expect(a.career.find((x) => x.year === 2028)!.mil).toBe('SM');
  });
  it('28세가 되면 더 미룰 수 없고 특례를 받으면 입대하지 않는다', () => {
    const s = fresh(11), [a, b] = men(s, (p) => !!p.contract && !p.contract.trainee && p.pos === 'RP');
    for (const p of [a, b]) { p.birthYear = 1999; delete p.duty; mine(s, p); p.contract!.startYear = 2027; p.contract!.endYear = 2029; }
    expect(planBlock(s, a, 'SM')).toMatch(/27세/);
    to(s, '2027-11-25'); if (a.agencyId !== 'me') mine(s, a); b.duty = { done: true, medal: '2027 시험 금메달' };
    to(s, '2027-12-02');
    expect(serving(a)).toBe(true); expect(serving(b)).toBe(false);
  });
  it('예전 세이브에도 한 번만 시작되고, 다섯 시즌 뒤에도 구단에 선수가 충분하다', () => {
    const s = fresh(5); delete s.mil; for (const p of Object.values(s.players)) delete p.duty;
    const o = fromJson(toJson(s), 1); expect(o.mil!.from).toBe(2027); expect(men(o, (p) => ageOf(o, p) >= 28 && unserved(o, p))).toHaveLength(0);
    for (let y = 2028; y <= 2032; y++) {
      to(o, `${y}-04-10`);
      const n = men(o, serving).length; expect(n).toBeGreaterThan(5); expect(n).toBeLessThan(150);
      for (const t of TEAMS) expect(men(o, (p) => p.teamId === t.id && !serving(p) && !p.contract?.trainee).length).toBeGreaterThan(38);
      expect(men(o, (p) => serving(p) && !!p.duty!.sm).length).toBeLessThanOrEqual(56);
      expect(men(o, (p) => ageOf(o, p) >= 31 && unserved(o, p)).length).toBeLessThan(6);
      if (y > 2028) expect(men(o, serving).some((p) => p.squad === '1군')).toBe(false);
    }
  });
  it('설정값', () => { expect(MIL.pick < MIL.go).toBe(true); });
});
