/** 선수 업무와 구단 관계: 승인 전에는 비용이 없고, 반복되지 않으며, 관계가 급락하지 않는다 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { existsSync } from 'node:fs';
import type { AnnualReport, GameState, Honor, Negotiation, Player, Work } from '../src/engine/types';
import { CATS, TASKS } from '../src/engine/data/workdef';
import { FITS, WAY, WAYS } from '../src/engine/data/ways';
import { FIT } from '../src/engine/data/fits';
import { EVENT_IMGS, SCENES, TASK_IMGS, workPic } from '../src/engine/data/visuals';
import { awardCup, countCups, newCups, seeCups, SKINS, SLOTS, winsOf } from '../src/engine/cabinet';
import { useJob } from '../src/engine/jobs';
import { meet } from '../src/engine/management';
import { dailyRaids, raider, raidPay } from '../src/engine/raid';
import { gain, levelOf } from '../src/engine/skill';
import { WORKS } from '../src/engine/data/works';
import { actWork, addWork, dailyWorks, facts, openWorks, WORK, workActs, workMax, workOdds, workPay, waysFor, WAYS_MAX, weeklyWorks } from '../src/engine/work';
import { PLAINS } from '../src/engine/data/ways';
import { addClubRel, changeGms, clubLevel, clubRel, DESK, DESK_CLUBS, deskOf, meetClub, meetClubs, meetBlock, staffOf, tagPay, TAGS } from '../src/engine/desk';
import { gmOf } from '../src/engine/gm';
import { startRelation } from '../src/engine/relations';
import { addDays, addYears, clients, diffDays } from '../src/engine/util';
import { play } from './bot';

const make = (seed: number) => newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed });
const sign = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; startRelation(s, p); return p; };
const pro = (s: GameState, n = 0) => sign(s, Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.agencyId !== 'me')[n]);

test('업무는 100종이 넘고 여섯 분류와 열두 그림을 고루 쓴다', () => {
  expect(WORKS.length).toBeGreaterThanOrEqual(100); expect(new Set(WORKS.map((w) => w.id)).size).toBe(WORKS.length); expect(new Set(WORKS.map((w) => w.title)).size).toBe(WORKS.length);
  for (const c of CATS) expect(WORKS.filter((w) => TASKS[w.img].cat === c).length, c).toBeGreaterThanOrEqual(8);
  for (const k of TASK_IMGS) expect(WORKS.filter((w) => w.img === k).length, k).toBeGreaterThan(0);
  for (const w of WORKS) for (const k of Object.values(w.next ?? {})) if (typeof k === 'string') expect(WORKS.some((x) => x.id === k), `${w.id} -> ${k}`).toBe(true);
});

test('모든 업무: 방법을 고르기 전에는 비용이 없고, 고른 만큼만 지출하며, 중요한 합의는 승인해야 끝난다', () => {
  for (const D of WORKS) {
    const s = make(41), p = pro(s), firm = !!D.firm, w = addWork(s, firm ? null : p, D.id)!; s.agency.cash = 50000; s.agency.ap = 9;
    const before = JSON.stringify([p.contract?.salary, p.teamId, p.pot, p.ratings]), out = () => 0 - s.ledger.filter((l) => l.key.startsWith(`work:${w.id}:`) && l.amount < 0).reduce((n, l) => n + l.amount, 0);
    expect(facts(s, w).length).toBeGreaterThan(5); expect(workOdds(s, w)).toBeGreaterThan(0); expect(workOdds(s, w)).toBeLessThan(1);
    const l = waysFor(s, w); expect(l.length, D.id).toBeGreaterThanOrEqual(3); expect(l.length).toBeLessThanOrEqual(WAYS_MAX); expect(waysFor(s, w)).toEqual(l);
    expect(actWork(s, w.id, 'accept').ok).toBe(false); actWork(s, w.id, 'talk'); actWork(s, w.id, 'info'); expect(out()).toBe(0);
    let paid = 0;
    for (let i = 0; i < 160 && !w.end; i++) {
      s.agency.ap = 9; const o = workActs(s, w).find((x) => x.way);
      if (w.win) { const cash = s.agency.cash; s.date = addDays(s.date, 1); dailyWorks(s); expect(w.win, D.id).toBe(true); expect(s.agency.cash).toBe(cash); actWork(s, w.id, 'accept'); break; }
      if (o) { paid += o.cost!; expect(actWork(s, w.id, o.id).ok).toBe(true); expect(out(), D.id).toBe(paid); expect(w.st).toBe('답변 대기'); expect(actWork(s, w.id, o.id).ok).toBe(false); }
      s.date = addDays(s.date, 1); dailyWorks(s);
    }
    expect(['해결 완료', '부분 해결', '해결 실패'], D.id).toContain(w.st); expect(out()).toBe(paid); expect(workActs(s, w)).toEqual([]);
    expect(JSON.stringify([p.contract?.salary, p.teamId, p.pot, p.ratings])).toBe(before); expect(p.agencyId).toBe('me');
  }
});

test('기한을 넘겨도 에이전트 계약은 끊기지 않고, 자료와 면담은 가능성을 높인다', () => {
  const s = make(42), p = pro(s), w = addWork(s, p, 'play')!, t = p.trust;
  s.date = w.due; dailyWorks(s);
  expect(w.st).toBe('해결 실패'); expect(w.late).toBe(true); expect(p.agencyId).toBe('me'); expect(t - p.trust).toBeLessThanOrEqual(2);
  const x = addWork(s, p, 'play')!, a = workOdds(s, x); s.agency.ap = 5; actWork(s, x.id, 'talk'); const b = workOdds(s, x); actWork(s, x.id, 'info');
  expect(b).toBeGreaterThan(a); expect(workOdds(s, x)).toBeGreaterThan(b);
});

test('승인하지 않은 합의는 기한이 지나면 사라질 뿐 저절로 체결되지 않는다', () => {
  const s = make(49), p = pro(s), D = WORKS.find((x) => x.pay)!, w = addWork(s, p, D.id)!; w.win = true; w.st = '결정 대기'; const cash = s.agency.cash;
  for (let i = 0; i < 80 && !w.end; i++) { s.date = addDays(s.date, 1); dailyWorks(s); }
  expect(w.st).toBe('해결 실패'); expect(s.agency.cash).toBe(cash);
  const y = addWork(s, p, D.id)!; y.win = true; y.st = '결정 대기'; const pay = workPay(s, y); expect(actWork(s, y.id, 'accept').ok).toBe(true); expect(actWork(s, y.id, 'accept').ok).toBe(false); expect(s.agency.cash - cash).toBe(pay);
});

test('이전 직업: 다섯 직업의 전용 방법은 자기 직업에게만 보이고, 시작 조건은 같다', () => {
  const start = (['player', 'scout', 'front', 'marketing', 'rookie'] as const).map((origin) => {
    const s = newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed: 7, origin }), p = pro(s); let own = 0;
    for (const D of WORKS) { const w = addWork(s, D.firm ? null : p, D.id)!, l = waysFor(s, w); expect(l.every((x) => !x.job || x.job === origin)).toBe(true); expect(l.filter((x) => !x.job && !x.area && !x.rel).length, D.id).toBeGreaterThanOrEqual(1); if (l.some((x) => x.job)) own++; }
    expect(own, origin).toBeGreaterThan(20);
    return [s.agency.ap, s.agency.reputation, s.agency.office, s.startDate].join();
  });
  expect(new Set(start).size).toBe(1);
  for (const w of WAY.values()) expect(JSON.stringify([w.t, w.h, w.say])).not.toMatch(/POT|잠재력/);
});

test('의뢰와 답: 의뢰마다 따로 정한 답 셋이 있고, 그 의뢰에 어울린다고 정한 방법만 나온다', () => {
  expect(Object.keys(FIT).sort()).toEqual(WORKS.map((w) => w.id).sort());
  const names = new Map(WAYS.map((x) => [x.id, x]));
  for (const D of WORKS) {
    const f = FITS.get(D.id)!; expect(f.own.length, D.id).toBe(3); expect(new Set(f.own.map((x) => x.t)).size, D.id).toBe(3);
    for (const x of f.own) { expect([x.t, x.h, x.r, x.say].every((t) => t?.length > 2), x.id).toBe(true); expect(x.h.endsWith('니다'), x.id).toBe(true); expect(x.r.endsWith('.') || x.r.endsWith('니다'), x.id).toBe(false); expect(x.say, x.id).toMatch(/니다\.$/); expect(Number.isFinite(x.v + x.d), x.id).toBe(true); }
    for (const id of f.also) { const x = names.get(id); expect(x && (x.job || x.area || x.rel), `${D.id} ${id}`).toBeTruthy(); if (x!.rel === 'biz') expect(D.who, D.id).toBe('광고주'); if (x!.rel === 'club') expect(D.who, D.id).toBe('구단'); if (D.firm) expect(x!.when, D.id).toBeUndefined(); }
  }
  for (const origin of ['player', 'scout', 'front', 'marketing', 'rookie'] as const) {
    const s = newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed: 9, origin }), p = pro(s); p.trust = 90; for (const k of ['deal', 'care', 'data', 'brand', 'club', 'global'] as const) gain(s, k, 900);
    for (const D of WORKS) { const f = FITS.get(D.id)!, w = addWork(s, D.firm ? null : p, D.id)!, l = waysFor(s, w); expect(l.length, D.id).toBeLessThanOrEqual(WAYS_MAX); expect(l.filter((x) => f.own.includes(x)).length, D.id).toBeGreaterThanOrEqual(2); for (const x of l) expect(f.own.includes(x) || f.also.has(x.id) || PLAINS.some((y) => y.id === x.id && (!y.for || (y.for === 'firm') === !!D.firm)), `${D.id} ${x.id}`).toBe(true); }
  }
  // 예전 공통 답으로 진행 중이던 저장도 이어진다
  const s = make(43), p = pro(s), w = addWork(s, p, 'raise')!; w.op = { way: 'ct1', t: '추천' }; expect(waysFor(s, w)[0].id).toBe('ct1'); s.agency.ap = 5; expect(actWork(s, w.id, 'go:ct1').ok).toBe(true); for (let i = 0; i < 40 && w.ans; i++) { s.date = addDays(s.date, 1); dailyWorks(s); } expect(w.ans).toBeUndefined();
});

test('전문성: 일을 마치면 쌓이고, 신입은 빨리 배우며, 단계가 오르면 전문 방법이 열린다', () => {
  const a = make(50), b = make(50); a.agent.origin = 'player'; b.agent.origin = 'rookie';
  gain(a, 'deal', 10); gain(b, 'deal', 10); expect(b.agent.exp!.deal!).toBeGreaterThan(a.agent.exp!.deal!);
  const p = pro(a), w = addWork(a, p, 'raise')!; expect(waysFor(a, w).some((x) => x.area)).toBe(false); gain(a, 'deal', 60); expect(levelOf(a, 'deal')).toBeGreaterThanOrEqual(2); expect(waysFor(a, w).some((x) => x.area === 'deal')).toBe(true);
});

test('직원은 의견만 내고 지출과 결정은 하지 않는다', () => {
  const s = make(51), p = pro(s); s.agency.office = 3; for (let i = 0; i < 8; i++) pro(s); const cash = s.agency.cash;
  let seen = 0;
  for (const D of WORKS.filter((x) => !x.firm)) { const w = addWork(s, p, D.id)!; if (!workActs(s, w).some((x) => x.id === 'staff' && !x.block)) continue; expect(actWork(s, w.id, 'staff').ok).toBe(true); for (let i = 0; i < 30 && w.ans; i++) { s.date = addDays(s.date, 1); dailyWorks(s); } expect(w.op).toBeTruthy(); expect(w.end).toBeUndefined(); expect(w.win).toBeUndefined(); expect(w.ways ?? []).toEqual([]); if (++seen > 5) break; }
  expect(seen).toBeGreaterThan(0); expect(s.agency.cash).toBe(cash);
});

test('다른 에이전시의 빼가기: 결정일 전에는 떠나지 않고, 떠나면 보상금을 한 번만 받는다', () => {
  let left = 0, stay = 0;
  for (let i = 0; i < 30; i++) {
    const s = make(60 + i), p = pro(s); p.trust = 20; s.date = addDays(s.date, 90); const x = raider(s, p); expect(x).toBeTruthy(); p.rel!.raid = { agencyId: x!.rid, fee: x!.fee, by: x!.by }; const cash = s.agency.cash;
    dailyRaids(s); expect(p.agencyId).toBe('me'); s.date = x!.by; const pay = raidPay(s, p); dailyRaids(s); dailyRaids(s);
    if (p.agencyId === 'me') { stay++; expect(s.agency.cash).toBe(cash); expect(p.rel!.raid).toBeUndefined(); } else { left++; expect(p.agencyId).toBe(x!.rid); expect(s.agency.cash - cash).toBe(pay); }
  }
  expect(left).toBeGreaterThan(0); expect(stay).toBeGreaterThan(0);
  const s = make(99), p = pro(s); p.trust = 90; s.date = addDays(s.date, 90); expect(raider(s, p)).toBeNull();
});

test('직업별 면담과 협상 방법은 활동력을 쓰고 한 협상에 한 번만 쓸 수 있다', () => {
  for (const origin of ['player', 'scout', 'front', 'marketing', 'rookie'] as const) {
    const s = make(70); s.agent.origin = origin; const p = pro(s); s.agency.ap = 5; const t = p.trust; expect(meet(s, p.id, true).ok).toBe(true); expect(s.agency.ap).toBe(4); expect(p.trust).toBeGreaterThan(t);
    const n = { id: 'n1', playerId: p.id, kind: '연봉', status: '진행', offers: [{ teamId: p.teamId!, salary: 5000, years: 1, bonus: 0, incentive: 0 }], want: 6000, floor: 5000, log: [], deadline: addDays(s.date, 20) } as unknown as Negotiation; s.negotiations.push(n);
    const c = JSON.stringify(p.contract); expect(useJob(s, 'n1').ok).toBe(true); expect(useJob(s, 'n1').ok).toBe(false); expect(s.agency.ap).toBe(3); expect(JSON.stringify(p.contract)).toBe(c); expect(n.status).toBe('진행');
  }
});

test('그림 43종과 트로피 12종이 모두 있고, 상황에 맞게 연결된다', () => {
  const has = (f: string) => existsSync(`public/${f}.webp`);
  expect(TASK_IMGS).toHaveLength(12); expect(EVENT_IMGS).toHaveLength(26);
  for (const k of TASK_IMGS) expect(has(`task/task_${k}`), k).toBe(true); for (const k of EVENT_IMGS) expect(has(`event/${k}`), k).toBe(true);
  for (const k of ['retired_player', 'scout', 'front_office', 'marketing', 'rookie_agent']) expect(has(`career/career_${k}`), k).toBe(true);
  for (const [k] of SLOTS) if (k !== 'brand_award') expect(has(`trophy/${k}`), k).toBe(true); for (const x of SKINS) expect(has(x.img)).toBe(true);
  for (const S of Object.values(SCENES)) expect(EVENT_IMGS).toContain(S.img);
  for (const D of WORKS) for (const x of [{ st: '신규 의뢰' }, { st: '답변 대기' }, { st: '협의 중', mid: true }, { st: '결정 대기', win: true }, { st: '해결 완료', end: 'x', ways: ['a'] }, { st: '해결 실패', end: 'x', ways: ['a'] }]) {
    const pic = workPic({ k: D.id, ...x } as Work); expect(has(pic), pic).toBe(true); if (!('end' in x)) expect(['event/contract_success', 'event/negotiation_failed', 'event/mega_deal']).not.toContain(pic);
  }
});

test('진열장: 우리 소속으로 받은 상만 한 번씩 세고, 떠난 선수의 기록도 남는다', () => {
  const s = make(80); expect(winsOf(s)).toEqual([]); const p = pro(s), q = pro(s, 1);
  q.awards.push(`${s.year - 1} 타격왕`);
  s.reports.push({ year: s.year, awards: [{ id: p.id, name: p.name, t: 'MVP' }, { id: p.id, name: p.name, t: 'MVP' }, { id: p.id, name: p.name, t: '베스트9 투수' }] } as unknown as AnnualReport);
  s.honors.push({ year: s.year, win: [{ k: 'nego', id: 'me', name: 'x' }, { k: 'agent', id: 'r1', name: 'y' }] } as unknown as Honor);
  expect(countCups(winsOf(s))).toEqual({ player_of_year: 1, best_contract: 1 }); p.agencyId = null; expect(countCups(winsOf(s)).player_of_year).toBe(1);
  expect(newCups(s).size).toBe(2); seeCups(s); expect(newCups(s).size).toBe(0);
  expect(['신인왕', '홈런왕', '다승왕', 'AL MVP', '다이아몬드컵 MVP', '베스트9 포수', '명예의 전당', '국가대표'].map(awardCup)).toEqual(['rookie_of_year', 'best_batter', 'best_pitcher', 'player_of_year', 'mvp', 'glove', 'career_achievement', null]);
});

test('같은 선수에게 업무가 겹치거나 짧은 간격으로 반복되지 않는다', () => {
  const s = make(43); for (let i = 0; i < 6; i++) pro(s, 0);
  let max = 0; const at: Record<string, string> = {}, kind: Record<string, string> = {};
  play(s, 500, (g) => {
    const l = openWorks(g); max = Math.max(max, l.length - workMax(g)); expect(new Set(l.map((w) => w.pid)).size).toBe(l.length); for (const w of l) if (w.pid) expect(g.players[w.pid].agencyId).toBe('me');
    for (const w of l) if (w.d === g.date && w.pid && !w.from) { if (at[w.pid] && at[w.pid] !== w.d) expect(diffDays(at[w.pid], w.d)).toBeGreaterThanOrEqual(WORK.gap); const k = w.pid + w.k; if (kind[k] && kind[k] !== w.d) expect(diffDays(kind[k], w.d)).toBeGreaterThanOrEqual(WORK.every); at[w.pid] = w.d; kind[k] = w.d; }
  });
  expect(max).toBeLessThanOrEqual(2); expect(Object.keys(at).length).toBeGreaterThan(0); expect((s.works ?? []).filter((w) => w.end).length).toBeLessThanOrEqual(WORK.keep);
  expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length);
}, 60000);

test('소속 선수가 없으면 업무도 없다', () => { const s = make(44); expect(clients(s)).toHaveLength(0); for (let i = 0; i < 30; i++) expect(weeklyWorks(s)).toBeNull(); expect(s.works ?? []).toEqual([]); });

test('구단 관계: 모든 구단에 따로 쌓이고, 한 달에 정해진 폭 넘게 떨어지지 않는다', () => {
  const s = make(45);
  expect(DESK_CLUBS).toHaveLength(58);
  addClubRel(s, 'SD', 10, '계약'); expect(clubRel(s, 'SD')).toBe(60); expect(clubRel(s, 'GP')).toBe(50); expect(deskOf(s, 'SD').log[0]).toMatchObject({ t: '계약', v: 10 });
  for (let i = 0; i < 30; i++) addClubRel(s, 'GP', -2, '요구');
  expect(clubRel(s, 'GP')).toBe(50 - DESK.monthLoss);
  s.date = addDays(s.date, 40); addClubRel(s, 'GP', -2); expect(clubRel(s, 'GP')).toBe(48 - DESK.monthLoss);
  addClubRel(s, 'AMB-NY', 5, '면담'); expect(clubRel(s, 'AMB-NY')).toBe(55);
  expect([0, 19, 20, 40, 60, 80, 100].map(clubLevel)).toEqual(['적대적', '적대적', '냉담함', '보통', '우호적', '긴밀한 협력', '긴밀한 협력']);
});

test('담당자: 모든 구단에 있고, 여덟 성향이 예산을 조금만 바꾼다', () => {
  const s = make(46), seen = new Set<string>();
  for (const id of DESK_CLUBS) { const w = staffOf(s, id); expect(w.tags.length).toBeGreaterThan(0); w.tags.forEach((t) => seen.add(t)); for (const k of ['연봉', 'FA', '다년', '해외'] as const) { expect(tagPay(s, id, k)).toBeGreaterThan(0.96); expect(tagPay(s, id, k)).toBeLessThan(1.04); } }
  expect(seen.size).toBe(Object.keys(TAGS).length);
});

test('단장이 바뀌면 개인적인 관계만 흐려지고 협상 이력은 남는다', () => {
  const s = make(47); s.date = '2027-12-03'; addClubRel(s, 'SD', 30, '계약'); s.desk!.SD.ok = 4;
  for (let i = 0; i < 200 && !s.gms?.SD; i++) changeGms(s);
  expect(gmOf('SD', s)!.name).not.toBe(gmOf('SD')!.name); expect(clubRel(s, 'SD')).toBeLessThan(80); expect(clubRel(s, 'SD')).toBeGreaterThan(50); expect(deskOf(s, 'SD').ok).toBe(4); expect(staffOf(s, 'SD').name).toBe(gmOf('SD', s)!.name);
});

test('면담: 활동력을 쓰고 30일 간격을 지키며, 해외 구단은 회사가 성장한 뒤에 만난다', () => {
  const s = make(48); s.agency.ap = 3;
  expect(meetClub(s, 'SD').ok).toBe(true); expect(s.agency.ap).toBe(2); expect(meetClub(s, 'SD').ok).toBe(false); expect(meetBlock(s, 'AMB-NY')).toContain('성장');
  expect(clubRel(s, 'SD')).toBeGreaterThanOrEqual(50);
});

test('여러 구단에 한꺼번에 면담을 요청해도 활동력만큼만, 구단마다 한 번씩 처리한다', () => {
  const s = make(77); s.agency.ap = 3;
  const ids = ['SD', 'SD', ...DESK_CLUBS.filter((x) => x !== 'SD')], r = meetClubs(s, ids);
  expect(r.ok).toBe(true); expect(s.agency.ap).toBe(0);
  expect(Object.values(s.desk!).filter((d) => d.asked === s.date)).toHaveLength(3);
  expect(meetClubs(s, ids).ok).toBe(false); expect(s.agency.ap).toBe(0);
  s.agency.ap = 5; expect(meetClubs(s, ['SD']).ok).toBe(false); expect(s.agency.ap).toBe(5);
});
