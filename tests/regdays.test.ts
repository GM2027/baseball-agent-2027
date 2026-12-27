import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay } from '../src/engine/advance';
import { bankDays, closeReg, closingDay, openingDay, regOf, serviceDays } from '../src/engine/season';
import { CUPS, cupDays, ensureReg, intlDay } from '../src/engine/intl';
import { signDeal, createNegotiation } from '../src/engine/negotiation';
import type { GameState, Player } from '../src/engine/types';
import { addDays, diffDays } from '../src/engine/util';
import { faLeft, faNeed } from '../src/engine/value';
import { decide } from './bot';

test('FA까지의 1군 등록일은 시즌 결산과 같은 기준으로 센다', () => {
  const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 5 }), l = Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && faLeft(p) >= 2), [a, b, c] = l, need = serviceDays(s);
  expect(need).toBe(145); expect(diffDays(openingDay(s), closingDay(s))).toBeGreaterThan(need);
  for (const p of l.slice(0, 20)) { const r = regOf(s, p); expect(r.total).toBe(faNeed(p) * need); expect(r.days + r.left).toBe(r.total); expect(r.st).toBe('open'); }
  s.date = addDays(closingDay(s), -10); a.regDays = need - 5; b.regDays = need - 20; c.regDays = need + 12;
  const [x, y, z] = [a, b, c].map((p) => regOf(s, p)); expect([x.st, x.more, x.rest]).toEqual(['open', 5, 10]); expect([y.st, y.more]).toEqual(['miss', 20]); expect(z.st).toBe('full'); expect(z.left).toBe((faLeft(c) - 1) * need);
  a.faService = faNeed(a); expect(regOf(s, a)).toMatchObject({ seasons: 0, left: 0, days: faNeed(a) * need });
});
test('기준을 채운 해는 1시즌이 되고, 못 채운 해의 등록일은 모여서 이어진다', () => {
  const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 6 }); const seen = new Map<string, { left: number; st: string; now: number; bank: number }>();
  while (s.date < `${s.year}-10-31`) { decide(s); nextDay(s); }
  for (const p of Object.values(s.players)) if (p.status === '프로' && p.nationality === '대한민국' && !p.duty?.until && faLeft(p)) seen.set(p.id, { left: faLeft(p), st: regOf(s, p).st, now: p.regDays, bank: p.faDays ?? 0 });
  decide(s); nextDay(s); let full = 0, miss = 0;
  for (const [id, was] of seen) { const p = s.players[id]; if (!p) continue; if (was.st === 'full') { full++; expect(faLeft(p)).toBe(was.left - 1); } else { miss++; expect(was.st).toBe('miss'); expect(faLeft(p)).toBe(was.left); expect(p.faDays ?? 0).toBe(was.bank + was.now); } }
  expect(full).toBeGreaterThan(50); expect(miss).toBeGreaterThan(50);
}, 60000);
const start = (seed: number) => { const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed }), l = Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && !p.hadFa && faLeft(p) >= 3); return { s, l }; };
test('기준을 못 채운 시즌끼리, 국가대표 보상일과도 합쳐 145일마다 1시즌이 된다', () => {
  const { s, l: [a, b, c] } = start(7), was = [a, b, c].map(faLeft);
  a.regDays = 100; closeReg(s, a); expect([faLeft(a), a.faDays]).toEqual([was[0], 100]); a.regDays = 60; expect(regOf(s, a)).toMatchObject({ st: 'full', bank: 100 }); closeReg(s, a); expect([faLeft(a), a.faDays]).toEqual([was[0] - 1, 15]);
  // 123일에 보상 97일을 더하면 1시즌과 75일
  bankDays(s, b, 123); expect(bankDays(s, b, 97)).toBe(1); expect([faLeft(b), b.faDays]).toEqual([was[1] - 1, 75]);
  // 기준을 채운 해의 넘친 날은 이어지지 않는다
  c.regDays = 170; closeReg(s, c); expect([faLeft(c), c.faDays]).toEqual([was[2] - 1, undefined]);
  const r = regOf(s, Object.assign(b, { regDays: 40 })); expect(r.days + r.left).toBe(r.total); expect(r.left).toBe(faLeft(b) * 145 - 115);
});
test('국제대회 성적에 따라 한 번만 보상하고, 병역 특례를 받은 선수는 뺀다', () => {
  const { s } = start(8), d = (k?: string) => CUPS.find((x) => x.k === k)!;
  expect(['조별리그', '8강', '4강', '준우승', '우승'].map((r) => cupDays(s, d('wc'), r))).toEqual([10, 20, 30, 40, 60]); expect([cupDays(s, d('ag'), '금메달'), cupDays(s, d('pm'), '우승'), cupDays(s, d('u18'), '우승')]).toEqual([25, 50, 0]);
  s.year = 2030; s.date = '2030-08-25'; for (const p of Object.values(s.players)) delete p.faDays;
  for (let i = 0; i < 40 && !s.intl?.some((x) => x.k === 'ag' && x.win); i++) { intlDay(s); s.date = addDays(s.date, 1); }
  const t = s.intl!.find((x) => x.k === 'ag')!, team = Object.values(s.players).filter((p) => p.intl?.some((x) => x.k === 'ag')); expect(t.win).toBeTruthy(); expect(team.length).toBeGreaterThan(15);
  let paid = 0; for (const p of team) { const x = p.intl!.at(-1)!; if (t.free?.includes(p.id) || p.status !== '프로') expect(x.d).toBeUndefined(); else { paid++; expect(x.d).toBe(t.win === '대한민국' ? 25 : 10); expect(p.faDays).toBe(x.d); } } if (!t.free) expect(paid).toBeGreaterThan(15);
  const sum = () => Object.values(s.players).reduce((n, p) => n + (p.faDays ?? 0), 0), was = sum(); intlDay(s); expect(sum()).toBe(was);
});
test('예전 세이브의 남은 등록일은 한 번만 모으고, FA 계약 뒤에는 다시 센다', () => {
  const { s, l: [a, b] } = start(9), rec = (year: number, regDays: number) => ({ year, ovr: 60, teamId: a.teamId, regDays, salary: 3000, awards: [] }); s.year = 2030; delete s.regBank; const was = [faLeft(a), faLeft(b)];
  a.career = [rec(2025, 90), rec(2027, 80), rec(2028, 150), rec(2029, 70)]; b.hadFa = true; b.faService = 0; b.contract = { ...b.contract!, type: 'FA', startYear: 2029, endYear: 2031 }; b.career = [rec(2028, 100), rec(2029, 50)];
  ensureReg(s); expect([faLeft(a), a.faDays]).toEqual([was[0] - 1, 5]); expect(b.faDays).toBe(50); ensureReg(s); expect([a.faDays, b.faDays]).toEqual([5, 50]);
  const own = (g: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: g.date, end: '2034-12-31', fee: 5 }; p.trust = 90; };
  own(s, a); s.date = '2030-11-12'; Object.assign(a, { status: '무소속', faMarket: true, formerTeam: a.teamId, teamId: null, contract: null, ovr: 85 }); const n = createNegotiation(s, a, 'FA', 2031); expect(n.offers.length).toBeGreaterThan(0); n.want = n.floor = 3000;
  const o = n.offers.find((x) => !x.teamId.includes('-')) ?? n.offers[0]; expect(signDeal(s, n.id, o.teamId).ok).toBe(true); expect([a.faDays, a.faService]).toEqual([undefined, 0]);
});
