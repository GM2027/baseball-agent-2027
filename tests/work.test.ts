/** 선수 업무와 구단 관계: 승인 전에는 비용이 없고, 반복되지 않으며, 관계가 급락하지 않는다 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { GameState, Player } from '../src/engine/types';
import { WORKS } from '../src/engine/data/works';
import { actWork, addWork, dailyWorks, facts, openWorks, WORK, workActs, workMax, workOdds, weeklyWorks } from '../src/engine/work';
import { addClubRel, changeGms, clubLevel, clubRel, DESK, DESK_CLUBS, deskOf, meetClub, meetBlock, staffOf, tagPay, TAGS } from '../src/engine/desk';
import { gmOf } from '../src/engine/gm';
import { startRelation } from '../src/engine/relations';
import { addDays, addYears, clients, diffDays } from '../src/engine/util';
import { play } from './bot';

const make = (seed: number) => newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed });
const sign = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; startRelation(s, p); return p; };
const pro = (s: GameState, n = 0) => sign(s, Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.agencyId !== 'me')[n]);

test('업무는 30종이 넘고 세 분류를 고루 다룬다', () => {
  expect(WORKS.length).toBeGreaterThanOrEqual(30); expect(new Set(WORKS.map((w) => w.id)).size).toBe(WORKS.length); expect(new Set(WORKS.map((w) => w.title)).size).toBe(WORKS.length);
  for (const c of ['계약', '커리어', '지원'] as const) expect(WORKS.filter((w) => w.cat === c).length).toBeGreaterThanOrEqual(9);
});

test('모든 업무: 수락과 보류에는 비용이 없고, 협의를 고른 때에만 한 번 지출한다', () => {
  for (const D of WORKS) {
    const s = make(41), p = pro(s), w = addWork(s, p, D.id)!; s.agency.cash = 50000; s.agency.ap = 9;
    const cash = s.agency.cash, before = JSON.stringify([p.contract, p.teamId, p.pot, p.ratings]);
    expect(facts(s, w).length).toBeGreaterThan(5); expect(workOdds(s, w)).toBeGreaterThan(0); expect(workOdds(s, w)).toBeLessThan(1);
    expect(actWork(s, w.id, 'reach').ok).toBe(false);
    expect(actWork(s, w.id, 'take').ok).toBe(true); actWork(s, w.id, 'talk'); actWork(s, w.id, 'info'); expect(s.agency.cash).toBe(cash);
    expect(actWork(s, w.id, 'reach').ok).toBe(true); expect(cash - s.agency.cash).toBe(D.cost); expect(w.st).toBe('답변 대기');
    expect(actWork(s, w.id, 'reach').ok).toBe(false);
    for (let i = 0; i < 60 && !w.end; i++) { s.date = addDays(s.date, 1); dailyWorks(s); if (w.mid && !w.end && !w.ans) actWork(s, w.id, i % 2 ? 'done' : 'reach'); }
    expect(['해결 완료', '부분 해결', '해결 실패']).toContain(w.st); expect(cash - s.agency.cash).toBe(D.cost); expect(workActs(s, w)).toEqual([]);
    expect(JSON.stringify([p.contract, p.teamId, p.pot, p.ratings])).toBe(before); expect(p.agencyId).toBe('me');
  }
});

test('기한을 넘겨도 에이전트 계약은 끊기지 않고, 자료와 면담은 가능성을 높인다', () => {
  const s = make(42), p = pro(s), w = addWork(s, p, 'mediate')!, t = p.trust;
  s.date = w.due; dailyWorks(s);
  expect(w.st).toBe('해결 실패'); expect(p.agencyId).toBe('me'); expect(t - p.trust).toBeLessThanOrEqual(2);
  const x = addWork(s, p, 'play')!, a = workOdds(s, x); actWork(s, x.id, 'take'); s.agency.ap = 5; actWork(s, x.id, 'talk'); const b = workOdds(s, x); actWork(s, x.id, 'info');
  expect(b).toBeGreaterThan(a); expect(workOdds(s, x)).toBeGreaterThan(b);
});

test('같은 선수에게 업무가 겹치거나 짧은 간격으로 반복되지 않는다', () => {
  const s = make(43); for (let i = 0; i < 6; i++) pro(s, 0);
  let max = 0; const at: Record<string, string> = {}, kind: Record<string, string> = {};
  play(s, 500, (g) => {
    const l = openWorks(g); max = Math.max(max, l.length - workMax(g)); expect(new Set(l.map((w) => w.pid)).size).toBe(l.length);
    for (const w of l) if (w.d === g.date) { if (at[w.pid] && at[w.pid] !== w.d) expect(diffDays(at[w.pid], w.d)).toBeGreaterThanOrEqual(WORK.gap); const k = w.pid + w.k; if (kind[k] && kind[k] !== w.d) expect(diffDays(kind[k], w.d)).toBeGreaterThanOrEqual(WORK.every); at[w.pid] = w.d; kind[k] = w.d; }
  });
  expect(max).toBeLessThanOrEqual(2); expect(Object.keys(at).length).toBeGreaterThan(0); expect((s.works ?? []).filter((w) => w.end).length).toBeLessThanOrEqual(WORK.keep);
  expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length);
}, 60000);

test('소속 선수가 없으면 업무도 없다', () => { const s = make(44); expect(clients(s)).toHaveLength(0); for (let i = 0; i < 30; i++) expect(weeklyWorks(s)).toBeNull(); expect(s.works ?? []).toEqual([]); });

test('구단 관계: 모든 구단에 따로 쌓이고, 한 달에 정해진 폭 넘게 떨어지지 않는다', () => {
  const s = make(45);
  expect(DESK_CLUBS).toHaveLength(52);
  addClubRel(s, 'SD', 10, '계약'); expect(clubRel(s, 'SD')).toBe(60); expect(clubRel(s, 'GP')).toBe(50); expect(deskOf(s, 'SD').log[0]).toMatchObject({ t: '계약', v: 10 });
  for (let i = 0; i < 30; i++) addClubRel(s, 'GP', -2, '요구');
  expect(clubRel(s, 'GP')).toBe(50 - DESK.monthLoss);
  s.date = addDays(s.date, 40); addClubRel(s, 'GP', -2); expect(clubRel(s, 'GP')).toBe(48 - DESK.monthLoss);
  addClubRel(s, 'AMB-NY', 5, '면담'); expect(clubRel(s, 'AMB-NY')).toBe(55);
  expect([0, 19, 20, 40, 60, 80, 100].map(clubLevel)).toEqual(['적대적', '적대적', '냉담함', '보통', '우호적', '긴밀한 협력', '긴밀한 협력']);
});

test('담당자: 모든 구단에 있고, 여덟 성향이 예산을 조금만 바꾼다', () => {
  const s = make(46), seen = new Set<string>();
  for (const id of DESK_CLUBS) { const w = staffOf(s, id); expect(w.tags.length).toBeGreaterThan(0); w.tags.forEach((t) => seen.add(t)); for (const k of ['연봉', 'FA', '다년', '해외'] as const) { expect(tagPay(s, id, k)).toBeGreaterThan(0.96); expect(tagPay(s, id, k)).toBeLessThan(1.04); } }
  expect(seen.size).toBe(Object.keys(TAGS).length);
});

test('단장이 바뀌면 개인적인 관계만 흐려지고 협상 이력은 남는다', () => {
  const s = make(47); s.date = '2027-12-03'; addClubRel(s, 'SD', 30, '계약'); s.desk!.SD.ok = 4;
  for (let i = 0; i < 200 && !s.gms?.SD; i++) changeGms(s);
  expect(gmOf('SD', s)!.name).not.toBe(gmOf('SD')!.name); expect(clubRel(s, 'SD')).toBeLessThan(80); expect(clubRel(s, 'SD')).toBeGreaterThan(50); expect(deskOf(s, 'SD').ok).toBe(4); expect(staffOf(s, 'SD').name).toBe(gmOf('SD', s)!.name);
});

test('면담: 활동력을 쓰고 30일 간격을 지키며, 해외 구단은 회사가 성장한 뒤에 만난다', () => {
  const s = make(48); s.agency.ap = 3;
  expect(meetClub(s, 'SD').ok).toBe(true); expect(s.agency.ap).toBe(2); expect(meetClub(s, 'SD').ok).toBe(false); expect(meetBlock(s, 'AMB-NY')).toContain('성장');
  expect(clubRel(s, 'SD')).toBeGreaterThanOrEqual(50);
});
