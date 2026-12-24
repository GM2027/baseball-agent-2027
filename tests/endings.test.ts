import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { GameState } from '../src/engine/types';
import { newGame } from '../src/engine/newGame';
import { blockers, nextDay, resolveInbox } from '../src/engine/advance';
import { checkEndings, ENDING_IDS, ENDINGS, finale, handBlock, handOver, heirs, nameHeir, NEED, retire } from '../src/engine/endings';
import { issueBill, post } from '../src/engine/finance';
import { recordDeal } from '../src/engine/legacy';
import { upgrade } from '../src/save/migrate';

const make = (seed = 3) => newGame({ agentName: '한결', agentAge: 30, agencyName: '한결 에이전시', difficulty: 'normal', slot: 1, seed, logo: 'kestrel' });
const ends = (s: GameState) => s.legacy.queue.filter((q) => q.type === 'end').map((q) => q.id);

test('성공형 엔딩은 조건을 모두 채운 날 한 번만 열리고, 게임과 돈은 그대로다', () => {
  const s = make(), cash = s.agency.cash; checkEndings(s); expect(ends(s)).toEqual([]);
  s.legacy.ids.debut = Array.from({ length: NEED.pros - 1 }, (_, i) => `x${i}`); checkEndings(s); expect(ends(s)).toEqual([]);
  s.legacy.ids.debut.push('last'); checkEndings(s); checkEndings(s); expect(ends(s)).toEqual(['mentor']);
  s.legacy.ranks = [1, 2, 1, 1].map((domestic, i) => ({ year: 2027 + i, domestic, world: 9, score: 50, grade: 5 })); checkEndings(s); expect(ends(s)).toEqual(['mentor']);
  s.legacy.ranks.push({ year: 2031, domestic: 1, world: 9, score: 50, grade: 5 }); checkEndings(s); expect(ends(s)).toEqual(['mentor', 'success']);
  s.legacy.grade = 7; s.legacy.ids.abroad = Array.from({ length: NEED.abroad }, (_, i) => `y${i}`); s.agency.reputation = NEED.rep; checkEndings(s); expect(ends(s)).toHaveLength(2);
  s.honors = Array.from({ length: NEED.agent }, (_, i) => ({ year: 2027 + i, win: [{ k: 'agent', id: 'me', name: '', agent: '', score: 1 }], top: [], world: [], me: {} })) as never; checkEndings(s); expect(ends(s)).toEqual(['mentor', 'success', 'legend']);
  expect([s.agency.cash, s.gameOver]).toEqual([cash, undefined]);
  const back = upgrade(JSON.parse(JSON.stringify(s))); back.legacy.queue = []; checkEndings(back); expect(ends(back)).toEqual([]);
});

test('승계는 20년과 후계자와 승인이 있어야 하고 회사는 그대로 이어진다', () => {
  const s = make(5), keep = () => JSON.stringify([s.agency, Object.values(s.players).filter((p) => p.agencyId === 'me').length, s.legacy.feats, s.ledger]);
  expect(handOver(s).ok).toBe(false); expect(nameHeir(s, heirs(s)[0].id).ok).toBe(true); expect(handBlock(s)).toContain('20년'); expect(handOver(s).ok).toBe(false);
  s.startDate = `${s.year - 20}-01-01`; const was = keep(), h = s.endings!.heir!; expect(s.agent.name).toBe('한결');
  expect(handOver(s).ok).toBe(true); expect([s.agent.name, keep(), s.gameOver]).toEqual([h.name, was, undefined]); expect(ends(s)).toEqual(['successor']);
  const f = finale(s, 'successor'); expect([f.ceo, f.heir]).toEqual(['한결', h.name]); expect(nameHeir(s, heirs(s)[0].id).ok).toBe(true); expect(handOver(s).ok).toBe(false);
});

test('은퇴하면 커리어가 끝나고, 후계자로 이어 갈 수 있다', () => {
  const s = make(6); expect(retire(s).ok).toBe(true); expect(ends(s)).toEqual(['retirement']); expect(nextDay(s).moved).toBe(false); expect(retire(s).ok).toBe(false);
  nameHeir(s, heirs(s)[0].id); expect(handOver(s).ok).toBe(true); expect(s.gameOver).toBeUndefined(); s.legacy.queue = []; expect(nextDay(s).moved).toBe(true); expect(s.endings!.got.successor).toBeUndefined();
});

/** 석 달을 미뤄 위기를 만든다 */
const broke = (s: GameState) => { post(s, 'x', '스카우팅', -(s.agency.cash - 10), '테스트'); for (let k = 0; k < 3; k++) { while (!blockers(s).length) nextDay(s); resolveInbox(s, blockers(s)[0].id, 'defer'); } return blockers(s)[0]; };
const bill = (s: GameState, ym: string) => { s.date = `${ym}-01`; issueBill(s); return s.inbox.find((i) => i.type === 'bill')!; };
test('자금난이 와도 회생할 기회가 있고, 다 갚으면 정상으로 돌아온다', () => {
  const s = make(7), c = broke(s), debt = s.agency.overdue; expect(c.type).toBe('crisis'); expect(resolveInbox(s, c.id, 'pay').ok).toBe(false); expect(resolveInbox(s, c.id, 'rehab').ok).toBe(true);
  expect([s.agency.rehab!.debt, s.agency.overdue, s.gameOver]).toEqual([debt, 0, undefined]); s.agency.cash = 1e6;
  for (let m = 6; m < 12; m++) { const b = bill(s, `2027-${`${m}`.padStart(2, '0')}`); expect(b.data!.part).toBeGreaterThan(0); expect(resolveInbox(s, b.id, 'pay').ok).toBe(true); }
  expect(s.agency.rehab).toBeUndefined(); expect(-s.ledger.filter((l) => l.key.startsWith('rehab:')).reduce((n, l) => n + l.amount, 0)).toBe(debt); expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length);
});
test('회생에 실패해도 폐업은 확정할 때만 일어난다', () => {
  const s = make(8); resolveInbox(s, broke(s).id, 'rehab'); for (const m of ['2027-06', '2027-07']) resolveInbox(s, bill(s, m).id, 'defer');
  const c = blockers(s)[0]; expect(c.options.map((o) => o.id)).toEqual(['pay', 'close']); expect(s.gameOver).toBeUndefined(); expect(resolveInbox(s, c.id, 'close').ok).toBe(true);
  expect(s.gameOver).toBeTruthy(); expect(s.endings!.over).toBe('failure'); expect(ends(s)).toEqual(['failure']); expect(handBlock(s)).toBeTruthy();
});

test('결산은 실제 기록에서만 만들고 이미지는 모두 있다', () => {
  const s = make(9), p = Object.values(s.players).find((x) => x.status === '프로' && x.nationality === '대한민국')!; recordDeal(s, p, 'FA', 500000, p.teamId!, 4); recordDeal(s, p, '연봉', 9000, p.teamId!);
  const f = finale(s, null); expect(f.top).toMatchObject({ name: p.name, y: 4, v: 500000 }); expect(f.total).toBe(509000); expect(f.id).toBeNull(); expect(s.legacy.deals!.map((d) => d.v)).toEqual([500000, 9000]);
  expect(JSON.stringify(f)).not.toMatch(/"pot"/); for (const id of ENDING_IDS) expect(existsSync(`public/ending/${ENDINGS[id].img}.webp`), id).toBe(true);
});
