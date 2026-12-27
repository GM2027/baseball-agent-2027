import { expect, test } from 'vitest';
import { resolveInbox } from '../src/engine/advance';
import { clubLong, clubYears, createNegotiation, endLong, isCore, longBlock, makeOffer, signDeal } from '../src/engine/negotiation';
import { newGame } from '../src/engine/newGame';
import { allowed, starterDue, withPlan } from '../src/engine/options';
import { usage } from '../src/engine/sim';
import { playShare } from '../src/engine/relations';
import { fromJson, toJson } from '../src/save/db';
import type { GameState, Player } from '../src/engine/types';

const base = toJson(newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 5 }));
const own = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: '2034-12-31', fee: 5 }; p.trust = 80; p.rel = { deal: 60, club: 70, asked: {}, play: 60 } as unknown as Player['rel']; return p; };
/** 구단이 다년계약을 제안한 상태 */
function offered() {
  for (let i = 0; i < 60; i++) {
    const s = fromJson(base, 9); s.rng = (s.rng + i * 7919) >>> 0; s.negotiations = []; s.inbox = []; s.date = `${s.year}-05-01`;
    const p = own(s, Object.values(s.players).find((x) => x.status === '프로' && x.nationality === '대한민국' && x.service >= 3 && clubYears(s, x, x.teamId!) > 1 && isCore(s, x))!); p.contract!.endYear = s.year; p.nextContract = null;
    if (clubLong(s)) return { s, p, it: s.inbox.find((x) => x.type === 'long')! };
  }
  throw new Error('제안 없음');
}
test('구단의 다년계약 제안은 선수의 뜻을 듣고 거절할 수 있고, 그때까지 협상이 열리지 않는다', () => {
  const { s, p, it } = offered(), was = JSON.stringify(p.contract); expect(s.negotiations).toEqual([]);
  const r = resolveInbox(s, it.id, 'ask'); expect(r.ok).toBe(true); expect(it.body).toMatch(/바라는 금액.*기간/); expect(it.body).toContain('의 뜻:'); expect(it.options.map((o) => o.id)).toEqual(['talk', 'no']); expect(s.negotiations).toEqual([]);
  expect(resolveInbox(s, it.id, 'no').ok).toBe(true); expect(s.inbox).toEqual([]); expect(s.negotiations).toEqual([]); expect(JSON.stringify(p.contract)).toBe(was); expect(p.nextContract).toBeNull();
  for (const m of ['06', '07', '08', '09']) { s.date = `${s.year}-${m}-01`; expect(clubLong(s)).toBe(false); } expect(longBlock(s, p)).toBeNull();
});
test('협상을 시작하면 제안받은 조건에서 이어지고, 도중에 그만둘 수 있다', () => {
  const { s, p, it } = offered(), o = JSON.parse(String(it.data!.offer)); expect(resolveInbox(s, it.id, 'talk').ok).toBe(true);
  const n = s.negotiations[0]; expect(n).toMatchObject({ kind: '다년', status: '진행', playerId: p.id }); expect(n.offers).toHaveLength(1); expect(n.offers[0]).toMatchObject({ teamId: o.teamId, salary: o.salary, years: o.years }); expect(s.inbox.some((x) => x.type === 'long')).toBe(false);
  expect(endLong(s, n.id).ok).toBe(true); expect(n.status).toBe('종료'); expect(p.nextContract).toBeNull(); expect(endLong(s, n.id).ok).toBe(false);
});
test('구단을 옮기거나 회사를 떠난 선수의 다년계약 제안은 정리된다', () => {
  const { s, p, it } = offered(); p.teamId = p.teamId === 'SD' ? 'SG' : 'SD'; expect(resolveInbox(s, it.id, 'talk').msg).toContain('상황이 바뀌어'); expect(s.negotiations).toEqual([]); expect(s.inbox).toEqual([]);
});
test('FA 계약의 주전 보장: 넣으면 기용이 늘고, 어기면 한 번만 보상한다', () => {
  const s = fromJson(base, 9), p = own(s, Object.values(s.players).filter((x) => x.status === '프로' && x.nationality === '대한민국' && x.pos === 'SS').sort((a, b) => b.ovr - a.ovr)[0]); s.date = `${s.year}-11-12`;
  Object.assign(p, { status: '무소속', faMarket: true, formerTeam: p.teamId, teamId: null, contract: null, nextContract: null });
  let n = createNegotiation(s, p, 'FA', s.year + 1); for (let i = 0; i < 20 && !n.offers.some((o) => o.starter); i++) { s.negotiations = []; n = createNegotiation(s, p, 'FA', s.year + 1); } n.want = n.floor = 3000;
  const o = n.offers.find((x) => x.starter)!; expect(allowed(n, o).has('start')).toBe(true); expect(allowed(n, { ...o, starter: undefined }).has('start')).toBe(false); expect(allowed({ kind: '연봉' }, o).has('start')).toBe(false);
  const t = withPlan(n, o, { start: true, role: true }); expect(t.start).toBe(Math.min(2, o.years)); expect(t.role).toBeUndefined(); expect(t.salary * t.years + t.bonus).toBeLessThan(o.salary * o.years + o.bonus);
  expect(signDeal(s, n.id, o.teamId, { start: true }).ok).toBe(true); const c = p.contract!; expect(c.start).toBe(c.startYear + t.start! - 1);
  s.year++; s.date = `${s.year}-05-01`; p.injuries = []; const up = usage(s, p); delete c.start; expect(up - usage(s, p)).toBe(5); c.start = s.year;
  const fee = () => s.ledger.filter((l) => l.key === `start:${p.id}:${s.year}`); starterDue(s, p, 0.7); expect(fee()).toHaveLength(0); p.injuries = [{ name: '햄스트링', from: `${s.year}-05-01`, days: 50 } as Player['injuries'][number]]; starterDue(s, p, 0.2); expect(fee()).toHaveLength(0);
  p.injuries = []; starterDue(s, p, 0.2); starterDue(s, p, 0.2); expect(fee()).toHaveLength(1); expect(fee()[0].amount).toBeGreaterThan(0); expect(playShare(s, p)).toBeGreaterThanOrEqual(0);
  expect(makeOffer(s, p, '다년', p.teamId!, 1)?.starter ?? true).toBe(true);
});
