import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { batchCost, batchList, costly, runBatch, type BatchPick } from '../src/engine/batch';
import { startRelation } from '../src/engine/relations';
import { push } from '../src/engine/requests';
import { addWork, actWork } from '../src/engine/work';
import { resolveInbox } from '../src/engine/advance';
import { addYears } from '../src/engine/util';
import type { GameState, InboxItem, Player } from '../src/engine/types';

const make = (n = 6) => {
  const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 5 });
  const men = Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.contract).slice(0, n);
  for (const p of men) { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 } as Player['agent']; startRelation(s, p); }
  s.inbox = []; return { s, men };
};
const note = (s: GameState, id: string, x: Partial<InboxItem> = {}) => { s.inbox.push({ id, type: 'notice', title: `알림 ${id}`, body: '내용', date: s.date, blocking: false, options: [{ id: 'ok', label: '확인' }], ...x } as InboxItem); };
const first = (s: GameState): BatchPick => Object.fromEntries(batchList(s).items.map((b) => [b.id, b.first]));

test('계약과 해지, 이적, 은퇴처럼 한 건씩 정할 일은 일괄 처리에 넣지 않는다', () => {
  const { s, men } = make();
  push(s, men[0], 'play', {}); push(s, men[1], 'retire', {}); push(s, men[2], 'crisis', {}); push(s, men[3], 'trade', {}); push(s, men[4], 'poach', {});
  note(s, 'n1'); note(s, 'n2', { blocking: true }); note(s, 'n3', { negId: 'x' });
  for (const type of ['bill', 'crisis', 'option', 'convert', 'faDeclare', 'negDeadline', 'path'] as const) note(s, type, { type, playerId: men[5].id });
  const { items, skip } = batchList(s);
  expect(items.map((b) => b.kind).sort()).toEqual(['notice', 'request']); expect(skip).toHaveLength(s.inbox.length - 2);
  // 목록에 없는 항목의 답을 억지로 넣어도 처리하지 않는다
  const n = s.inbox.length; expect(runBatch(s, { bill: 'pay', option: 'ok', n2: 'ok' })).toEqual([]); expect(s.inbox).toHaveLength(n);
});
test('고른 일만 처리하고, 결과는 하나씩 답할 때와 같다', () => {
  const { s, men } = make();
  push(s, men[0], 'play', {}); push(s, men[1], 'club', {}); push(s, men[2], 'fans', {}); note(s, 'n1'); note(s, 'n2');
  const w = addWork(s, men[3], 'play')!, pick = first(s); delete pick.n2;
  const one = structuredClone(s), all = structuredClone(s), before = JSON.stringify(s);
  const cost = batchCost(s, pick); expect(JSON.stringify(s)).toBe(before); expect(cost).toMatchObject({ cash: 0, ap: 1, left: [] });
  const out = runBatch(all, pick); expect(out.every((x) => x.ok)).toBe(true); expect(out).toHaveLength(5);
  resolveInbox(one, 'n1', 'ok'); for (const i of [...one.inbox]) if (pick[i.id]) resolveInbox(one, i.id, pick[i.id]); actWork(one, w.id, pick[w.id]);
  expect(all.players).toEqual(one.players); expect(all.agency).toEqual(one.agency); expect(all.ledger).toEqual(one.ledger);
  expect(all.inbox.map((i) => i.id)).toEqual(['n2']); expect(all.date).toBe(s.date);
});
test('돈과 활동력이 드는 답은 미리 헤아리고, 모자라면 그 일만 남긴다', () => {
  const { s, men } = make();
  push(s, men[0], 'slump', {}); push(s, men[1], 'slump', {}); push(s, men[2], 'fans', {}); push(s, men[3], 'fans', {});
  s.agency.ap = 1; const l = batchList(s).items, by = (k: string) => l.filter((b) => b.it!.data!.kind === k), pick: BatchPick = {};
  for (const b of by('slump')) { expect(costly(b.opts.find((o) => o.id === b.first)!.hint)).toBe(false); expect(b.opts.find((o) => o.id === 'coach')!.heavy).toBe(true); pick[b.id] = 'coach'; }
  for (const b of by('fans')) pick[b.id] = 'meet';
  const cost = batchCost(s, pick), cash = s.agency.cash; expect(cost.cash).toBe(300); expect(cost.ap).toBe(1); expect(cost.left).toHaveLength(1);
  const out = runBatch(s, pick); expect(cash - s.agency.cash).toBe(300); expect(s.agency.ap).toBe(0); expect(out.filter((x) => !x.ok)).toHaveLength(1); expect(s.inbox).toHaveLength(1);
  expect(new Set(s.ledger.map((x) => x.key)).size).toBe(s.ledger.length);
});
test('먼저 채우는 답은 돈과 활동력을 쓰지 않는다', () => {
  const { s, men } = make();
  for (const k of ['play', 'club', 'abroad', 'ad', 'rehab', 'award', 'family', 'fans', 'slump', 'breakout', 'first', 'salary', 'transfer', 'renew'] as const) {
    const t = structuredClone(s); push(t, t.players[men[0].id], k, {}); const c = batchCost(t, first(t)); expect([k, c.cash, c.ap]).toEqual([k, 0, 0]);
  }
  push(s, men[0], 'salary', {}); expect(batchList(s).items[0].opts.map((o) => o.id)).not.toContain('fee');
});
test('광고는 승인한 것만 계약하고, 업무의 최종 승인은 다시 확인받을 일로 나눈다', () => {
  const { s, men } = make();
  for (const [i, p] of men.slice(0, 2).entries()) s.inbox.push({ id: `ad${i}`, type: 'sponsor', title: '광고', body: '', date: s.date, blocking: false, playerId: p.id, amount: 1000, data: { brand: '가상 기업' }, options: [{ id: 'accept', label: '계약 승인' }, { id: 'nego', label: '금액 올리기' }, { id: 'decline', label: '거절' }] } as InboxItem);
  const w = addWork(s, men[2], 'play')!; w.win = true; w.st = '결정 대기';
  const l = batchList(s).items, ad = l.filter((b) => b.kind === 'ad'), wk = l.find((b) => b.kind === 'work')!;
  expect(ad[0].opts.map((o) => [o.id, !!o.heavy])).toEqual([['accept', true], ['decline', false]]); expect(wk.opts.find((o) => o.id === 'accept')!.heavy).toBe(true);
  const cash = s.agency.cash; runBatch(s, { ad0: 'accept', ad1: 'decline' }); expect(s.agency.cash).toBeGreaterThan(cash); expect(s.inbox).toHaveLength(0); expect(w.end).toBeUndefined();
  expect(s.mail!.map((m) => m.how).sort()).toEqual(['거절', '계약 승인']);
});
