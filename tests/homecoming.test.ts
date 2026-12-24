/** 해외 진출 유형과 국내 복귀 규정, 복귀 업무 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { FaGrade, GameState, OsTrip, Player, TripKind } from '../src/engine/types';
import { MIN_SALARY } from '../src/engine/data/config';
import { TEAMS } from '../src/engine/data/teams';
import { leagueOf } from '../src/engine/data/overseas';
import { eligible, runDraft, toFree } from '../src/engine/draft';
import { freeAgain, returnHome } from '../src/engine/overseas';
import { nextDay } from '../src/engine/advance';
import { monthlyTip } from '../src/engine/gems';
import { leave } from '../src/engine/recruiting';
import { retireAndRelease, winterMarket } from '../src/engine/offseason';
import { seekBlock, seekOffers } from '../src/engine/bids';
import { allowed, withPlan } from '../src/engine/options';
import { negoName } from '../src/engine/dealName';
import { activeNeg, annual, availableKind, bargain, createNegotiation, makeOffer, npcSign, pushTerms, reopenBlock, signDeal, updateNegotiations } from '../src/engine/negotiation';
import { pitchBlock, pitchClub, requestTest } from '../src/engine/rehire';
import { startRelation } from '../src/engine/relations';
import { actHome, askHome, homeActs, homeClubs, homeDay, homeOf, homeStage } from '../src/engine/homecoming';
import { canSign, compPick, ensureTrips, gradeOf, homeRule, openTrip, signBlock, tripOf } from '../src/engine/trip';
import { faLeft } from '../src/engine/value';
import { applyEdit } from '../src/engine/editor';
import { addDays, addYears } from '../src/engine/util';
import { fromJson, toJson } from '../src/save/db';

const make = (seed = 31) => { const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed }); s.agency.scope = 2; s.agency.ap = 20; return s; };
const own = (s: GameState, p: Player) => { Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: addYears(s.date, 12), fee: 5 }, trust: 90 }); startRelation(s, p); return p; };
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.contract && p.service >= 1 && !p.nextContract).sort((a, b) => b.ovr - a.ovr);
/** 해외에서 뛰는 우리 선수를 원하는 진출 유형으로 만든다 */
function abroad(s: GameState, k: TripKind, x: Partial<OsTrip> = {}, i = 6) {
  const p = own(s, pros(s)[i]), home = p.teamId!, from = k === 'direct' || k === 'undrafted' ? undefined : home;
  Object.assign(p, { status: '해외', overseas: 'JPL-TK', teamId: null, birthYear: s.year - 27, personality: '성실', favTeams: [], contract: { type: '해외', teamId: 'JPL-TK', salary: 60000, startYear: s.year, endYear: s.year, bonus: 0, incentive: 0, signedOn: s.date }, adapt: { at: 'JPL', v: 60 }, trip: { k, d: `${s.year - 2}-12-01`, ...(from ? { from } : {}), ...x } });
  if (from) p.homeTeam = from; else { delete p.homeTeam; delete p.draft; delete p.entry; p.service = 0; p.career = []; }
  return { p, home };
}
const finish = (s: GameState, p: Player) => { s.date = `${s.year}-11-08`; p.contract!.endYear = s.year; returnHome(s, toFree); };
const clubs = (s: GameState, p: Player) => TEAMS.filter((t) => canSign(s, p, t.id)).map((t) => t.id);

test('떠날 때의 신분으로 다섯 유형을 나누고, 해외에서 해외로 옮겨도 처음 유형을 이어 간다', () => {
  const s = make(), [a, b, c] = pros(s), [kid, no] = Object.values(s.players).filter((p) => p.status === '아마추어' && p.nationality === '대한민국'); no.status = '무소속'; delete no.draft; delete no.entry;
  openTrip(s, a); expect(a.trip).toMatchObject({ k: 'posting', from: a.teamId });
  b.formerTeam = b.teamId!; b.faMarket = true; toFree(s, b); openTrip(s, b); expect(b.trip).toMatchObject({ k: 'fa', from: b.formerTeam }); expect(['A', 'B', 'C']).toContain(b.trip!.grade);
  const club = c.teamId; toFree(s, c); c.formerTeam = club!; openTrip(s, c); expect(c.trip).toMatchObject({ k: 'released', from: club });
  openTrip(s, kid); expect(kid.trip!.k).toBe('direct'); openTrip(s, no); expect(no.trip!.k).toBe('undrafted');
  // 지명 구단을 거부하고 떠난 선수는 국내 프로에 입단한 적이 없으므로 직행과 같다
  delete no.trip; no.turned = s.year; openTrip(s, no); expect(no.trip!.k).toBe('direct');
  a.trip!.end = '2027-07-15'; Object.assign(a, { status: '무소속', faMarket: true }); openTrip(s, a); expect(a.trip!.k).toBe('posting'); expect(a.trip!.end).toBeUndefined();
});
test('FA 등급은 직전 연봉 순위로 매기고, 만 35세 이상은 C, 두 번째 FA는 A가 되지 않는다', () => {
  const s = make(), p = pros(s)[0], pay = Math.max(...pros(s).map((x) => x.contract!.salary)) + 1000; p.birthYear = s.year - 30;
  expect(gradeOf(s, p, p.teamId!, pay, false)).toBe('A'); expect(gradeOf(s, p, p.teamId!, pay, true)).toBe('B'); expect(gradeOf(s, p, p.teamId!, MIN_SALARY, false)).toBe('C');
  p.birthYear = s.year - 35; expect(gradeOf(s, p, p.teamId!, pay, false)).toBe('C');
});
test('해외 계약 중에는 어떤 국내 구단도 계약할 수 없다', () => {
  for (const k of ['posting', 'fa', 'direct', 'undrafted', 'released'] as const) { const s = make(), { p } = abroad(s, k); expect(homeRule(s, p)!.status).toBe('해외 계약 진행 중'); expect(clubs(s, p)).toEqual([]); expect(makeOffer(s, p, 'FA', TEAMS[0].id, 1)).toBeNull(); }
});

test('직행: 해외 계약이 끝난 날부터 2년 동안 모든 국내 제안과 계약이 막힌다', () => {
  const s = make(), { p } = abroad(s, 'direct'); finish(s, p);
  expect(p.trip!.end).toBe('2027-11-08'); expect(homeRule(s, p)).toMatchObject({ status: '복귀 유예기간', open: '2029-11-08', draft: true, holder: null }); expect([p.faMarket, availableKind(s, p)!.kind]).toEqual([undefined, '입단']);
  const n = createNegotiation(s, p, '입단', 2028); expect(n.offers.every((o) => leagueOf(o.teamId))).toBe(true); expect(negoName(n, p)).toBe('해외 재도전');
  for (let i = 0; i < 400; i++) { if (i % 20 === 0) n.no = []; updateNegotiations(s); }
  expect(n.offers.every((o) => leagueOf(o.teamId))).toBe(true);
  expect(seekBlock(s, n)).toContain('자격'); expect(seekOffers(s, n.id).ok).toBe(false); expect(TEAMS.every((t) => pitchBlock(s, p, t.id)?.includes('국내 계약 제한'))).toBe(true); expect([pitchClub(s, p.id, TEAMS[0].id).ok, requestTest(s, p.id, TEAMS[0].id).ok]).toEqual([false, false]);
  // 화면을 거치지 않고 제안을 끼워 넣어도 계약되지 않는다
  n.offers.push({ teamId: 'SD', interest: 90, salary: 90000, years: 4, bonus: 90000, incentive: 0, ceiling: 99999, maxYears: 4, final: false, agreed: false, expires: '2099-01-01' });
  const cash = s.agency.cash, r = signDeal(s, n.id, 'SD'); expect(r.ok).toBe(false); expect(r.msg).toContain('2029년 11월 8일'); expect([p.status, p.contract, s.agency.cash]).toEqual(['무소속', null, cash]);
  expect(npcSign(s, p, '입단', 2028)).toBe(false);
  s.date = '2029-11-07'; expect(homeRule(s, p)!.left).toBe(1); s.date = '2029-11-08'; expect(homeRule(s, p)!.status).toBe('신인 드래프트 참가 필요'); expect(clubs(s, p)).toEqual([]);
});
test('직행: 중도 방출이면 그날부터 세고, 유예가 끝나야 드래프트에 나가며 지명 구단과 계약금 없이 최저 연봉으로 계약한다', () => {
  const s = make(), { p } = abroad(s, 'direct'); s.date = '2027-07-15'; freeAgain(s, p, toFree); expect(homeRule(s, p)!.open).toBe('2029-07-15');
  p.retry = 2028; expect(eligible(p, 2028)).toBe(false); s.year = 2029; s.date = '2029-07-20'; s.done = {}; homeDay(s);
  const c = homeOf(s, p.id)!; expect(homeStage(s, c)).toBe('드래프트 신청'); delete p.retry; expect(actHome(s, c.id, 'apply').ok).toBe(true); expect([p.retry, homeStage(s, c)]).toEqual([2029, '드래프트 대기']); expect(s.news[0].title).toContain('신인 드래프트 참가');
  Object.assign(p, { ovr: 74, pot: 99 }); s.date = '2029-09-13'; runDraft(s); const club = p.draft!.teamId;
  expect([p.status, homeRule(s, p)!.picked, homeStage(s, c)]).toEqual(['아마추어', club, '구단 협상']); expect(clubs(s, p)).toEqual([club]); expect(s.draft!.picks.find((x) => x.id === p.id)!.from).not.toBe('독립리그');
  const n = createNegotiation(s, p, '신인', 2030), o = n.offers[0]; expect([n.offers.length, o.salary, o.bonus, o.years, o.final]).toEqual([1, MIN_SALARY, 0, 1, true]); expect([bargain(s, n.id, club, 'bold').ok, reopenBlock(s, n, o), allowed(n, o).size]).toEqual([false, '규약으로 정해진 조건', 0]);
  Object.assign(o, { bonus: 50000, salary: 30000 }); const led = s.ledger.length; expect(signDeal(s, n.id, club).ok).toBe(true);
  expect(p.contract).toMatchObject({ salary: MIN_SALARY, bonus: 0, startYear: 2030, endYear: 2030, teamId: club }); expect(s.ledger.length).toBe(led); expect([p.trip!.back, c.res, homeRule(s, p)]).toEqual(['2029-09-13', '복귀 완료', null]); expect(s.news.some((x) => x.title.startsWith('[국내 복귀]'))).toBe(true);
});
test('미지명 후 진출: 유예 없이 드래프트에 나가고, 다시 지명받지 못하면 모든 구단과 협상할 수 있다', () => {
  const s = make(), { p } = abroad(s, 'undrafted'); finish(s, p); expect(homeRule(s, p)).toMatchObject({ status: '신인 드래프트 참가 필요', left: 0 }); expect(clubs(s, p)).toEqual([]);
  s.year = 2028; s.date = '2028-07-10'; s.done = {}; homeDay(s); const c = homeOf(s, p.id)!; expect(actHome(s, c.id, 'apply').ok).toBe(true); expect(actHome(s, c.id, 'undo').ok).toBe(true); expect(p.retry).toBeUndefined(); actHome(s, c.id, 'apply');
  Object.assign(p, { ovr: 20, pot: 20 }); s.date = '2028-09-13'; runDraft(s); expect(p.draft).toBeUndefined(); expect([p.trip!.free, homeRule(s, p)!.status, clubs(s, p).length]).toEqual([true, '복귀 가능', TEAMS.length]); expect(homeStage(s, c)).toBe('구단 협상');
});

test('포스팅: 원소속 구단하고만, 복귀 신청 뒤에 협상한다. 계약금은 없고 다년 계약은 된다', () => {
  const s = make(), { p, home } = abroad(s, 'posting'); finish(s, p); expect(homeRule(s, p)).toMatchObject({ status: '원소속 구단 협상 필요', holder: home, draft: false });
  expect(clubs(s, p)).toEqual([]); homeDay(s); const c = homeOf(s, p.id)!; expect(homeStage(s, c)).toBe('복귀 신청');
  expect(actHome(s, c.id, 'file').ok).toBe(true); expect(clubs(s, p)).toEqual([home]); expect(s.news.some((x) => x.title.includes('복귀 협상 시작'))).toBe(true);
  const n = activeNeg(s, p.id)!, o = n.offers.find((x) => x.teamId === home)!; expect(o).toBeTruthy(); expect([o.bonus, o.maxYears > 1, negoName(n, p), allowed(n, o).has('bonus'), pushTerms(n, o, 'bold').bonus, withPlan(n, o, { bonus: 'high' }).bonus]).toEqual([0, true, '국내 복귀', false, 0, 0]);
  // 연봉을 반올림하고 남은 금액이 계약금으로 새지 않는다
  for (let v = 30000; v < 70000; v += 777) { const t = pushTerms(n, { ...o, salary: v, ceiling: v * 2, incentive: 3100 }, 'safe'); expect([t.bonus, withPlan(n, { ...o, salary: v }, { play: true, perf: true }).bonus]).toEqual([0, 0]); }
  for (let i = 0; i < 300; i++) { n.no = []; updateNegotiations(s); } expect(n.offers.filter((x) => !leagueOf(x.teamId)).every((x) => x.teamId === home)).toBe(true); expect(seekBlock(s, n)).toContain('원소속');
  const x = n.offers.find((y) => y.teamId === home) ?? o; if (!n.offers.includes(x)) n.offers.push(x); n.want = 1; expect(signDeal(s, n.id, home).ok).toBe(true);
  expect([p.teamId, p.hadFa, p.faService, faLeft(p), p.trip!.back]).toEqual([home, true, 0, 4, s.date]); expect(['다년', '입단']).toContain(p.contract!.type);
});
test('포스팅: 임의해지 1년이 지나야 신청하고, 결렬되면 다시 협상하거나 보류권 포기를 요청한다', () => {
  const s = make(), { p, home } = abroad(s, 'posting', { d: '2026-12-10' }); s.date = '2027-07-15'; freeAgain(s, p, toFree); expect(homeRule(s, p)).toMatchObject({ status: '복귀 유예기간', open: '2027-12-10' });
  s.date = '2027-12-10'; homeDay(s); const c = homeOf(s, p.id)!; actHome(s, c.id, 'file'); homeDay(s); const n = activeNeg(s, p.id)!; n.offers = n.offers.filter((o) => o.teamId !== home); n.no = [home];
  homeDay(s); expect(homeStage(s, c)).toBe('협상 결렬'); expect(s.news.some((x) => x.title.includes('복귀 협상 결렬'))).toBe(true); expect(actHome(s, c.id, 'again').ok).toBe(false);
  s.date = addDays(s.date, 14); expect(actHome(s, c.id, 'again').ok).toBe(true); expect([homeStage(s, c), n.offers.some((o) => o.teamId === home)]).toEqual(['원소속 협상', true]);
  homeDay(s); n.offers = []; n.no = [home]; homeDay(s); let got = false; for (let i = 0; i < 40 && !got; i++) { s.agency.ap = 20; got = actHome(s, c.id, 'waive').ok; if (!got) expect(actHome(s, c.id, 'waive').ok).toBe(false); s.date = addDays(s.date, 15); }
  expect(got).toBe(true); expect([homeRule(s, p)!.holder, clubs(s, p).length, homeStage(s, c)]).toEqual([null, TEAMS.length, '구단 협상']);
});
test('FA: 모든 구단과 계약금 있는 다년 계약을 맺고, 다른 구단은 등급에 따라 보상한다. 4시즌 뒤 다시 FA가 된다', () => {
  for (const grade of ['A', 'C'] as FaGrade[]) {
    const s = make(), { p, home } = abroad(s, 'fa', { grade, pay: 50000 }); p.minor = { at: 'JDL' }; finish(s, p); expect([p.faMarket, homeRule(s, p)!.status, clubs(s, p).length]).toEqual([true, '복귀 가능', TEAMS.length]);
    const to = TEAMS.find((t) => t.id !== home)!.id, n = createNegotiation(s, p, 'FA', 2028); s.teams[to].cap *= 2; let o = null as ReturnType<typeof makeOffer>; for (let i = 0; i < 30 && !o; i++) { Object.assign(p, { ovr: 84 }); o = makeOffer(s, p, 'FA', to, 1); } expect(o!.bonus).toBeGreaterThan(0); expect(o!.maxYears).toBeGreaterThan(1);
    n.offers = [o!]; n.want = 1; const cash = s.agency.cash, mine = own(s, pros(s).find((x) => x.teamId === to)!), q = compPick(s, p, home, to, grade), size = pros(s).length;
    expect(signDeal(s, n.id, to).ok).toBe(true); expect([p.teamId, p.faService, p.hadFa]).toEqual([to, 0, true]); expect(mine.teamId).toBe(to); expect(s.news.some((x) => x.title.includes('FA 보상'))).toBe(true); expect(pros(s).length).toBeGreaterThanOrEqual(size);
    if (grade === 'C') expect(q).toBeNull(); else if (q) expect([q.teamId, q.contract!.teamId]).toEqual([home, home]);
    // 보상은 구단 사이의 일이다. 우리 회사에는 계약금 수수료만 들어온다
    expect(s.ledger.filter((l) => l.date === s.date && l.playerId === p.id).reduce((a, l) => a + l.amount, 0)).toBe(s.agency.cash - cash);
  }
});
test('방출 후 진출: 유예와 드래프트 없이 바로 모든 구단과 협상하고, 성적과 부상과 나이가 관심도를 바꾼다', () => {
  const s = make(), { p } = abroad(s, 'released'); finish(s, p); expect([homeRule(s, p)!.status, clubs(s, p).length]).toEqual(['복귀 가능', TEAMS.length]);
  const sum = () => homeClubs(s, p).reduce((n, x) => n + x.v, 0); p.injuries = []; const well = sum(); p.injuries = [{ name: '팔꿈치', from: addDays(s.date, -100), days: 200 }]; expect(sum()).toBeLessThan(well);
  p.injuries = []; p.birthYear = s.year - 38; expect(sum()).toBeLessThan(well);
});

test('복귀 업무: 상의하고 검토하고 조사하고 선언할 때까지 계약은 맺지 않으며, 만료 뒤 절차로 이어진다', () => {
  const s = make(), { p, home } = abroad(s, 'posting'); p.adapt!.v = 20; s.date = '2027-08-04'; const r = askHome(s, p.id); expect(r.ok && r.id).toBeTruthy(); const c = homeOf(s, p.id)!;
  expect(askHome(s, p.id).ok).toBe(false); expect(actHome(s, c.id, 'go').ok).toBe(false);
  for (const a of ['check', 'scan', 'go']) { expect(homeActs(s, c).some((x) => x.id === a)).toBe(true); expect(actHome(s, c.id, a).ok).toBe(true); }
  expect([p.status, homeStage(s, c), p.trip!.go]).toEqual(['해외', '계약 만료 대기', 'home']); expect(s.news.some((x) => x.title.includes('국내 복귀 선언'))).toBe(true); expect(c.clubs!.map((x) => x.id)).toEqual([home]);
  expect(JSON.stringify([c, homeClubs(s, p)])).not.toMatch(/pot|잠재/);
  finish(s, p); homeDay(s); expect(homeStage(s, c)).toBe('복귀 신청'); expect(s.homes!.filter((x) => x.pid === p.id && !x.end)).toHaveLength(1);
  const back = fromJson(toJson(s), 1); expect([back.homes, back.players[p.id].trip]).toEqual([s.homes, p.trip]);
});
test('선수가 먼저 의뢰하고, 해외 잔류를 정하면 업무가 끝난다', () => {
  let got = false;
  for (let i = 0; i < 12 && !got; i++) { const s = make(40 + i), { p } = abroad(s, 'fa', { grade: 'B', pay: 40000 }); p.adapt!.v = 20; p.birthYear = s.year - 33; s.date = '2027-08-05'; if (!homeDay(s).length) continue; got = true; const c = homeOf(s, p.id)!; expect(homeStage(s, c)).toBe('신규 의뢰'); expect(homeDay(s)).toEqual([]); actHome(s, c.id, 'take'); expect(actHome(s, c.id, 'stay').ok).toBe(true); expect([c.res, p.trip!.go, homeOf(s, p.id)]).toEqual(['해외 잔류', 'stay', undefined]); expect(s.news.some((x) => x.title.includes('해외 잔류 결정'))).toBe(true); }
  expect(got).toBe(true);
});
test('기다리는 선수는 은퇴하지 않고, 다른 선수도 같은 규정을 따른다', () => {
  const s = make(), { p } = abroad(s, 'direct'); finish(s, p); p.agencyId = null; p.agent = null; p.releasedYear = 2027; s.year = 2028; s.date = '2028-11-06'; s.done = {}; retireAndRelease(s); expect(s.players[p.id]?.status).toBe('무소속');
  const t = make(), { p: q, home } = abroad(t, 'posting'); q.agencyId = null; q.agent = null; finish(t, q); expect(clubs(t, q)).toEqual([home]); expect(npcSign(t, q, 'FA', 2028)).toBe(true); expect([q.teamId, q.contract!.bonus]).toEqual([home, 0]);
});
test('이전 저장: 남은 기록으로 유형을 되살리고, 두 번 불러도 같다. 에디터로 옮기면 이력을 정리한다', () => {
  const s = make(), { p, home } = abroad(s, 'posting'); delete p.trip; const g = fromJson(toJson(s), 1), q = g.players[p.id]; expect(q.trip).toMatchObject({ k: 'posting', from: home, est: true }); expect(homeRule(g, q)!.status).toBe('해외 계약 진행 중');
  const was = structuredClone(q.trip); ensureTrips(g); expect(q.trip).toEqual(was); expect(Object.values(g.players).filter((x) => x.trip && x.nationality !== '대한민국')).toEqual([]);
  const to = TEAMS.find((t) => t.id !== home)!.id; applyEdit(g, { t: 'move', ids: [q.id], to }); expect([g.players[q.id].teamId, g.players[q.id].trip!.back, homeRule(g, g.players[q.id])]).toEqual([to, g.date, null]);
});
test('업무 중에 에이전트 계약이 끝나면 복귀 업무도 끝나고, 연봉 계약이 끝난 채 떠난 선수는 구단과 다시 계약한다', () => {
  const s = make(), { p } = abroad(s, 'fa', { grade: 'B', pay: 40000 }); p.adapt!.v = 20; askHome(s, p.id); const c = homeOf(s, p.id)!; leave(s, p); expect([c.res, homeOf(s, p.id)]).toEqual(['종료', undefined]);
  const q = pros(s)[20]; q.agencyId = null; q.contract!.endYear = s.year - 1; s.date = `${s.year}-03-18`; winterMarket(s); expect(q.contract!.endYear).toBeGreaterThanOrEqual(s.year);
});
test('지명받은 해외파는 학교가 없어도 날짜가 문제없이 넘어간다', () => {
  const s = make(5), { p } = abroad(s, 'undrafted'); s.legacy.grade = 3; Object.assign(p, { status: '아마추어', overseas: null, contract: null, agencyId: null, agent: null, faMarket: undefined, draft: { year: s.year, round: 1, pick: 1, teamId: 'SD' } }); delete p.school; p.trip!.end = s.date;
  for (let i = 0; i < 40; i++) { s.date = `${s.year}-09-15`; expect(() => monthlyTip(s)).not.toThrow(); }
  expect(homeRule(s, p)!.picked).toBe('SD');
});
test('하루씩 진행해도 제한 중에는 국내 계약이 생기지 않는다', () => {
  const s = make(77), { p } = abroad(s, 'direct'); finish(s, p); s.agency.cash = 900000;
  for (let i = 0; i < 90; i++) { s.inbox = []; s.legacy.queue = []; s.date = addDays(s.date, 0); nextDay(s); expect(activeNeg(s, p.id)?.offers.every((o) => leagueOf(o.teamId)) ?? true).toBe(true); expect(p.status).toBe('무소속'); }
  expect([signBlock(s, p, 'SD')?.includes('제한'), !!tripOf(s, p), annual({ salary: 1, years: 1, bonus: 0, incentive: 0 })]).toEqual([true, true, 1]);
});
