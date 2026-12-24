import { expect, test } from 'vitest';
import type { GameState, Personality } from '../src/engine/types';
import { newGame } from '../src/engine/newGame';
import { resolveInbox } from '../src/engine/advance';
import { alumniYear, dueEvents, KEEP_DAYS, pushFirm, pushPlayer, trustOf, weeklyEvents } from '../src/engine/events';
import { FIRM_EVENTS, PLAYER_EVENTS } from '../src/engine/data/events';
import { REQUESTS } from '../src/engine/requests';
import { startRelation } from '../src/engine/relations';
import { goalsFor, hitGoal } from '../src/engine/goals';
import { onRetire, recordClient } from '../src/engine/legacy';
import { addDays } from '../src/engine/util';
import { kitOf } from '../src/ui/Portrait';

const make = (seed = 3) => newGame({ agentName: '한결', agentAge: 30, agencyName: '한결 에이전시', difficulty: 'normal', slot: 1, seed, logo: 'kestrel' });
const take = (s: GameState, f: (p: GameState['players'][string]) => boolean) => { const p = Object.values(s.players).find((x) => x.agencyId !== 'me' && x.nationality === '대한민국' && f(x))!; p.agencyId = 'me'; p.agent = { since: s.date, end: '2030-12-31', fee: 5 }; startRelation(s, p); recordClient(s, p); return p; };

test('이벤트는 100종이 넘고 모든 선택지가 오류 없이 처리된다', () => {
  const all = [...PLAYER_EVENTS, ...FIRM_EVENTS], ids = all.map((e) => e.id);
  expect(new Set(ids).size).toBe(ids.length); expect(ids.length + Object.keys(REQUESTS).length).toBeGreaterThanOrEqual(100);
  for (const e of all) {
    expect(e.opts.length, e.id).toBeGreaterThanOrEqual(2); expect(e.opts.length, e.id).toBeLessThanOrEqual(4);
    expect(JSON.stringify(e), e.id).not.toMatch(/잠재력|POT|수능|KBO|MLB/);
    for (const o of e.opts) for (const f of [o[3], o[5]?.[1]]) if (f?.next) expect(ids, e.id).toContain(f.next[0]);
  }
  const s = make(); s.agency.cash = 1e6;
  const p = take(s, (x) => x.status === '프로' && x.squad === '1군'), kid = take(s, (x) => x.status === '아마추어');
  for (const e of all) for (let i = 0; i < e.opts.length; i++) {
    s.agency.ap = 10; s.inbox = []; const f = e.opts[i][3], cash = s.agency.cash, who = e.id.startsWith('am') ? kid : p;
    if ('team' in e || FIRM_EVENTS.includes(e as never)) pushFirm(s, e.id); else pushPlayer(s, who, e.id);
    const it = s.inbox.find((x) => x.type === 'event')!; expect(it.blocking).toBe(false); expect(it.title + it.body, e.id).not.toMatch(/[{}]|undefined/);
    const r = resolveInbox(s, it.id, `${i}`); expect(r.ok, `${e.id} ${i}`).toBe(true); expect(cash - s.agency.cash).toBe(f.cost ?? 0);
    expect(resolveInbox(s, it.id, `${i}`).ok).toBe(false); expect(cash - s.agency.cash).toBe(f.cost ?? 0);
  }
  expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length);
});

test('돈이나 활동력이 모자라면 아무것도 바뀌지 않고, 성격에 따라 결과가 다르다', () => {
  const s = make(), p = take(s, (x) => x.status === '프로'); pushPlayer(s, p, 'offCamp'); s.agency.cash = 10; const it = s.inbox[0], was = p.trust;
  expect(resolveInbox(s, it.id, '0').ok).toBe(false); expect([p.trust, s.agency.cash, s.inbox[0].id]).toEqual([was, 10, it.id]);
  const o = PLAYER_EVENTS.find((e) => e.id === 'benchMove')!.opts[1], by = (['야심', '신중', '의리'] as Personality[]).map((x) => trustOf({ ...p, personality: x }, o, o[3]));
  expect(new Set(by).size).toBe(3); for (const e of PLAYER_EVENTS) for (const x of e.opts) expect(trustOf(p, x, x[5]?.[1] ?? x[3])).toBeGreaterThanOrEqual(-5);
});

test('이벤트는 한꺼번에 쏟아지지 않고 후속 사건으로 이어진다', () => {
  const s = make(7); s.agency.cash = 1e6; for (let i = 0; i < 8; i++) take(s, (x) => (i % 2 ? x.status === '프로' : x.status === '아마추어'));
  const seen: string[] = []; s.date = addDays(s.startDate, 14);
  for (let w = 0; w < 30; w++) { const n = s.inbox.length; weeklyEvents(s); expect(s.inbox.length - n).toBeLessThanOrEqual(1); if (s.inbox.length > n) { const i = s.inbox[0]; seen.push(`${i.playerId ?? ''}|${i.data!.kind}`); expect(i.expires).toBe(addDays(s.date, KEEP_DAYS)); if (w % 2) s.inbox = []; } expect(s.inbox.filter((i) => i.type === 'event').length).toBeLessThanOrEqual(5); s.date = addDays(s.date, 7); }
  expect(seen.length).toBeGreaterThan(5); expect(new Set(seen).size).toBe(seen.length);
  const p = Object.values(s.players).find((x) => x.agencyId === 'me' && x.status === '프로')!; p.injury = null; s.inbox = []; s.events!.due = [];
  pushPlayer(s, p, 'benchMove'); resolveInbox(s, s.inbox[0].id, '0'); expect(s.events!.due[0].e).toBe('benchMeet');
  dueEvents(s); expect(s.inbox).toHaveLength(0); s.date = s.events!.due[0].on; dueEvents(s); expect(s.inbox[0].data!.kind).toBe('benchMeet'); expect(s.events!.due).toHaveLength(0);
});

test('은퇴한 선수는 다음 길을 고르고 인연이 이어진다', () => {
  const s = make(9), p = take(s, (x) => x.status === '프로' && x.career.length > 3), n = p.career.length; p.goal = '명예로운 은퇴';
  onRetire(s, p, true); p.status = '은퇴'; p.agencyId = null; p.agent = null; delete p.rel; s.date = addDays(s.date, 3); dueEvents(s);
  const it = s.inbox.find((i) => i.data?.kind === 'after')!; expect(it.options).toHaveLength(6); expect(it.playerId).toBeUndefined();
  expect(resolveInbox(s, it.id, '지도자').ok).toBe(true); expect(p.after!.k).toBe('지도자'); expect(p.career).toHaveLength(n); expect(s.news[0].title).toContain('새 출발');
  const rel = s.teams[p.after!.t!].rel ?? 50; alumniYear(s); expect(s.teams[p.after!.t!].rel).toBeGreaterThan(rel);
});

test('개인 목표는 나이와 경력에 맞고, 이루면 다음 목표로 넘어간다', () => {
  const s = make(11), p = take(s, (x) => x.status === '프로' && x.ovr >= 72);
  expect(goalsFor(s, { ...p, birthYear: s.year - 37 }).map((x) => x[0])).toContain('명예로운 은퇴'); expect(goalsFor(s, { ...p, service: 0, birthYear: s.year - 21 }).map((x) => x[0])).toContain('신인왕');
  p.goal = '우승'; const c = p.rel!.career ?? 50; hitGoal(s, p); expect(p.goal).not.toBe('우승'); expect(p.rel!.career).toBeGreaterThan(c);
});

test('독립리그 선수는 팀 유니폼을 입고 프로에 가면 구단 유니폼으로 바뀐다', () => {
  const s = make(5), p = Object.values(s.players).find((x) => x.status === '무소속' && x.indie)!;
  expect(kitOf(p, 'home')).toMatch(/^HS\d+$/); expect(kitOf({ ...p, name: '다른 선수' } as typeof p, 'home')).toBe(kitOf(p, 'home'));
  expect(kitOf({ ...p, status: '프로', teamId: 'SD', indie: undefined }, 'home')).toBe('SD-home');
});
