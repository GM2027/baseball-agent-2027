/** 고교야구 대회, 신인 드래프트, 미지명 선수의 진로 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { GameState, Player } from '../src/engine/types';
import { nextDay, resolveInbox } from '../src/engine/advance';
import { refuseRookie } from '../src/engine/offseason';
import { askPath, board, closeJoin, clubPlans, draftScore, eligible, expectAt, expectText, resolvePath, runDraft, toFree } from '../src/engine/draft';
import { RULES_BASE } from '../src/engine/data/teams';
import { recruitFactors, wishes } from '../src/engine/recruiting';
import { activeNeg, holdBlock, holdTalk, openNegotiation, signDeal } from '../src/engine/negotiation';
import { bodyOf, pitchOf } from '../src/engine/profile';
import { startRelation } from '../src/engine/relations';
import { addYears } from '../src/engine/util';
import { upgrade } from '../src/save/migrate';
import { decide, play } from './bot';
import { scoutAgain, startMission } from '../src/engine/recruiting';

const make = (seed: number) => newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed });
const sign = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; startRelation(s, p); return p; };
/** 결재만 하고 날짜를 넘긴다 */
const until = (s: GameState, date: string) => { while (s.date < date && !s.gameOver) { decide(s); if (!nextDay(s).moved) throw new Error('막힘'); } };

test('고교야구 대회: 한 해 세 번 열리고 성적이 학교 기록과 대회 기록에 남는다', () => {
  const s = make(11); s.agency.cash = 1e6;
  until(s, '2027-05-05');
  const before = structuredClone(s.players);
  until(s, '2027-05-20');
  const c = s.cups[0];
  expect([s.cups.length, c.name, c.games.length, c.next, c.lines]).toEqual([1, '청람기', 15, undefined, undefined]);
  expect(c.games.every((g) => g.as !== g.bs)).toBe(true);
  const last = c.games.at(-1)!; expect(last.r).toBe(3); expect(c.win).toBe(last.as > last.bs ? last.a : last.b); expect([last.a, last.b]).toContain(c.lose);
  const mvp = s.players[c.best[0].pid]; expect(mvp.school!.name).toBe(c.win); expect(mvp.cups!.at(-1)).toMatchObject({ y: 2027, n: '청람기', r: '우승', mvp: true });
  // 그해 학교 기록에도 더해지고, 잠재력과 성장 속도는 그대로다
  expect((mvp.minorBat?.pa ?? 0) + (mvp.minorPit?.bf ?? 0)).toBeGreaterThan(0);
  for (const x of c.best) { expect(s.players[x.pid].pot).toBe(before[x.pid].pot); expect(s.players[x.pid].dev).toBe(before[x.pid].dev); }
  until(s, '2027-09-01');
  expect(s.cups.map((x) => x.name)).toEqual(['태양배', '백호기', '청람기']);
  expect(s.finds.filter((f) => f.by === '대회').length).toBeLessThanOrEqual(3);
});

test('드래프트: 공개 정보로만 예상하고, 지명은 80명이며, 다시 실행해도 바뀌지 않는다', () => {
  const s = make(12); s.agency.cash = 1e6;
  until(s, '2027-09-05');
  const list = board(s); expect(list.length).toBeGreaterThan(80); expect(list.every((p) => eligible(p, 2027))).toBe(true);
  // 숨은 값이 바뀌어도 예상 순번은 그대로다
  const t = structuredClone(s); for (const p of Object.values(t.players)) p.pot = 95; expect(board(t).map((p) => p.id)).toEqual(list.map((p) => p.id)); expect(clubPlans(t).map((x) => x.likes.map((p) => p.id))).toEqual(clubPlans(s).map((x) => x.likes.map((p) => p.id)));
  expect(clubPlans(s)).toHaveLength(10); expect(clubPlans(s).every((x) => x.needs.length === 3 && x.likes.length === 5)).toBe(true);
  expect([expectText(expectAt(0)), expectText([3, 9]), expectText(expectAt(200))]).toEqual(['1라운드', '3라운드 이후 또는 미지명', '지명 불투명']);
  const me = sign(s, list[0]);
  until(s, '2027-09-07'); expect(s.inbox.length + s.news.length).toBeGreaterThan(0);
  until(s, '2027-09-13');
  const D = s.draft!; expect([D.year, D.picks.length, D.seen]).toEqual([2027, RULES_BASE.rounds * 10, undefined]);
  expect(new Set(D.picks.map((x) => x.id)).size).toBe(80);
  expect(D.picks.every((x) => s.players[x.id]?.draft?.teamId === x.t && s.players[x.id].draft!.round === x.r)).toBe(true);
  expect(draftScore(s).reduce((n, x) => n + x.n, 0)).toBe(D.picks.filter((x) => x.by).length);
  const mine = D.picks.find((x) => x.id === me.id); expect(mine?.by).toBe('me');
  const snap = JSON.stringify(D); runDraft(s); expect(JSON.stringify(s.draft)).toBe(snap);
  // 예상과 실제가 어느 정도 맞는다
  expect(D.picks.filter((x) => x.r === 1 && x.ex[0] <= 3).length).toBeGreaterThanOrEqual(5);
});

test('미지명: 선수가 진로를 정하고, 독립리그에서 뛰다 다음 드래프트에 다시 나올 수 있다', () => {
  const s = make(14); s.agency.cash = 1e6;
  until(s, '2027-09-12');
  // 지명받기 어려운 고교 3학년을 소속 선수로 둔다
  const low = Object.values(s.players).filter((p) => eligible(p) && p.school!.level === '고교').sort((a, b) => a.pot + a.ovr - b.pot - b.ovr).slice(0, 3).map((p) => sign(s, p));
  decide(s); nextDay(s);
  const asks = s.inbox.filter((i) => i.type === 'path'); expect(asks.length).toBe(3); expect(asks.every((i) => i.blocking && i.options.length === 4)).toBe(true);
  expect(nextDay(s).moved).toBe(false); expect(s.draft!.out).toHaveLength(3);
  const [a, b, c] = low.map((p) => asks.find((i) => i.playerId === p.id)!);
  for (const p of low) p.trust = 100;
  for (const [it, opt] of [[a, 'college'], [b, 'indie'], [c, 'test']] as const) { it.data!.wish = opt; expect(resolveInbox(s, it.id, opt).ok).toBe(true); }
  expect(low[0].school).toMatchObject({ level: '대학', grade: 0 }); expect([low[1].status, low[1].retry, !!low[1].indie]).toEqual(['무소속', 2028, true]); expect([low[2].status, low[2].retry]).toEqual(['무소속', undefined]);
  // 재도전: 다음 해 명단에 오르고, 지명되면 신인 계약 협상이 열린다
  const p = low[1]; s.year = 2028; s.date = '2028-09-12'; s.done = {}; p.pot = 95; p.ovr = 70;
  expect(board(s)).toContain(p);
  runDraft(s);
  expect(p.draft).toMatchObject({ year: 2028, by: 'me' }); expect([p.status, p.retry, p.indie]).toEqual(['아마추어', undefined, undefined]);
  const n = activeNeg(s, p.id) ?? openNegotiation(s, p.id); expect(typeof n !== 'string' && n.kind).toBe('신인');
  // 신뢰가 낮아도 고른 길로 가고, 화면에서 본 학교와 구단으로 간다. 이름이 없는 예전 안내도 처리한다
  for (const opt of ['college', 'indie', 'stay'] as const) for (const legacy of [false, true]) {
    const t = make(100), q = sign(t, Object.values(t.players).find((v) => eligible(v) && v.school!.level === '고교')!); q.trust = 10; askPath(t, q);
    const it = t.inbox.find((i) => i.type === 'path')!, { college, club } = it.data!; if (legacy) it.data = { wish: 'test' };
    expect(it.options.find((v) => v.id === opt)!.hint).toContain(opt === 'college' ? college : club); resolvePath(t, it, opt);
    if (opt === 'college') { expect(q.school!.level).toBe('대학'); if (!legacy) expect(q.school!.name).toBe(college); } else { expect([q.status, q.school, q.retry]).toEqual(['무소속', undefined, opt === 'indie' ? t.year + 1 : undefined]); expect(q.indie).toBeTruthy(); if (!legacy) expect(q.indie).toBe(club); }
  }
}, 30000);

test('신인 계약이 결렬된 고교생도 대학과 독립리그 가운데 고르고, 다른 미지명 선수는 대학과 독립리그로 나뉜다', () => {
  const s = make(15); until(s, '2027-09-12'); const top = sign(s, board(s).find((p) => p.school?.level === '고교')!), kids = Object.values(s.players).filter((p) => eligible(p) && p.school!.level === '고교' && p.agencyId !== 'me');
  runDraft(s); expect(top.draft).toBeTruthy();
  const left = kids.filter((p) => !p.draft && s.players[p.id] && !p.entry), college = left.filter((p) => p.school?.level === '대학'), ind = left.filter((p) => p.status === '무소속');
  expect(college.length).toBeGreaterThan(0); expect(ind.length).toBeGreaterThan(0); expect(ind.every((p) => p.indie)).toBe(true);
  refuseRookie(s, top); const it = s.inbox.find((i) => i.type === 'path' && i.playerId === top.id)!; expect([it.blocking, it.options.map((x) => x.id)]).toEqual([true, ['college', 'indie']]); expect(top.school!.level).toBe('고교');
  expect(resolveInbox(s, it.id, 'indie').ok).toBe(true); expect([top.status, top.retry, !!top.indie]).toEqual(['무소속', 2028, true]);
}, 30000);

test('보호자 동의, 신체와 구종, 이전 저장', () => {
  const s = make(14), kid = Object.values(s.players).find((p) => p.school?.level === '고교' && !p.agencyId)!, w = wishes(s, kid);
  const v = () => recruitFactors(s, kid, w.fee, w.years).find((x) => x.name === '보호자 동의')!.v;
  const cold = v(); kid.tie = 30; expect(v()).toBeGreaterThan(cold);
  const pro = Object.values(s.players).find((p) => p.status === '프로' && !p.agencyId)!; expect(recruitFactors(s, pro, 5, 2).some((x) => x.name === '보호자 동의')).toBe(false);
  for (const p of Object.values(s.players)) { const b = bodyOf(p); expect(b.cm).toBeGreaterThan(163); expect(b.cm).toBeLessThan(202); expect(b.kg).toBeGreaterThan(60); expect(b.kg).toBeLessThan(125); const t = pitchOf(p, false); expect(!!t).toBe(p.pos === 'SP' || p.pos === 'RP'); }
  const old = structuredClone(s) as Partial<GameState>; old.version = 10; delete old.cups; delete old.draft;
  const u = upgrade(old); expect([u.cups, u.draft, u.version]).toEqual([[], undefined, s.version]); expect(u.agency.cash).toBe(s.agency.cash);
  play(u, 280); expect(u.cups).toHaveLength(3); expect(u.draft!.picks.length).toBe(80);
  const lost = Object.values(u.players).find((p) => p.status === '무소속')!; toFree(u, lost); expect(lost.contract).toBeNull();
}, 60000);

test('드래프트 기록, 계약금 협상 보류, 입단식 기사가 이어진다', () => {
  const s = make(15); s.agency.cash = 1e6; until(s, '2027-09-12');
  const list = board(s), pool = list.length, star = sign(s, list[0]); sign(s, list.at(-1)!);
  decide(s); nextDay(s);
  const D = s.draft!, x = D.picks.find((y) => y.id === star.id)!;
  expect(D.picks.length + D.left!.length).toBe(pool); expect(new Set([...D.picks, ...D.left!].map((y) => y.id)).size).toBe(pool);
  expect(x.up).toBeGreaterThan(0); expect(D.rep).toBeCloseTo(D.picks.reduce((n, y) => n + (y.up ?? 0), 0), 1);
  expect(JSON.stringify(D)).not.toContain('"pot"');
  const n = (activeNeg(s, star.id) ?? openNegotiation(s, star.id)) as Exclude<ReturnType<typeof openNegotiation>, string>, o = n.offers[0]; expect(n.kind).toBe('신인');
  const was = o.bonus, cash = s.agency.cash; expect(holdTalk(s, n.id).ok).toBe(true); expect(holdBlock(s, n)).toBe('보류는 한 번만 가능'); expect([star.contract, s.agency.cash]).toEqual([null, cash]);
  for (let i = 0; i < 13; i++) { for (const it of s.inbox.filter((i2) => i2.blocking)) resolveInbox(s, it.id, it.options.find((q) => q.primary)?.id ?? it.options[0].id); nextDay(s); }
  if (n.status === '진행') { expect(n.talk!.hold).toBeUndefined(); expect(o.bonus).toBeGreaterThanOrEqual(was); n.want = n.floor = 1; s.legacy.queue = []; expect(signDeal(s, n.id, o.teamId).ok).toBe(true); }
  expect(s.legacy.queue[0]).toEqual({ type: 'join', id: [star.id, x.t, star.contract!.bonus, x.r, x.n].join('|') });
  const c = s.agency.cash; closeJoin(s); closeJoin(s); expect(s.legacy.queue.some((q) => q.type === 'join')).toBe(false); expect(s.news.filter((y) => y.title.endsWith('입단식'))).toHaveLength(1); expect(s.agency.cash).toBe(c);
}, 30000);

test('스카우팅은 한 달에 한 번 할 수 있다', () => {
  const s = make(16); s.agency.cash = 1e6; s.agency.ap = 10; s.date = '2027-01-31';
  expect(startMission(s, '고교').ok).toBe(true); expect(scoutAgain(s)).toBe('2027-02-28'); s.missions = [];
  expect(startMission(s, '대학').ok).toBe(false); s.date = '2027-02-27'; expect(startMission(s, '고교').ok).toBe(false);
  s.date = '2027-02-28'; expect(scoutAgain(s)).toBeNull(); expect(startMission(s, '대학').ok).toBe(true);
});
