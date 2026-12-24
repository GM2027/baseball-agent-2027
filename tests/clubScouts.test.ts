/** 구단 스카우트: 조사, 예상 POT의 정확도, 드래프트와 관심도 연동, 보고서 비공개 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay, resolveInbox } from '../src/engine/advance';
import type { GameState, Player } from '../src/engine/types';
import { addDays, ageOf } from '../src/engine/util';
import { askReport, clubReport, ensureScouts, errorOf, eyesOn, guessPot, potSeen, reportBlock, scoutHint, scoutOrgs, SCOUTS, scoutWeek } from '../src/engine/clubScouts';
import { board, recoClubs, runDraft } from '../src/engine/draft';
import { clubInterest } from '../src/engine/negotiation';
import { addClubRel, clubRel, startRelation } from '../src/engine/relations';
import { TEAMS } from '../src/engine/data/teams';
import { fromJson, toJson } from '../src/save/db';

const make = (seed = 3) => newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed });
const mine = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addDays(s.date, 1500), fee: 5 }; p.trust = 80; startRelation(s, p); return p; };
const weeks = (s: GameState, n: number) => { for (let i = 0; i < n; i++) { s.date = addDays(s.date, 7); scoutWeek(s); } };
const files = (s: GameState) => TEAMS.flatMap((t) => Object.entries(s.clubScout![t.id].f).map(([id, f]) => ({ t: t.id, id, f })));

test('구단마다 조직을 두고, 맡긴 기간이 지나야 예상 POT이 나온다', () => {
  const s = make(); expect(Object.keys(s.clubScout!)).toHaveLength(10); s.date = `${s.year}-03-02`; for (const o of Object.values(s.clubScout!)) o.f = {};
  scoutWeek(s); const l = files(s); expect(l.length).toBe(Object.values(s.clubScout!).reduce((n, o) => n + o.men, 0)); expect(l.every((x) => x.f.e === undefined && x.f.n >= 21 && x.f.n <= 42 && x.f.k === '신인')).toBe(true);
  // 조사 중인 선수는 공개된 사실로만 짐작한다
  const a = l[0], p = s.players[a.id]; expect(potSeen(s, a.t, p)).toBe(guessPot(s, p)); const was = guessPot(s, p); p.pot = Math.min(96, p.pot + 15); expect(guessPot(s, p)).toBe(was);
  weeks(s, 6); expect(s.clubScout![a.t].f[a.id].e).toBeGreaterThanOrEqual(p.ovr); expect(potSeen(s, a.t, p)).toBe(Math.max(p.ovr, s.clubScout![a.t].f[a.id].e!));
  for (const o of Object.values(s.clubScout!)) expect(Object.values(o.f).filter((f) => f.e === undefined).length).toBeLessThanOrEqual(o.men);
});

test('능력이 좋고 오래 볼수록 정확하다', () => {
  expect(errorOf(85, 28)).toBeLessThan(errorOf(45, 28)); expect(errorOf(60, 42)).toBeLessThan(errorOf(60, 21));
  const err = (skill: number) => { let n = 0, sum = 0; for (const seed of [3, 4]) { const s = make(seed); s.date = `${s.year}-03-02`; for (const o of Object.values(s.clubScout!)) { o.f = {}; o.skill = skill; } weeks(s, 22); for (const x of files(s)) if (x.f.e !== undefined) { n++; sum += Math.abs(x.f.e - s.players[x.id].pot); } } expect(n).toBeGreaterThan(200); return sum / n; };
  const good = err(88), bad = err(42), s = make(3), guess = board(s).reduce((n, p) => n + Math.abs(guessPot(s, p) - p.pot), 0) / board(s).length;
  expect(good).toBeLessThan(bad * 0.65); expect(bad).toBeLessThan(guess * 1.05);
});

test('드래프트와 젊은 선수의 관심도는 실제 POT이 아니라 구단의 평가를 따른다', () => {
  const s = make(5); s.date = `${s.year}-03-02`; weeks(s, 27); const t = TEAMS[0].id, p = Object.values(s.players).find((x) => x.status === '무소속' && ageOf(s, x) <= 24)!;
  delete s.clubScout![t].f[p.id]; const base = clubInterest(s, p, t), pot = p.pot; p.pot = 96; expect(clubInterest(s, p, t)).toBe(base); p.pot = pot;
  s.clubScout![t].f[p.id] = { d: s.date, n: 28, k: '국내', e: 94, o: p.ovr, end: s.date }; expect(clubInterest(s, p, t)).toBeGreaterThanOrEqual(base); expect(scoutHint(s, p, t)!.text).toContain('좋음');
  s.date = `${s.year}-09-13`; const pots = new Map(board(s).map((x) => [x.id, x.pot])); runDraft(s); const picks = s.draft!.picks, avg = (l: typeof picks) => l.reduce((n, x) => n + pots.get(x.id)!, 0) / l.length;
  // 앞에서 뽑힌 선수가 평균은 더 낫지만, 빗나가는 지명도 나온다
  const top = avg(picks.filter((x) => x.r <= 2)), low = avg(picks.filter((x) => x.r >= 8)); expect(top).toBeGreaterThan(low + 3); expect(Math.max(...picks.filter((x) => x.r >= 4).map((x) => pots.get(x.id)!))).toBeGreaterThan(Math.min(...picks.filter((x) => x.r === 1).map((x) => pots.get(x.id)!)));
});

test('보고서는 저절로 보이지 않고, 우리 선수만 관계가 좋은 구단에 요청해 볼 수 있다', () => {
  const s = make(6); s.date = `${s.year}-03-02`; weeks(s, 8); const x = files(s).find((f) => f.f.e !== undefined)!, p = s.players[x.id];
  expect(reportBlock(s, p, x.t)).toMatch(/계약한 선수만/); expect(askReport(s, p.id, x.t).ok).toBe(false); expect(clubReport(s, p, x.t)).toBeNull();
  mine(s, p); expect(clubReport(s, p, x.t)).toBeNull(); expect(eyesOn(s).some((e) => e.p === p && e.t === x.t)).toBe(true); addClubRel(s, x.t, 50 - clubRel(s, x.t)); expect(reportBlock(s, p, x.t)).toMatch(/관계/);
  addClubRel(s, x.t, SCOUTS.rel + 5 - clubRel(s, x.t)); s.agency.ap = 3; expect(askReport(s, p.id, x.t).ok).toBe(true); expect(s.agency.ap).toBe(2); expect(askReport(s, p.id, x.t).ok).toBe(false); expect(s.agency.ap).toBe(2);
  const r = clubReport(s, p, x.t)!; expect(r).toMatchObject({ guess: x.f.e, ovr: x.f.o }); expect([r.good.length, r.bad.length]).toEqual([2, 2]); expect(r.value).toBeGreaterThan(0);
  p.agencyId = null; expect(clubReport(s, p, x.t)).toBeNull();
  // 조직 현황과 추천 화면에는 숫자로 된 평가가 나오지 않는다
  expect(JSON.stringify(scoutOrgs(s))).not.toContain('"e"'); mine(s, p); for (const c of recoClubs(s, p)) for (const w of c.why) expect(w).not.toMatch(/\d\d/);
});

test('한 해를 보내도 보고서가 쌓이기만 하지 않고, 이전 저장도 열린다', () => {
  const s = make(7); for (let i = 0; i < 430; i++) { for (const it of [...s.inbox]) if (it.blocking) resolveInbox(s, it.id, it.options[0].id); nextDay(s); }
  const l = files(s); expect(l.length).toBeGreaterThan(80); for (const o of Object.values(s.clubScout!)) expect(Object.keys(o.f).length).toBeLessThanOrEqual(SCOUTS.files + o.men);
  expect(l.every((x) => s.players[x.id] && s.players[x.id].status !== '은퇴' || x.f.e !== undefined)).toBe(true); expect(new Set(l.map((x) => x.f.k)).size).toBeGreaterThan(1);
  expect(fromJson(toJson(s), 1).clubScout).toEqual(s.clubScout);
  s.date = `${s.year}-07-06`; delete s.clubScout; ensureScouts(s); expect(files(s).filter((x) => x.f.e !== undefined).length).toBeGreaterThan(50);
}, 60000);
