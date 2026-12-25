/** FA 시장: 공시·신청·승인·개장, 등급과 보상, 영입 한도, 구단의 판단, 미계약 전략, 기록 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay, resolveInbox } from '../src/engine/advance';
import type { FaEntry, GameState, Player } from '../src/engine/types';
import { ageOf, addDays, clients } from '../src/engine/util';
import { activeNeg, availableKind, clubInterest, createNegotiation, makeOffer, openNegotiation, signDeal, updateNegotiations } from '../src/engine/negotiation';
import { approveFa, ensureFa, faClubs, faDay, faEdge, faEntry, faLimit, faNow, faQuota, faState, faTaken, faWait, listFa, quotaBlock, stratBlock, strategy, applyFa, faAsked, faBlock } from '../src/engine/fa';
import { canDeclareFa, declareFa, openFaMarket } from '../src/engine/offseason';
import { canSign, compOf, gradeOf, pay3, signBlock } from '../src/engine/trip';
import { startRelation } from '../src/engine/relations';
import { fillNatives, isNative, osHold } from '../src/engine/foreign';
import { MIN_SALARY } from '../src/engine/data/config';
import { TEAMS } from '../src/engine/data/teams';
import { fromJson, toJson } from '../src/save/db';

const make = (seed = 3) => newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed });
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국');
const mine = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addDays(s.date, 1500), fee: 5 }; p.trust = 80; startRelation(s, p); return p; };
/** 올해 계약이 끝나고 자격을 채운 선수로 만든다 */
const ready = (s: GameState, p: Player) => { Object.assign(p.contract!, { type: '연봉', startYear: s.year, endYear: s.year }); delete p.contract!.opt; delete p.contract!.out; p.nextContract = null; p.faService = 12; return p; };
const best = (s: GameState, k = 0) => pros(s).filter((x) => ageOf(s, x) <= 32 && ageOf(s, x) >= 26 && x.agencyId !== 'me').sort((a, b) => b.ovr - a.ovr)[k];
const go = (s: GameState, md: string) => { for (let i = 0; i < 400 && s.date.slice(5) !== md; i++) { for (const it of [...s.inbox]) if (it.blocking) expect(resolveInbox(s, it.id, it.options[0].id).ok).toBe(true); expect(nextDay(s).moved).toBe(true); } };

test('공시, 신청, 승인을 거쳐야 시장이 열리고, 우리 선수의 신청은 사용자가 정한다', () => {
  const s = make(4); s.date = `${s.year}-11-07`; const a = mine(s, ready(s, best(s))), b = mine(s, ready(s, best(s, 3))), c = ready(s, best(s, 5));
  nextDay(s); expect(s.date.slice(5)).toBe('11-08');
  const ask = s.inbox.filter((i) => i.type === 'faDeclare'); expect(ask.map((i) => i.playerId).sort()).toEqual([a.id, b.id].sort()); expect(ask.every((i) => i.blocking)).toBe(true);
  expect(nextDay(s).moved).toBe(false);
  resolveInbox(s, ask.find((i) => i.playerId === a.id)!.id, 'declare'); resolveInbox(s, ask.find((i) => i.playerId === b.id)!.id, 'stay');
  // 승인 전까지는 원소속 구단 선수다
  expect([a.status, a.faMarket, faEntry(s, a.id)!.st, faEntry(s, b.id)!.st, c.status]).toEqual(['프로', undefined, '신청', '포기', '프로']);
  go(s, '11-10'); expect([a.status, a.faMarket, b.status, c.status]).toEqual(['무소속', true, '프로', '무소속']); expect(a.fa).toMatchObject({ y: s.year, from: a.formerTeam });
  expect(faWait(s, a)).toBe(true); expect(availableKind(s, a)).toBeNull(); expect(typeof openNegotiation(s, a.id)).toBe('string'); expect(activeNeg(s, a.id)).toBeUndefined();
  go(s, '11-11'); expect(faWait(s, a)).toBe(false); expect(activeNeg(s, a.id)?.kind).toBe('FA'); expect(a.contract).toBeNull();
  for (const t of ['공시', '승인 선수', 'FA 시장 개장']) expect(s.news.some((n) => n.title.includes(t)), t).toBe(true);
  const f = faNow(s)!; expect(f.n).toBe(f.list.filter((e) => ['협상', '계약', '해외'].includes(e.st) && !e.trip).length); expect(f.list.filter((e) => e.tag === '최대어').length).toBeLessThanOrEqual(3);
  // 화면에 나오는 자료에는 숨은 값이 없다
  expect(JSON.stringify(f)).not.toMatch(/"pot"/);
});

test('등급은 최근 3년 평균 연봉, 재자격, 나이로 매긴다', () => {
  const s = make(5), p = best(s), t = p.teamId!; p.career = [1, 2, 3].map((k) => ({ year: s.year - k, teamId: t, regDays: 180, salary: 10000 * k, awards: [] }));
  expect(pay3(s, p)).toBe(15000); expect(gradeOf(s, p, t, 9e6, false)).toBe('A'); expect(gradeOf(s, p, t, 9e6, true)).toBe('B'); expect(gradeOf(s, p, t, MIN_SALARY, true)).toBe('B');
  p.faN = 2; expect(gradeOf(s, p, t, 9e6, true)).toBe('C'); p.faN = 1; p.faG = 'C'; expect(gradeOf(s, p, t, 9e6, true)).toBe('C');
  p.birthYear = s.year - 35; expect(gradeOf(s, p, t, 9e6, false)).toBe('C');
  // FA와 다년 계약 선수는 순위에서 빠진다
  const u = make(5), q = best(u), rest = pros(u).filter((x) => x.id !== q.id && x.teamId === q.teamId); for (const x of rest) { x.career = []; x.contract!.salary = 90000; x.contract!.type = '다년'; } expect(gradeOf(u, q, q.teamId!, 80000, false)).not.toBe('C');
});

test('영입 한도와 등급 보상이 계약에 적용되고, 규정에 어긋나는 계약은 막힌다', () => {
  expect([1, 10, 11, 20, 21, 30, 31].map(faQuota)).toEqual([1, 1, 2, 2, 3, 3, 4]);
  const s = make(6); s.date = `${s.year}-11-08`; const p = mine(s, ready(s, best(s))); listFa(s); s.inbox = []; faEntry(s, p.id)!.st = '신청'; s.date = `${s.year}-11-10`; approveFa(s); s.date = `${s.year}-11-12`; s.fa!.told = true;
  p.hadFa = false; delete p.faN;
  const from = p.fa!.from, to = TEAMS.find((t) => t.id !== from)!.id, f = s.fa!; f.n = 8; p.fa!.grade = 'A'; expect(faLimit(s)).toBe(1);
  expect(compOf(s, p, to)).toBe('A'); expect(compOf(s, p, from)).toBeNull();
  const spare: FaEntry = { ...f.list[0], pid: 'x', from, deal: { t: to, y: 1, bonus: 0, salary: 1, inc: 0, total: 1, d: s.date }, st: '계약' }; f.list.push(spare);
  expect(faTaken(s, to)).toHaveLength(1); expect(quotaBlock(s, p, to)).toMatch(/한도 1명/); expect(canSign(s, p, to)).toBe(false); expect(canSign(s, p, from)).toBe(true); expect(makeOffer(s, p, 'FA', to, 1)).toBeNull();
  for (const t of Object.values(s.teams)) t.cap *= 2;
  const n = createNegotiation(s, p, 'FA', s.year + 1), o = { teamId: to, interest: 80, salary: 60000, years: 4, bonus: 80000, incentive: 0, ceiling: 90000, maxYears: 4, final: false, agreed: false, expires: addDays(s.date, 30) }; n.offers = [o]; n.want = 1000;
  expect(signDeal(s, n.id, to)).toMatchObject({ ok: false }); expect(p.contract).toBeNull();
  // 한도를 채운 구단의 제안은 다음 날 사라진다
  updateNegotiations(s); expect(n.offers.some((x) => x.teamId === to)).toBe(false); expect(n.status).toBe('진행');
  f.list = f.list.filter((e) => e.pid !== 'x'); n.no = []; n.offers = [{ ...o }]; const size = pros(s).filter((x) => x.teamId === from).length, ours = clients(s).map((x) => [x.id, x.teamId]);
  const r = signDeal(s, n.id, to); expect(r.ok, r.msg).toBe(true);
  expect(p).toMatchObject({ teamId: to, faN: 1, faG: 'A' }); expect(p.fa).toBeUndefined(); expect(faEntry(s, p.id)).toMatchObject({ st: '계약', deal: { t: to, y: 4, salary: 60000, bonus: 80000, total: 320000 } });
  const news = s.news.find((x) => x.title.includes('FA 보상'))!; expect(news).toBeTruthy();
  const moved = pros(s).filter((x) => x.compAt === s.date); expect(moved.length).toBeLessThanOrEqual(1); if (moved[0]) { expect(moved[0].teamId).toBe(from); expect(moved[0].agencyId).not.toBe('me'); expect(pros(s).filter((x) => x.teamId === from).length).toBe(size + 1); }
  expect(ours.filter(([id]) => id !== p.id).every(([id, t]) => s.players[id!].teamId === t)).toBe(true);
  expect(s.faLog!.find((x) => x.pid === p.id && x.by === 'me')).toMatchObject({ total: 320000, from, t: to });
});

test('구단은 부상, 같은 포지션 계약, 재건 계획을 따지고 까닭을 보여 준다', () => {
  const s = make(7); s.date = `${s.year}-11-12`; const p = ready(s, best(s)); s.fa = { y: s.year, n: 25, told: true, list: [] }; declareFa(s, p); expect(faEntry(s, p.id)!.st).toBe('협상');
  const t = TEAMS.find((x) => x.id !== p.fa!.from)!.id, was = clubInterest(s, p, t);
  p.injuries = [{ name: '무릎', from: `${s.year}-05-01`, days: 150 }]; expect(faEdge(s, p, t).some((x) => x.text.includes('부상'))).toBe(true);
  s.fa.list.push({ ...s.fa.list[0], pid: 'y', deal: { t, y: 4, bonus: 0, salary: 1, inc: 0, total: 1, d: s.date }, st: '계약' }); expect(faEdge(s, p, t).some((x) => x.text.includes(p.pos))).toBe(true);
  if (was < 98) expect(clubInterest(s, p, t)).toBeLessThan(was);
  const l = faClubs(s, p); expect(l).toHaveLength(10); expect(l.every((c) => c.why.length > 0)).toBe(true); // 대어에게는 여러 구단이 몰리지만, 평범한 선수에게는 나서지 않는 구단이 더 많다
  const q = ready(s, best(s, pros(s).filter((x) => ageOf(s, x) <= 32 && ageOf(s, x) >= 26).length - 5)); declareFa(s, q); expect(faClubs(s, q).filter((c) => c.v < 46 || c.block).length).toBeGreaterThan(3);
});

test('미계약 선수: 전략은 활동력을 쓰고, 계약을 맺지 않으며, 일주일에 한 번만 바꾼다', () => {
  const s = make(8); s.date = `${s.year}-11-12`; const p = mine(s, ready(s, best(s))); s.fa = { y: s.year, n: 25, told: true, list: [] }; declareFa(s, p); const n = createNegotiation(s, p, 'FA', s.year + 1);
  expect(stratBlock(s, p, 'cut')).toMatch(/12월/); s.date = `${s.year}-12-10`; s.agency.ap = 9; p.trust = 100; p.personality = '낙천'; const want = n.want;
  let r = strategy(s, p.id, 'cut'); expect(s.agency.ap).toBe(8); expect(r.ok ? n.want < want : n.want === want).toBe(true); expect(stratBlock(s, p, 'short')).toMatch(/부터/);
  for (let i = 0; i < 12 && !faEntry(s, p.id)!.short; i++) { s.date = addDays(s.date, 7); s.agency.ap = 9; r = strategy(s, p.id, 'short'); }
  expect(faEntry(s, p.id)!.short).toBe(true); expect(n.wantYears).toBe(1); for (const t of TEAMS) { const o = makeOffer(s, p, 'FA', t.id, 1); if (o) expect(o.maxYears).toBeLessThanOrEqual(2); }
  expect([p.contract, p.status, n.status]).toEqual([null, '무소속', '진행']);
});

test('한 해 시장: 다른 회사 선수는 계약하거나 미계약으로 남고, 한도와 장부가 지켜지며, 저장해도 그대로다', () => {
  const s = make(9); s.date = `${s.year}-11-07`; for (let k = 0; k < 24; k++) ready(s, best(s, k * 2)); const cash = s.ledger.length;
  go(s, '11-11'); const f = faNow(s)!; expect(f.n!).toBeGreaterThan(10); const lim = faLimit(s); expect(f.list.some((e) => e.eye?.length)).toBe(true);
  go(s, '02-20'); expect(faNow(s)).toBe(f); const done = f.list.filter((e) => e.deal); expect(done.length).toBeGreaterThan(f.n! * 0.5);
  for (const t of TEAMS) expect(faTaken(s, t.id).length).toBeLessThanOrEqual(lim);
  for (const e of done.filter((x) => x.st === '계약')) { const p = s.players[e.pid]; if (p) { expect(p.fa).toBeUndefined(); expect(p.faMarket).toBeUndefined(); } expect(e.deal!.total).toBeGreaterThanOrEqual(MIN_SALARY); }
  expect(done.some((e) => e.deal!.t !== e.from)).toBe(true); expect(done.some((e) => e.deal!.t === e.from)).toBe(true); expect(f.list.every((e) => faState(s, e).length > 0)).toBe(true);
  expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length); expect(s.ledger.length).toBeGreaterThanOrEqual(cash);
  const r = fromJson(toJson(s), 1); expect([r.fa, r.faLog]).toEqual([s.fa, s.faLog]);
}, 60000);

test('이전 저장: 이미 나온 FA로 명단을 만들고, 계약은 바꾸지 않는다', () => {
  const s = make(10); s.date = `${s.year}-12-20`; const p = ready(s, best(s)), q = best(s, 4), con = JSON.stringify(q.contract); declareFa(s, p); delete p.fa; delete s.fa; delete s.faLog;
  ensureFa(s); expect(s.fa!.list.map((e) => e.pid)).toEqual([p.id]); expect(p.fa).toMatchObject({ y: s.year, from: p.formerTeam }); expect(signBlock(s, p, p.formerTeam!)).toBeNull(); expect(JSON.stringify(q.contract)).toBe(con); expect(s.faLog!.length).toBeGreaterThan(0);
  const y = make(10); y.date = `${y.year}-11-08`; openFaMarket(y); const k = y.fa!.list.length; openFaMarket(y); expect(y.fa!.list.length).toBe(k); for (const e of y.fa!.list) expect(canDeclareFa(y, y.players[e.pid])).toBe(true); expect(faDay(y)).toBeNull();
});

test('미국·일본의 현지 선수는 리그가 정한 시즌을 채워야 다른 구단과 협상한다', () => {
  const s = make(11); fillNatives(s); s.date = `${s.year}-11-10`; const l = Object.values(s.players).filter((p) => isNative(p) && p.status === '해외' && p.agencyId !== 'me');
  const held = l.filter((p) => osHold(s, p)), free = l.filter((p) => !osHold(s, p)); expect(held.length).toBeGreaterThan(0); expect(free.length).toBeGreaterThan(0); for (const p of held) expect(ageOf(s, p)).toBeLessThan(30);
  const p = mine(s, held[0]); p.contract!.endYear = s.year; const n = createNegotiation(s, p, '해외', s.year + 1); expect(n.offers.every((o) => o.teamId === p.overseas)).toBe(true); expect(n.log.some((x) => x.text.includes('재계약'))).toBe(true);
  (n.no ??= []).push(p.overseas!); expect(osHold(s, p)).toBeNull();
});
test('선수 화면에서 FA를 미리 신청하고 취소할 수 있고, 11월 8일에는 다시 묻지 않는다', () => {
  const s = newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed: 77 });
  const l = Object.values(s.players).filter((x) => x.status === '프로' && x.nationality === '대한민국' && !x.hadFa && x.ovr >= 62).slice(0, 4);
  for (const x of l) { x.agencyId = 'me'; x.agent = { since: s.date, end: '2030-12-31', fee: 5 }; x.college = false; x.faService = 8; x.service = 8; x.nextContract = null; x.contract = { ...x.contract!, startYear: 2027, endYear: 2027 }; }
  const [a, b, c, d] = l;
  c.faService = 6; d.contract!.endYear = 2029; s.date = '2027-11-05';
  expect(faBlock(s, c)).toMatch(/2시즌/); expect(faBlock(s, d)).toMatch(/2029년/); expect(applyFa(s, c.id, true).ok).toBe(false);
  expect(applyFa(s, a.id, true).ok).toBe(true); expect(applyFa(s, a.id, true).ok).toBe(false); expect(faAsked(s, a)).toBe(true);
  expect(applyFa(s, b.id, true).ok).toBe(true); expect(applyFa(s, b.id, false).ok).toBe(true); expect(faAsked(s, b)).toBe(false);
  s.date = '2027-11-08'; listFa(s);
  const asked = () => s.inbox.filter((i) => i.type === 'faDeclare').map((i) => i.playerId);
  expect(asked()).toEqual([b.id]); expect(faAsked(s, a)).toBe(true); expect(a.status).toBe('프로');
  // 공시 뒤에도 승인 전날까지 신청하고 취소할 수 있다
  expect(applyFa(s, b.id, true).ok).toBe(true); expect(asked()).toEqual([]);
  expect(applyFa(s, b.id, false).ok).toBe(true); expect(faAsked(s, b)).toBe(false);
  s.date = '2027-11-10'; approveFa(s);
  expect([a.status, a.faMarket, b.status]).toEqual(['무소속', true, '프로']); expect(faBlock(s, b)).toMatch(/끝남/);
});
