/** 해외 지사: 여는 조건, 따로 세는 정원, 현지 선수 영입, 한 번만 나가는 비용, 이전 저장 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { GameState, Player } from '../src/engine/types';
import { branchBlock, branchNeeds, closeBlock, closeBranch, openBranch, seated, seatMax, seatOf, seatRoom } from '../src/engine/branch';
import { BRANCHES, OFFICES } from '../src/engine/data/config';
import { expectedFeeOf, issueBill, monthlyCosts, post } from '../src/engine/finance';
import { resolveInbox } from '../src/engine/advance';
import { isNative } from '../src/engine/foreign';
import { finishMissions, propose, recruitBlock, recruitScope, scoutAgain, startMission } from '../src/engine/recruiting';
import { moveOffice } from '../src/engine/management';
import { GRADES, recordDeal, skillOf } from '../src/engine/legacy';
import { addDays, addYears } from '../src/engine/util';
import { upgrade } from '../src/save/migrate';

const make = (seed = 7) => newGame({ agentName: '김대리', agentAge: 33, agencyName: '테스트 스포츠', difficulty: 'normal', slot: 1, seed });
const big = (seed = 7) => { const s = make(seed); s.agency.office = 3; s.agency.cash = 1500000; s.legacy.grade = s.legacy.top = 6; s.agency.reputation = 80; s.agency.ap = 20; return s; };
const natives = (s: GameState, land: string) => Object.values(s.players).filter((p) => isNative(p) && p.status === '해외' && p.nationality === land && p.agencyId !== 'me');
const own = (s: GameState, p: Player) => Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: addYears(s.date, 3), fee: 5 }, trust: 70 });

test('프리미엄 사옥과 글로벌 에이전시를 모두 채워야 지사를 열고 해외 선수와 계약한다', () => {
  expect(GRADES[6].name).toBe('글로벌 에이전시'); expect(OFFICES[3].name).toBe('프리미엄 사옥');
  for (const [office, top] of [[2, 6], [3, 5], [0, 0]]) { const s = big(); s.agency.office = office; s.legacy.grade = s.legacy.top = top; expect(openBranch(s, 'AMB').ok).toBe(false); expect(s.agency.branch).toBeUndefined(); expect(branchNeeds(s).every((x) => x.ok)).toBe(false); }
  const s = big(), us = natives(s, '미국')[0], jp = natives(s, '일본')[0];
  expect(recruitBlock(s, us)).toMatch(/미국 지사/); expect(startMission(s, '미국').ok).toBe(false);
  const cash = s.agency.cash; expect(openBranch(s, 'AMB').ok).toBe(true); expect(s.agency.cash).toBe(cash - BRANCHES.AMB.lv[0].price);
  expect(recruitBlock(s, us)).toBeNull(); expect(recruitBlock(s, jp)).toMatch(/일본 지사/);
  // 국내 구단의 외국인 선수는 그대로 영입할 수 없다
  expect(recruitBlock(s, Object.values(s.players).find((p) => p.agencyId === 'overseas')!)).toMatch(/전속/);
  // 단계가 내려가도 열어 둔 지사는 그대로다
  s.legacy.grade = 5; expect(recruitBlock(s, us)).toBeNull(); expect(branchBlock(s, 'JPL')).toBeNull();
  s.agency.cash = 100; expect(openBranch(s, 'JPL').ok).toBe(false); expect(s.agency.cash).toBe(100);
});

test('한국 선수와 해외 선수의 정원을 따로 센다', () => {
  const s = big(); openBranch(s, 'JPL');
  const kr = Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.agencyId !== 'me').slice(0, 30); kr.forEach((p) => own(s, p));
  expect([seatRoom(s, 'home'), seatRoom(s, 'JPL')]).toEqual([0, 4]);
  // 본사가 꽉 차도 지사에서는 영입한다
  const l = natives(s, '일본'), go = (p: Player) => { delete p.recruitCooldown; s.agency.ap = 9; p.promised = { fee: 5, years: 2, date: s.date }; return propose(s, p.id, 5, 2); };
  for (const p of l.slice(0, 4)) expect(go(p).ok).toBe(true);
  expect(go(l[4])).toMatchObject({ ok: false, msg: expect.stringMatching(/일본 지사의 정원 4명/) });
  expect(seated(s, 'JPL').every((p) => p.nationality === '일본')).toBe(true); expect(seated(s, 'home')).toHaveLength(30);
  // 해외에서 뛰는 한국 선수는 본사가 맡는다
  expect(seatOf(s, Object.assign(kr[0], { status: '해외', overseas: 'JPL-TK', teamId: null }))).toBe('home');
  expect(moveOffice(s, 2).msg).toMatch(/지사를 먼저/); expect(closeBlock(s, 'JPL')).toMatch(/4명 모자/);
  expect(openBranch(s, 'JPL').ok).toBe(true); expect(seatMax(s, 'JPL')).toBe(8); expect(openBranch(s, 'JPL').ok).toBe(false);
  for (const p of kr.slice(0, 5)) { p.agencyId = null; p.agent = null; }
  expect(closeBranch(s, 'JPL').ok).toBe(true); expect(seated(s, 'home')).toHaveLength(29); expect(s.agency.branch).toBeUndefined();
});

test('현지 발굴은 그 나라 선수만 찾고, 본사 스카우팅과 따로 한 달에 한 번이다', () => {
  const s = big(); openBranch(s, 'AMB'); const cash = s.agency.cash;
  expect(startMission(s, '고교').ok).toBe(true); expect(startMission(s, '미국').ok).toBe(true); expect(startMission(s, '미국').ok).toBe(false);
  expect(cash - s.agency.cash).toBe(300 + BRANCHES.AMB.scout); expect(scoutAgain(s, '미국')).not.toBeNull(); expect(scoutAgain(s, '일본')).toBeNull();
  s.missions = s.missions.filter((m) => m.focus === '미국'); s.date = addDays(s.date, 10); expect(finishMissions(s)).toBe(true);
  expect(s.finds).toHaveLength(5); expect(s.finds.every((f) => s.players[f.pid].nationality === '미국' && f.kind === '현지 선수')).toBe(true);
});

test('지사를 여는 비용은 나라와 단계에 상관없이 프리미엄 사옥보다 비싸다', () => { for (const b of Object.values(BRANCHES)) for (const x of b.lv) expect(x.price).toBeGreaterThan(OFFICES[3].price); });
test('지사 운영비는 월 정산에 한 번만 나간다', () => {
  const s = big(), was = monthlyCosts(s).total; openBranch(s, 'AMB'); openBranch(s, 'JPL');
  expect(monthlyCosts(s).total - was).toBe(BRANCHES.AMB.lv[0].cost + BRANCHES.JPL.lv[0].cost);
  s.agency.autoPay = false; s.inbox = []; s.date = '2027-02-01'; issueBill(s); issueBill(s); const bills = s.inbox.filter((i) => i.type === 'bill'); expect(bills).toHaveLength(1);
  const cash = s.agency.cash; expect(resolveInbox(s, bills[0].id, 'pay').ok).toBe(true); expect(cash - s.agency.cash).toBe(bills[0].amount);
  const l = s.ledger.filter((x) => x.key === 'branch:2027-02'); expect(l).toHaveLength(1); expect(l[0]).toMatchObject({ category: '해외 지사', amount: -2600 });
});

test('현지 선수의 수수료는 60%를 현지 에이전트와 나누고, 순위에는 20%만 센다', () => {
  const s = big(), kr = own(s, Object.values(s.players).find((p) => p.status === '프로' && p.contract)!), us = natives(s, '미국').find((p) => p.contract)!, full = skillOf(us);
  openBranch(s, 'AMB'); own(s, us); const cash = s.agency.cash;
  expect(post(s, 'a', '연봉 수수료', 1000, '', us.id)).toBe(true); expect(post(s, 'a', '연봉 수수료', 1000, '', us.id)).toBe(false); expect(s.agency.cash - cash).toBe(400);
  post(s, 'b', '연봉 수수료', 1000, '', kr.id); expect(s.agency.cash - cash).toBe(1400);
  expect(expectedFeeOf(s, us)).toBeCloseTo((Math.floor(us.contract!.salary * 0.05) / 10) * 0.4); expect(skillOf(us)).toBeCloseTo(full * 0.2);
  const f = s.legacy.feats, was = { ...f }; recordDeal(s, us, '해외', 100000, us.overseas!); expect(f.total - was.total).toBe(20000); expect(f.abroad).toBe(was.abroad);
});

test('이전 저장은 그대로 열리고, 저장했다 불러와도 지사와 선수가 남는다', () => {
  const old = structuredClone(make()); const up = upgrade(old); expect(up.agency.branch).toBeUndefined(); expect(recruitScope(up)).toBe(0);
  const s = big(); openBranch(s, 'AMB'); const p = own(s, natives(s, '미국')[0]), back = upgrade(structuredClone(s));
  expect(back.agency.branch).toEqual(s.agency.branch); expect(back.players[p.id].agencyId).toBe('me'); expect(seated(back, 'AMB')).toHaveLength(1);
});
