/** v1.55: 이적 희망, 포텐별 성장, 포스팅 하부리그 계약, 선호 리그, 해외 직행 선수의 도전, 투수 보직 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { GameState, PitRatings, Player } from '../src/engine/types';
import { TEAMS } from '../src/engine/data/teams';
import { OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { startRelation } from '../src/engine/relations';
import { freshStart, gripes, isRookie, monthlyWoe, mood, RESTLESS } from '../src/engine/restless';
import { openTransfer, push, REQUESTS, transferBlock } from '../src/engine/requests';
import { resolveInbox } from '../src/engine/advance';
import { farmHope, farmOffer, posted } from '../src/engine/minors';
import { awayWish, landCause, landFit, landOrder, landText, tasteOf } from '../src/engine/taste';
import { askHome, homeDay, homeOf, wishOf } from '../src/engine/homecoming';
import { armRole, newArm, setArm } from '../src/engine/arms';
import { growRange } from '../src/engine/season';
import { calcOvr } from '../src/engine/value';
import { clubLong, clubYears, consent, isCore, longBlock, openNegotiation, signDeal } from '../src/engine/negotiation';
import { addYears, ageOf, josa } from '../src/engine/util';
import { abroadBlock, jobless, pitchAbroad, pitchBlock } from '../src/engine/rehire';
import { applyFa, approveFa } from '../src/engine/fa';
import { openFaMarket } from '../src/engine/offseason';
import { fromJson, toJson } from '../src/save/db';

const make = (seed = 21) => { const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed }); s.agency.scope = 2; s.agency.ap = 20; return s; };
const own = (s: GameState, p: Player, age = 27) => { Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: addYears(s.date, 9), fee: 5 }, trust: 70, birthYear: s.year - age, injury: null, personality: '성실', duty: { done: '2020-01-01' }, nextContract: null, contract: { ...p.contract!, startYear: s.year - 1, endYear: s.year + 2 } }); startRelation(s, p); return p; };
const pros = (s: GameState, f: (p: Player) => boolean = () => true) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.contract && f(p)).sort((a, b) => b.ovr - a.ovr);
/** 불만인 채로 몇 달을 보낸다. 이적을 원하기까지 걸린 달수 */
function sour(s: GameState, p: Player, v = 25) { for (let i = 1; i <= 40; i++) { s.date = `${s.year}-06-01`; Object.assign(p.rel!, { play: v, deal: v, club: v }); monthlyWoe(s, p); if (p.rel!.want) return i; } return 99; }

test('출전, 연봉, 구단 불만이 쌓이면 이적을 원하고, 신인은 훨씬 더디다', () => {
  const s = make(), a = own(s, pros(s)[10]); a.service = 6;
  Object.assign(a.rel!, { play: 60, deal: 60, club: 60 }); monthlyWoe(s, a); expect(a.rel!.woe).toBeUndefined(); expect(mood(s, a)).toBeNull();
  const n = sour(s, a), kid = own(s, pros(s)[20], 20); kid.service = 0; expect(isRookie(s, kid)).toBe(true);
  expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThan(6); expect(sour(s, kid)).toBeGreaterThan(n * 1.8);
  // 신인은 웬만한 일은 불만으로 여기지 않는다
  Object.assign(kid.rel!, { play: 35, deal: 35, club: 35 }); expect(gripes(s, kid)).toEqual([]); Object.assign(a.rel!, { play: 35, deal: 60, club: 60 }); expect(gripes(s, a)).toEqual(['play']);
  expect(mood(s, a)).toMatchObject({ want: true }); expect(mood(s, a)!.text).toContain('출전 기회 만족도 35');
  // 불만이 풀리면 마음도 돌아온다
  for (let i = 0; i < 12; i++) { Object.assign(a.rel!, { play: 60, deal: 60, club: 60 }); monthlyWoe(s, a); } expect(a.rel!.want).toBeUndefined();
});
test('이적 상담은 사용자가 열고, 답하기 전에는 팀이 바뀌지 않는다', () => {
  const s = make(), p = own(s, pros(s)[10]), home = p.teamId; p.service = 6; expect(transferBlock(s, p)).toBeTruthy(); sour(s, p);
  s.date = `${s.year}-08-20`; expect(transferBlock(s, p)).toContain('11월 15일'); s.date = `${s.year}-06-10`; expect(transferBlock(s, p)).toBeNull();
  expect(openTransfer(s, p.id).ok).toBe(true); const i = s.inbox.find((x) => x.type === 'request' && x.playerId === p.id)!; expect(i.data!.kind).toBe('transfer');
  expect(REQUESTS.transfer.body(s, p, {} as never)).toContain('만족도'); expect(openTransfer(s, p.id).ok).toBe(false); expect(p.teamId).toBe(home);
  const woe = p.rel!.woe!; let calm = false; for (let k = 0; k < 30 && !calm; k++) { const c = fromJson(toJson(s), 9); c.rng = (c.rng + k * 7919) >>> 0; c.agency.ap = 5; resolveInbox(c, c.inbox.find((x) => x.type === 'request')!.id, 'fix'); const q = c.players[p.id]; expect(q.teamId).toBe(home); calm = (q.rel!.woe ?? 0) < woe; } expect(calm).toBe(true);
  // 팀이 바뀌면 불만을 새로 센다
  p.teamId = TEAMS.find((t) => t.id !== home)!.id; monthlyWoe(s, p); expect(p.rel!.want).toBeUndefined(); expect(RESTLESS.want).toBeGreaterThan(RESTLESS.calm);
});
test('잠재력이 높고 많이 남은 선수가 더 빠르게 자란다', () => {
  const s = make(), p = pros(s)[0], y = 2030; let ok = 0;
  for (let i = 0; i < 40; i++) { const f = (ovr: number, pot: number) => growRange({ ...p, id: `t${i}`, birthYear: y - 25, ovr, pot }, y), hi = f(69, 91), mid = f(69, 76), low = f(69, 71); if (hi.hi > 5) continue; ok++; expect(hi.lo).toBeGreaterThan(mid.lo); expect(mid.lo).toBeGreaterThan(low.lo); expect(hi.hi).toBe(5); expect(low.hi).toBeLessThan(mid.hi); }
  expect(ok).toBeGreaterThan(30);
});
test('포스팅한 선수는 하부리그 계약도 제안받는다', () => {
  const s = make(), p = own(s, pros(s, (x) => x.pos !== 'SP' && x.pos !== 'RP')[5], 28), all = () => OVERSEAS_CLUBS.flatMap((c) => farmOffer(s, p, c.id) ?? []); p.ovr = 76;
  expect(posted(s, p)).toBe(false); expect(all()).toEqual([]);
  s.done[`posting:${p.id}:${s.year}`] = true; const l = all(); expect(l.length).toBeGreaterThan(0); expect(l.every((o) => !!o.farm)).toBe(true);
  // 화면의 승격 전망
  Object.assign(p, { status: '해외', overseas: 'AMB-NY', teamId: null, minor: { at: 'AAA' }, contract: { ...p.contract!, teamId: 'AMB-NY' } }); expect(farmHope(s, p)).toContain('승격');
});
test('선호 리그는 저장 뒤에도 같고, 목표에 따라 계약 의사를 움직인다', () => {
  const s = make(), l = pros(s).slice(0, 200), kr = l.filter((p) => landOrder(s, p)[0] === 'KR').length / l.length; expect(new Set(l.map((p) => landOrder(s, p)[0])).size).toBe(3); expect(kr).toBeGreaterThan(0.7); expect(kr).toBeLessThan(0.92);
  const p = l[0]; expect(landText(fromJson(toJson(s), 9), p)).toBe(landText(s, p)); expect(landText(s, p)).toMatch(/^(한국|일본|미국) 리그$/);
  p.goal = '우승 반지' as never; const was = tasteOf(s, p), w = awayWish(s, p); p.goal = '해외 진출'; expect(tasteOf(s, p).US).toBeGreaterThan(was.US); expect(tasteOf(s, p).KR).toBeLessThan(was.KR); expect(awayWish(s, p)).toBeGreaterThanOrEqual(w);
  for (const x of l) { const best = landOrder(s, x)[0], f = { KR: landFit(s, x, 'SD'), JP: landFit(s, x, 'JPL-TK'), US: landFit(s, x, 'AMB-NY') }; expect(f[best]).toBe(Math.max(...Object.values(f))); expect(Math.abs(f[best])).toBeLessThanOrEqual(12); }
});
test('선호 리그는 한 곳만 보이고 상황에 따라 바뀐다', () => {
  const s = make(), l = pros(s, (p) => ageOf(s, p) >= 24 && ageOf(s, p) <= 27 && !p.trip && !p.adapt).slice(0, 60); let away = 0, home = 0;
  for (const p of l) {
    Object.assign(p, { ovr: 66, lastOvr: 66, awards: [], intl: undefined, injuries: [] }); const a = landText(s, p);
    Object.assign(p, { ovr: 86, lastOvr: 82, awards: [`${s.year} MVP`] }); const b = landText(s, p); if (a === '한국 리그' && b !== a) { away++; expect(['국내 정상급 기량', '최근 수상', '올해의 성장세', '젊은 나이', '해외 진출이 목표']).toContain(landCause(s, p)); }
    Object.assign(p, { ovr: 66, lastOvr: 70, awards: [], birthYear: s.year - 35, injuries: [{ name: '어깨', from: `${s.year}-05-01`, days: 80 }] }); if (b !== '한국 리그' && landText(s, p) === '한국 리그') home++;
  }
  expect(away).toBeGreaterThan(5); expect(home).toBeGreaterThan(5);
});
test('아마추어도 선호 리그가 있고 신인 계약과 해외 직행의 반응에 이어진다', () => {
  const s = make(), l = Object.values(s.players).filter((p) => p.status === '아마추어' && p.nationality === '대한민국'), top = l.map((p) => landOrder(s, p)[0]);
  expect(new Set(top).size).toBe(3); const share = top.filter((k) => k === 'KR').length / top.length; expect(share).toBeGreaterThan(0.7); expect(share).toBeLessThan(0.92);
  const kr = l.find((p) => landFit(s, p, 'SD') >= 6)!, us = l.find((p) => landFit(s, p, 'AMB-NY') >= 6)!, offer = { salary: 3000, years: 1, bonus: 5000, incentive: 0 };
  const why = (p: Player, kind: '신인' | '해외', teamId: string) => consent(s, { playerId: p.id, kind, want: 8000, wantYears: 1, floor: 3000, offers: [], log: [] } as never, { ...offer, teamId } as never).reasons;
  expect(why(kr, '신인', 'SD')).toContain('한국 리그 선호'); expect(why(us, '해외', 'AMB-NY')).toContain('미국 리그 선호'); expect(awayWish(s, us)).toBeGreaterThan(awayWish(s, kr));
});
test('비FA 다년계약: 까닭을 알려 주고, 논의를 열어도 승인 전에는 계약이 그대로다', () => {
  const s = make(), l = pros(s, (p) => p.service >= 3 && !p.nextContract && clubYears(s, p, p.teamId!) > 1), p = own(s, l[2], 27); p.service = 5;
  s.date = `${s.year}-05-01`; expect(longBlock(s, p)).toBe(`${s.year + 2}년에 가능`); p.contract!.endYear = s.year; p.contract!.type = '연봉';
  p.service = 1; expect(longBlock(s, p)).toContain('시즌 더 필요'); p.service = 5; s.date = `${s.year}-11-20`; expect(longBlock(s, p)).toContain('12월'); s.date = `${s.year}-05-01`; expect(longBlock(s, p)).toBeNull();
  const before = JSON.stringify(p.contract); let signed = false;
  for (let i = 0; i < 30 && !signed; i++) { const c = fromJson(toJson(s), 9), q = c.players[p.id]; c.rng = (c.rng + i * 7919) >>> 0; const n = openNegotiation(c, q.id); if (typeof n === 'string') { expect(longBlock(c, q)).toBe('올해 이미 논의함'); continue; }
    expect(n.kind).toBe('다년'); expect(JSON.stringify(q.contract)).toBe(before); expect(q.nextContract).toBeNull(); const o = n.offers[0]; n.want = n.floor = 3000; if (o.years < 2) continue; if (!signDeal(c, n.id, o.teamId).ok) continue; signed = true; expect(q.nextContract).toMatchObject({ type: '다년', startYear: c.year + 1 }); expect(longBlock(c, q)).toBe('다음 계약 체결됨'); }
  expect(signed).toBe(true);
});
test('구단이 핵심 선수에게만 다년계약을 먼저 제안하고, 제안만으로 계약되지 않는다', () => {
  const text = toJson(make()), run = (core: boolean) => { let hit = 0; for (let i = 0; i < 25; i++) { const s = fromJson(text, 9), p = own(s, pros(s, (x) => x.service >= 3 && x.pos !== 'SP' && x.pos !== 'RP' && clubYears(s, x, x.teamId!) > 1 && isCore(s, x) === core)[0], 27); p.service = 5; p.contract!.endYear = s.year; p.rel!.club = 70; s.negotiations = []; s.inbox = []; s.rng = (s.rng + i * 7919) >>> 0; s.date = `${s.year}-05-02`; expect(clubLong(s)).toBe(false); s.date = `${s.year}-05-01`;
    const was = JSON.stringify(p.contract); if (clubLong(s)) { hit++; expect(s.inbox[0].title).toContain('비FA 다년계약 제안'); expect(s.negotiations).toEqual([]); expect(clubLong(s)).toBe(false); } expect(JSON.stringify(p.contract)).toBe(was); expect(p.nextContract).toBeNull(); } return hit; };
  expect(run(true)).toBeGreaterThan(1); expect(run(false)).toBe(0);
});
test('해외로 바로 나간 선수는 몇 해 동안 돌아오려 하지 않는다', () => {
  const s = make(), p = own(s, pros(s)[8], 20); s.date = `${s.year}-08-05`;
  Object.assign(p, { status: '해외', overseas: 'AMB-NY', teamId: null, career: [], contract: { type: '해외', teamId: 'AMB-NY', salary: 4000, startYear: s.year, endYear: s.year, bonus: 0, incentive: 0, signedOn: s.date }, minor: { at: 'RK' }, adapt: { at: 'AMB', v: 36 }, trip: { k: 'direct', d: `${s.year - 1}-12-01` } }); delete p.draft; delete p.entry;
  for (const d of ['08-05', '09-05', '10-05']) { s.date = `${s.year}-${d}`; s.done = {}; homeDay(s); expect(homeOf(s, p.id)).toBeFalsy(); }
  expect(wishOf(s, p).v).toBeLessThan(0.42); p.trust = 60; expect(askHome(s, p.id).msg).toContain('아직 해외에서');
  // 여러 해가 지나도록 하부리그에 머물면 마음이 바뀔 수 있다
  p.birthYear = s.year - 28; delete p.trip!.go; p.adapt!.v = 30; p.career = [1, 2, 3, 4, 5].map((k) => ({ year: s.year - k, ovr: 55, teamId: null, overseas: 'AMB-NY', regDays: 0, salary: 4000, awards: [] })); expect(wishOf(s, p).v).toBeGreaterThanOrEqual(0.42);
});
test('투수도 선발, 불펜, 마무리 제안을 받고 승인해야 보직이 바뀐다', () => {
  const s = make(), arms = pros(s, (p) => p.pos === 'SP' || p.pos === 'RP'), got = new Set(arms.map((p) => { const to = newArm(s, p); if (to) expect(to).not.toBe(armRole(p)); return to; })); expect(got.has('CL')).toBe(true); expect(got.has('RP')).toBe(true);
  const p = own(s, arms.find((x) => newArm(s, x) === 'RP')!, 26); s.date = `${s.year}-02-01`; expect(REQUESTS.move.when(s, p)).toEqual({ to: 'RP' });
  push(s, p, 'move', { to: 'RP' }); const i = s.inbox.find((x) => x.type === 'request' && x.playerId === p.id)!; expect(i.title).toContain('보직'); expect(p.pos).toBe('SP');
  resolveInbox(s, i.id, 'go'); expect(p.pos).toBe('RP'); expect(p.ovr).toBe(Math.round(calcOvr('RP', p.ratings as PitRatings)));
  setArm(p, 'CL'); expect([p.pos, armRole(p)]).toEqual(['RP', 'CL']); p.pit = undefined; p.teamId = TEAMS.find((t) => t.id !== p.teamId)!.id; expect(armRole(p)).toBe('RP');
});
test('v1.56.3: 새 팀과 계약하면 이적 희망이 바로 사라지고, 같은 팀과 재계약하면 남는다', () => {
  const s = make(), p = own(s, pros(s)[10]), home = p.teamId!; p.service = 6; sour(s, p); expect(p.rel!.want).toBeTruthy();
  freshStart(p, home); expect(p.rel!.want).toBeTruthy();
  freshStart(p, OVERSEAS_CLUBS[0].id); expect(p.rel!.want).toBeUndefined(); expect(p.rel!.woe).toBeUndefined(); expect(p.rel!.play).toBe(50);
});
test('v1.56.3: FA 시장이 열리기 전이나 복무 중에 해외 구단에 제안해도 멈추지 않는다', () => {
  const s = make(), p = own(s, pros(s)[10]); s.date = `${s.year}-11-10`; Object.assign(p, { service: 9, faService: 9, contract: { ...p.contract!, endYear: s.year } });
  s.date = `${s.year}-10-20`; expect(applyFa(s, p.id, true).ok).toBe(true); s.date = `${s.year}-11-08`; openFaMarket(s); s.date = `${s.year}-11-10`; approveFa(s); expect(p.status).toBe('무소속'); expect(jobless(p)).toBe(true);
  const ap = s.agency.ap; expect(abroadBlock(s, p, 'AMB')).toContain('FA 시장'); expect(pitchBlock(s, p, TEAMS[0].id)).toBeTruthy(); expect(pitchAbroad(s, p.id, 'AMB').ok).toBe(false); expect(s.agency.ap).toBe(ap);
  s.date = `${s.year}-11-11`; expect(abroadBlock(s, p, 'AMB')).toBeNull(); expect(pitchAbroad(s, p.id, 'AMB').ok).toBe(true);
  p.duty = { until: `${s.year + 2}-06-01` }; expect(jobless(p)).toBe(false); expect(pitchAbroad(s, p.id, 'JPL').ok).toBe(false);
});
test('v1.56.3: 숫자 뒤의 조사는 읽는 소리를 따른다', () => {
  expect(['3', '2', '1', '0', '7'].map((x) => josa(x, '으로/로'))).toEqual(['3으로', '2로', '1로', '0으로', '7로']); expect([josa('6', '이/가'), josa('2', '이/가'), josa('AAA', '으로/로'), josa('2군', '으로/로')]).toEqual(['6이', '2가', 'AAA로', '2군으로']);
});
