import { expect, test } from 'vitest';
import { advance, blockers, nextDay, resolveInbox } from '../src/engine/advance';
import { boxOf, confirmNotices, MAIL_MAX, markSeen, unread } from '../src/engine/mail';
import { newGame } from '../src/engine/newGame';
import { offerAd } from '../src/engine/ads';
import type { InboxItem } from '../src/engine/types';

const make = () => newGame({ agentName: '한결', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed: 3 });
const note = (id: string, more: Partial<InboxItem> = {}): InboxItem => ({ id, type: 'notice', blocking: false, date: '2027-01-04', title: id, body: '본문', options: [{ id: 'ok', label: '확인' }], ...more });

test('읽기만 해서는 처리되지 않고, 답하면 기록에 남는다', () => {
  const s = make(); s.inbox = [];
  while (!blockers(s).length) advance(s, 'week');
  const bill = blockers(s)[0], cash = s.agency.cash;
  expect([bill.type, boxOf(bill)]).toEqual(['bill', 'need']);
  const n = unread(s); markSeen(s, bill.id);
  expect([unread(s), s.agency.cash, blockers(s).length]).toEqual([n - 1, cash, 1]);
  expect(resolveInbox(s, bill.id, 'pay').ok).toBe(true);
  expect(s.mail![0]).toMatchObject({ id: bill.id, how: bill.options.find((o) => o.id === 'pay')!.label, done: s.date });
  expect(s.inbox.some((i) => i.id === bill.id)).toBe(false);
});
test('기한이 지난 항목은 기록으로 옮기고, 실패한 처리는 남겨 둔다', () => {
  const s = make(); s.inbox = [note('a', { expires: s.date })];
  nextDay(s);
  expect(s.mail!.find((m) => m.id === 'a')!.how).toBe('기한이 지남');
  s.inbox = [note('b')];
  expect(resolveInbox(s, 'b', '없는 답').ok).toBe(false);
  expect(s.inbox).toHaveLength(1);
});
test('알림 모두 확인은 승인이 필요한 일과 구단 제안을 건드리지 않는다', () => {
  const s = make();
  s.inbox = [note('a'), note('b', { negId: 'n1' }), note('c', { type: 'bill', blocking: true }), note('d'), note('e', { type: 'sponsor' })];
  expect(confirmNotices(s)).toBe(2);
  expect(s.inbox.map((i) => i.id)).toEqual(['b', 'c', 'e']);
  expect(s.mail!.map((m) => m.id).slice(0, 2)).toEqual(['a', 'd']);
  for (let i = 0; i < 100; i++) { s.inbox = [note(`x${i}`)]; confirmNotices(s); }
  expect(s.mail).toHaveLength(MAIL_MAX);
});
test('광고 조건 협상이 결렬돼 선택지가 바뀌어도 기록이 남는다', () => {
  let gone = 0;
  for (let i = 0; i < 40 && !gone; i++) {
    const s = make(), p = Object.values(s.players).filter((x) => x.status === '프로').sort((a, b) => b.fame - a.fame)[0];
    Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: '2030-12-31', fee: 5 } }); s.inbox = []; s.rng = i * 7919;
    if (!offerAd(s, p)) continue;
    const id = s.inbox[0].id;
    expect(resolveInbox(s, id, 'nego').ok).toBe(true);
    if (!s.inbox.length) { gone++; expect(s.mail![0]).toMatchObject({ id, how: '금액 올리기' }); }
  }
  expect(gone).toBe(1);
});
