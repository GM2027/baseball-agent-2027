/** 영입 범위, 방출 선수의 재취업, 개인 이벤트 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { GameState, Player } from '../src/engine/types';
import { nextDay, resolveInbox } from '../src/engine/advance';
import { toFree } from '../src/engine/draft';
import { propose, recruitBlock, recruitScope, startMission } from '../src/engine/recruiting';
import { activeNeg, annual, consent, signDeal } from '../src/engine/negotiation';
import { clubJobs, endBlock, endCareer, jobless, pitchAbroad, pitchClub, playIndie, rehireDay, requestTest } from '../src/engine/rehire';
import { push, REQUESTS, weeklyRequests } from '../src/engine/requests';
import { startRelation } from '../src/engine/relations';
import { addDays, addYears, ageOf } from '../src/engine/util';
import { calcOvr } from '../src/engine/value';
import { TEAMS } from '../src/engine/data/teams';
import { fromJson, toJson } from '../src/save/db';

const make = (seed = 21) => newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed });
const own = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; p.trust = 70; startRelation(s, p); return p; };
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.contract && p.career.length);
/** 방출된 우리 선수 */
const freed = (s: GameState, ok: (p: Player) => boolean) => { const p = own(s, pros(s).find(ok)!); toFree(s, p); return p; };

test('신생 단계에서는 유망주만, 성장하면 프로와 무소속까지 영입하고 해외 선수는 영입하지 않는다', () => {
  const s = make(20), by = (st: Player['status']) => Object.values(s.players).filter((p) => p.status === st && p.agencyId !== 'me' && !p.agencyId && (p.nationality === '대한민국' || st === '해외'));
  const [kid, pro, free, abroad] = [by('아마추어')[0], by('프로').find((p) => p.squad === '1군')!, by('무소속').find((p) => !p.indie) ?? { ...by('프로').at(-1)!, id: 'zfree', status: '무소속' as const, teamId: null, contract: null, nextContract: null }, by('해외')[0]];
  const open = () => [kid, pro, free, abroad].map((p) => !recruitBlock(s, p));
  expect(open()).toEqual([true, false, false, false]);
  const ap = s.agency.ap; expect(propose(s, pro.id, 5, 2).ok).toBe(false); expect(s.agency.ap).toBe(ap); expect(pro.agencyId).toBeNull();
  expect([startMission(s, '2군').ok, startMission(s, '무소속').ok, startMission(s, '해외').ok]).toEqual([false, false, false]);
  // 독립리그 선수는 처음부터 찾아서 영입할 수 있다
  const league = by('무소속').filter((p) => p.indie); expect(league.length).toBeGreaterThan(5); expect(league.every((p) => !recruitBlock(s, p))).toBe(true);
  const farm = by('프로').find((p) => p.squad === '2군')!; expect(recruitBlock(s, farm)).toMatch(/지역/);
  s.legacy.grade = 1; expect(open()).toEqual([true, false, true, false]); expect(recruitBlock(s, farm)).toBeNull();
  free.faMarket = true; expect(recruitBlock(s, free)).toMatch(/유망/); delete free.faMarket;
  // 1군까지 열려 있던 이전 저장은 그대로 영입할 수 있다
  s.agency.scope = 1; expect(open()).toEqual([true, true, true, false]); s.agency.scopeNew = true; expect(recruitScope(s)).toBe(1); delete s.agency.scope;
  s.legacy.grade = 2; expect(open()).toEqual([true, true, true, false]);
  // 한 번 열린 범위는 단계가 내려가도 남는다
  s.agency.scope = 2; s.legacy.grade = 0; expect(recruitScope(s)).toBe(2);
  // 이미 계약한 프로 선수의 재계약은 막지 않는다
  delete s.agency.scope; own(s, pro).agent!.end = addDays(s.date, 30); expect(recruitBlock(s, pro)).toBeNull();
});

test('방출 선수: 구단에 제안하면 협상으로만 이어지고, 승인해야 계약되며, 신뢰가 오른다', () => {
  const s = make(), p = freed(s, (x) => x.ovr >= 60 && ageOf(s, x) <= 29); s.agency.ap = 40;
  expect(jobless(p)).toBe(true); expect(clubJobs(s, p)).toHaveLength(10);
  p.releasedYear = s.year; rehireDay(s); expect(s.inbox.filter((i) => i.title.includes('새 팀 찾기'))).toHaveLength(1); rehireDay(s); expect(s.inbox.filter((i) => i.title.includes('새 팀 찾기'))).toHaveLength(1);
  const cash = s.agency.cash;
  for (const t of TEAMS) { const r = pitchClub(s, p.id, t.id); expect(r.msg).toBeTruthy(); expect(pitchClub(s, p.id, t.id).ok).toBe(false); }
  const n = activeNeg(s, p.id)!; expect(n.offers.length).toBeGreaterThan(0); expect(new Set(n.offers.map((o) => o.teamId)).size).toBe(n.offers.length);
  expect([p.status, p.contract, s.agency.cash]).toEqual(['무소속', null, cash]);
  n.want = 1; const o = [...n.offers].sort((a, b) => annual(b) - annual(a)).find((x) => consent(s, n, x).ok)!, trust = p.trust;
  expect(signDeal(s, n.id, o.teamId).ok).toBe(true); expect(p.trust).toBeGreaterThan(trust + 3); expect(p.job).toBeUndefined(); expect(p.contract!.teamId).toBe(o.teamId);
});

test('입단 테스트: 일주일 뒤 결과가 나오고, 실력이 좋을수록 합격하며, 노장에게도 길이 있다', () => {
  // 같은 새 게임을 다시 만들지 않고 복사해 쓴다
  const fresh = [30, 31, 32].map((n) => make(n));
  const rate = (ok: (s: GameState, p: Player) => boolean, ovr: number) => {
    let win = 0, dev = 0;
    for (let i = 0; i < 24; i++) {
      const s = structuredClone(fresh[i % 3]), p = freed(s, (x) => ok(s, x)); s.rng = i * 7919; s.agency.ap = 20; p.ovr = ovr; p.career = p.career.map((c) => ({ ...c, bat: undefined, pit: undefined })); p.injury = null;
      const t = TEAMS[i % 10].id; expect(requestTest(s, p.id, t).ok).toBe(true); expect(requestTest(s, p.id, TEAMS[(i + 1) % 10].id).ok).toBe(false);
      rehireDay(s); expect(p.job!.test).toBeDefined();
      s.date = addDays(s.date, 7); rehireDay(s); expect(p.job!.test).toBeUndefined(); expect(p.status).toBe('무소속');
      const o = activeNeg(s, p.id)?.offers.find((x) => x.teamId === t); if (o) { win++; if (o.trainee) { dev++; expect(o.salary).toBe(3000); } }
    }
    return [win, dev];
  };
  const good = rate((s, p) => ageOf(s, p) <= 28, 62), weak = rate((s, p) => ageOf(s, p) <= 28, 40), old = rate((s, p) => ageOf(s, p) >= 35, 58);
  expect(good[0]).toBeGreaterThan(weak[0]); expect(good[0]).toBeGreaterThan(12); expect(weak[0]).toBeLessThan(14); expect(old[0]).toBeGreaterThan(0);
}, 60000);

test('독립리그, 해외 소개, 은퇴 뒤의 진로와 저장', () => {
  const s = make(), p = freed(s, (x) => ageOf(s, x) <= 26); s.agency.ap = 40;
  expect(playIndie(s, p.id).ok).toBe(true); expect(p.indie).toBeTruthy(); expect(playIndie(s, p.id).ok).toBe(false);
  expect(pitchAbroad(s, p.id, 'JPL').ok).toBe(false); s.agency.scope = 2;
  expect(pitchAbroad(s, p.id, 'JPL').ok).toBe(true); expect(pitchAbroad(s, p.id, 'JPL').ok).toBe(false); expect(p.status).toBe('무소속');
  expect(fromJson(toJson(s), 1).players[p.id].job).toEqual(p.job);
  // 젊은 선수는 올해 방출됐다면 은퇴를 받아들이지 않는다
  p.releasedYear = s.year; expect(endBlock(s, p)).toBeTruthy(); expect(endCareer(s, p.id, 'coach').ok).toBe(false); expect(p.status).toBe('무소속');
  const old = freed(s, (x) => ageOf(s, x) >= 34); expect(endCareer(s, old.id, 'coach').ok).toBe(true);
  expect([old.status, old.agencyId, old.retired, old.contract]).toEqual(['은퇴', null, s.year, null]);
  for (let i = 0; i < 10; i++) { for (const it of [...s.inbox]) resolveInbox(s, it.id, it.options[0].id); expect(nextDay(s).moved).toBe(true); }
});

test('개인 이벤트는 실제 기록과 상황에서만 일어난다', () => {
  const s = make(), p = own(s, pros(s).find((x) => x.pos === 'SS' && ageOf(s, x) >= 23 && ageOf(s, x) <= 33)!);
  const when = (k: keyof typeof REQUESTS) => REQUESTS[k].when(s, p);
  expect([when('first'), when('award'), when('slump'), when('breakout')]).toEqual([null, null, null, null]);
  s.date = '2027-07-05'; const t = s.teams[p.teamId!]; t.w = 40; t.l = 40; p.squad = '1군'; p.injury = null; p.contract!.startYear = 2027; p.contract!.endYear = 2028;
  p.bat = { ...Object.fromEntries(['g', 'pa', 'ab', 'h', 'd', 't', 'hr', 'rbi', 'r', 'sb', 'bb', 'so'].map((k) => [k, 0])), g: 70, pa: 250, ab: 230, h: 40, bb: 20, so: 60 } as unknown as Player['bat'];
  expect(when('slump')).not.toBeNull(); expect(when('breakout')).toBeNull();
  s.date = '2027-11-20'; p.awards.push('2027 도루왕'); expect(when('award')).toEqual({ t: '도루왕' });
  // 포지션 변경: 세부 능력치는 오르지 않고 OVR은 새 자리의 계산식을 따른다
  s.rng = 5; const before = { ...p.ratings } as Record<string, number>; let moved = false;
  for (let i = 0; i < 12 && !moved; i++) { push(s, p, 'move', { to: '3B' }); resolveInbox(s, s.inbox.find((x) => x.type === 'request')!.id, 'go'); moved = p.pos === '3B'; }
  expect(moved).toBe(true); for (const [k, v] of Object.entries(p.ratings as unknown as Record<string, number>)) expect(v).toBeLessThanOrEqual(before[k]);
  expect(p.ovr).toBe(Math.round(calcOvr('3B', p.ratings))); expect(p.pot).toBeGreaterThanOrEqual(p.ovr);
  // 한 선수에게 연달아 일어나지 않는다
  s.inbox = []; for (const k of Object.keys(p.rel!.asked)) delete p.rel!.asked[k]; p.trust = 90;
  let asks = 0; for (let i = 0; i < 6; i++) { weeklyRequests(s); asks += s.inbox.filter((x) => x.type === 'request').length; s.inbox = []; s.date = addDays(s.date, 7); }
  expect(asks).toBeLessThanOrEqual(2);
});
