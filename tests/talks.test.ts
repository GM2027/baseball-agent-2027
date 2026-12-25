/** 동시 협상, 언론 대응, 계약 분쟁, 연봉 조정: 승인 전에는 돈과 계약이 움직이지 않고, 없는 일을 만들지 않는다 */
import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { CaseKind, ClubOffer, GameState, Negotiation, Player, PressKind } from '../src/engine/types';
import { annual, createNegotiation, clubYears, openNegotiation, setYears, sweeten, signDeal, holdBlock, salaryTalk } from '../src/engine/negotiation';
import { askTime, bestTags, leverage, leverBlock, rivalOffer, seekBlock, seekOffers, tune, tuneTerms, TUNES, type Tune } from '../src/engine/bids';
import { actCase, CASES, dailyCases, dropCase, heldPay, openCase, settleCase } from '../src/engine/cases';
import { ARB, arbAsks, arbBlock, dailyArb, dropArb, fileArb } from '../src/engine/arb';
import { actPress, answer, dailyPress, mediaOf, pressActs, questions, toneFx } from '../src/engine/press';
import { LAST, PRESS, TONES, type Tone } from '../src/engine/data/press';
import { payCommissions } from '../src/engine/finance';
import { OVERSEAS_CLUBS, isMajor } from '../src/engine/data/overseas';
import { INDIE_IDS } from '../src/engine/data/indie';
import { setClubs, TEAMS } from '../src/engine/data/teams';
import { hasLogoArt } from '../src/ui/Crest';
import { startRelation } from '../src/engine/relations';
import { addDays, addNews, addYears } from '../src/engine/util';
import { fromJson, toJson } from '../src/save/db';
import { play } from './bot';
import { cutFloor, faLeft } from '../src/engine/value';
import { availableKind } from '../src/engine/negotiation';
import { optionDay } from '../src/engine/options';
import { canDeclareFa, declareFa } from '../src/engine/offseason';
import { resolveInbox } from '../src/engine/advance';
import { faMark, holdText } from '../src/engine/hold';
import { canSign } from '../src/engine/trip';
import { toFree } from '../src/engine/draft';

const make = (seed: number) => newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed });
const sign = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; startRelation(s, p); return p; };
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.agencyId !== 'me' && p.contract && !p.contract.trainee).sort((a, b) => b.ovr - a.ovr);
const pro = (s: GameState, n = 0) => { s.agency.ap = 9; s.agency.cash = 50000; return sign(s, pros(s)[n]); };
const body = (p: Player) => JSON.stringify([p.pot, p.ratings, p.ovr]);
const offer = (teamId: string, salary: number, x: Partial<ClubOffer> = {}): ClubOffer => ({ teamId, years: 3, salary, bonus: 3000, incentive: 1000, ceiling: salary * 1.4, maxYears: 5, interest: 80, final: false, expires: '2099-01-01', ...x } as ClubOffer);
const fa = (s: GameState, p: Player, offers: ClubOffer[]): Negotiation => { const n = { id: 'nX', playerId: p.id, kind: 'FA', status: '진행', opened: s.date, deadline: null, offers, log: [], want: 20000, floor: 9000, wantYears: 3 } as unknown as Negotiation; s.negotiations.unshift(n); return n; };

test('동시 협상: 경쟁 제안은 실제로 받은 더 좋은 제안이 있을 때만, 구단마다 한 번만 쓸 수 있다', () => {
  let up = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const s = make(seed), p = pro(s), n = fa(s, p, [offer('SD', 10000, seed % 2 ? {} : { interest: 15, ceiling: 11800 }), offer('BT', 14000)]), [low, high] = n.offers, was = annual(low), con = JSON.stringify(p.contract), cash = s.agency.cash;
    expect(rivalOffer(n, high)).toBeUndefined(); expect(leverBlock(s, n, high)).not.toBeNull(); expect(leverage(s, n.id, 'BT').ok).toBe(false);
    const r = leverage(s, n.id, 'SD'); expect(['제안 상향', '기존 제안 유지', '인센티브 추가', '최종 제안', '협상 철수']).toContain(r.reply);
    if (n.offers.includes(low)) { expect(annual(low)).toBeGreaterThanOrEqual(was); expect(annual(low)).toBeLessThanOrEqual(low.ceiling * 1.03); } if (r.ok) up++;
    expect(leverage(s, n.id, 'SD').ok).toBe(false); expect(JSON.stringify(p.contract)).toBe(con); expect(s.agency.cash).toBe(cash); expect(n.status).toBe('진행');
  }
  expect(up).toBeGreaterThan(5); expect(up).toBeLessThan(25);
});

test('조건 조정은 가치를 크게 바꾸지 않고, 추가 제안 요청은 간격을 지킨다', () => {
  const s = make(3), p = pro(s), n = fa(s, p, [offer('SD', 10000), offer('BT', 12000, { years: 4 })]), o = n.offers[0];
  for (const k of Object.keys(TUNES) as Tune[]) { const t = tuneTerms(n, o, k); if (t) { const v = annual({ ...o, ...t }); expect(v / annual(o)).toBeGreaterThan(0.9); expect(v / annual(o)).toBeLessThan(1.04); } }
  expect(tuneTerms(n, o, 'long')!.years).toBe(4); expect(tuneTerms(n, o, 'short')!.years).toBe(2);
  tune(s, n.id, 'SD', 'long'); expect(o.tuned).toBe(true); expect(tune(s, n.id, 'SD', 'short').ok).toBe(false);
  expect(bestTags(n, n.offers[1])).toContain('최고 총액'); expect(bestTags({ ...n, offers: [o] }, o)).toEqual([]);
  o.expires = addDays(s.date, 3); askTime(s, n.id, 'SD'); expect(askTime(s, n.id, 'SD').ok).toBe(false);
  s.agency.ap = 9; const ap = s.agency.ap; seekOffers(s, n.id); expect(s.agency.ap).toBe(ap - 1); expect(seekBlock(s, n)).not.toBeNull(); expect(new Set(n.offers.map((x) => x.teamId)).size).toBe(n.offers.length); expect(n.offers.length).toBeLessThanOrEqual(5);
});

test('한 구단과 계약하면 나머지 협상은 모두 끝나고 두 번 계약되지 않는다', () => {
  for (let seed = 1; seed < 60; seed++) {
    const s = make(seed), p = pro(s, seed); p.status = '무소속'; p.teamId = null; p.contract = null;
    const n = fa(s, p, [offer('SD', 30000), offer('BT', 20000)]); n.floor = 5000; n.want = 9000; const other = { ...n, id: 'nY', offers: [offer('SG', 9000)], log: [] } as Negotiation; s.negotiations.push(other);
    if (!signDeal(s, n.id, 'SD').ok) continue;
    expect([n.status, other.status]).toEqual(['타결', '종료']); expect(p.contract!.teamId).toBe('SD'); expect(signDeal(s, n.id, 'BT').ok).toBe(false); expect(signDeal(s, other.id, 'SG').ok).toBe(false); expect(p.contract!.teamId).toBe('SD');
    return;
  }
  throw new Error('체결된 사례가 없음');
});

test('계약 분쟁 7종: 확정하기 전에는 돈이 움직이지 않고, 한 번만 정산하며, 능력치는 그대로다', () => {
  for (const k of Object.keys(CASES) as CaseKind[]) for (const way of ['off', 'med'] as const) {
    const s = make(60), p = pro(s); if (k === 'ad') s.ads.push({ id: 'adX', playerId: p.id, earned: 0, total: 1000 } as never);
    const key = k === 'late' ? `sal:${p.id}:2027-05` : undefined, c = openCase(s, p, k, { amt: 1000, who: '상대', tid: k === 'fee' || k === 'ad' ? undefined : p.teamId!, txt: '근거', ref: k === 'ad' ? 'adX' : p.contract!.signedOn, ...(key ? { key, fee: 50 } : {}) })!;
    const b = body(p), con = JSON.stringify({ ...p.contract, earned: 0 }), cash = s.agency.cash; expect(settleCase(s, c.id).ok).toBe(false);
    for (const a of ['check', 'talk', 'ask'] as const) { s.agency.ap = 5; expect(actCase(s, c.id, a).ok).toBe(true); } expect(actCase(s, c.id, 'ask').ok).toBe(false);
    s.date = c.ans!; dailyCases(s); expect(c.st).toBe('합의안 도착'); expect(s.agency.cash).toBe(cash);
    let paid = 0; if (way === 'med') { s.agency.ap = 5; const r = actCase(s, c.id, 'med'); expect(r.ok).toBe(k !== 'fee'); if (r.ok) { paid = 150; s.date = c.ans!; dailyCases(s); expect(c.st).toBe('결정 도착'); } }
    expect(cash - s.agency.cash).toBe(paid); const r = settleCase(s, c.id); expect(r.ok).toBe(true); expect(c.st).toBe('종결'); const after = s.agency.cash; expect(settleCase(s, c.id).ok).toBe(false); expect(dropCase(s, c.id).ok).toBe(false); expect(s.agency.cash).toBe(after);
    if (k === 'late') expect(after - cash).toBe(50 - paid); if (k === 'fee') expect(after).toBeLessThan(cash); if (k === 'ad' || k === 'read') expect(after).toBe(cash - paid);
    expect(body(p)).toBe(b); expect(JSON.stringify({ ...p.contract, earned: 0 })).toBe(con); expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length);
  }
});

test('미뤄진 연봉의 수수료는 그 달에 빠지고, 어떻게 끝나든 한 번만 들어온다', () => {
  for (const end of ['drop', 'time', 'leave'] as const) {
    const s = make(61), p = pro(s); s.date = '2027-05-25'; p.contract!.startYear = 2027; p.contract!.endYear = 2029;
    const key = `sal:${p.id}:2027-05`, c = openCase(s, p, 'late', { amt: 3000, who: '구단', tid: p.teamId!, txt: '', key, fee: 150 })!; expect(heldPay(s, key)).toBe(true);
    payCommissions(s); expect(s.ledger.some((l) => l.key === key)).toBe(false);
    if (end === 'drop') dropCase(s, c.id); else if (end === 'time') { s.date = c.due; dailyCases(s); } else { p.agencyId = null as never; dailyCases(s); }
    expect(s.ledger.filter((l) => l.key === key).map((l) => l.amount)).toEqual([150]); expect(c.end).toBeTruthy(); expect(heldPay(s, key)).toBe(false);
  }
});

test('분쟁은 같은 선수에게 겹치거나 짧은 간격으로 되풀이되지 않는다', () => {
  const s = make(62), a = pro(s, 0), b = pro(s, 1), x = { amt: 100, who: 'x', txt: '' };
  expect(openCase(s, a, 'read', x)).toBeTruthy(); expect(openCase(s, a, 'exit', x)).toBeNull(); expect(openCase(s, b, 'read', x)).toBeNull();
  s.date = addDays(s.date, 30); expect(openCase(s, a, 'read', x)).toBeNull(); expect(openCase(s, b, 'read', x)).toBeTruthy(); expect(openCase(s, pros(s)[3], 'read', x)).toBeNull();
});

test('연봉 조정: 정한 기간에만 신청하고, 결정이 나도 계약은 사용자가 한다', () => {
  let seen = 0;
  for (let k = 0; k < 60 && seen < 8; k++) {
    const s = make(70 + (k % 6)), p = pro(s, k); s.date = '2028-01-08'; s.year = 2028; p.service = 5; p.contract = { ...p.contract!, startYear: 2027, endYear: 2027, salary: 6000 };
    const n = openNegotiation(s, p.id); if (typeof n === 'string' || n.kind !== '연봉' || !n.offers[0] || n.offers[0].salary >= n.want) continue;
    expect(arbBlock(s, n)).toContain('먼저'); setYears(s, n.id, 1); n.talk = { ...(n.talk ?? {}), n: 1 } as never; n.offers[0].agreed = false; if (arbBlock(s, n)) continue; seen++;
    s.date = '2028-02-10'; expect(arbBlock(s, n)).toContain('1월'); s.date = '2028-01-08';
    const ask = arbAsks(s, n)[0], cash = s.agency.cash, club = n.offers[0].salary, con = JSON.stringify(p.contract), b = body(p); expect(ask.v).toBeGreaterThan(club);
    expect(fileArb(s, n.id, 'want').ok).toBe(true); expect(cash - s.agency.cash).toBe(ARB.KPB!.cost); expect(fileArb(s, n.id, 'want').ok).toBe(false); expect(salaryTalk(s, n.id, 'mid').ok).toBe(false); expect(holdBlock(s, n)).not.toBeNull();
    if (k % 4 === 3) { expect(dropArb(s, n.id).ok).toBe(true); expect(dailyArb(s)).toEqual([]); expect(n.offers[0].salary).toBe(club); expect(arbBlock(s, n)).not.toBeNull(); continue; }
    s.date = n.arb!.ans; expect(dailyArb(s)).toHaveLength(1); expect(dailyArb(s)).toEqual([]); const got = n.offers[0].salary; expect([ask.v, club]).toContain(got); sweeten(s, n, n.offers[0]); expect(n.offers[0].salary).toBe(got);
    expect(JSON.stringify(p.contract)).toBe(con); expect(body(p)).toBe(b); expect(n.status).toBe('진행');
  }
  expect(seen).toBeGreaterThan(3); expect([ARB.AMB, ARB.JPL]).toEqual([null, null]);
});

test('언론: 오늘 실제로 나온 소속 선수 소식에서만 취재가 시작된다', () => {
  const s = make(80), p = pro(s); s.news = []; expect(dailyPress(s)).toEqual([]); expect(s.press ?? []).toEqual([]);
  const q = pros(s)[5]; q.fame = 90; addNews(s, '계약', `${q.name}, 다년 계약 협상 결렬`, '', { playerId: q.id }); dailyPress(s); expect(s.press ?? []).toEqual([]); s.news = [];
  p.fame = 60; addNews(s, '계약', `${p.name}, 다년 계약 협상 결렬`, '', { playerId: p.id, mine: true }); dailyPress(s); expect(s.press).toHaveLength(1); expect(s.press![0]).toMatchObject({ k: 'extend', b: '확인된 사실' });
  dailyPress(s); expect(s.press).toHaveLength(1);
  const y = s.press![0], t = p.trust, m = mediaOf(s); s.date = addDays(y.due, 1); dailyPress(s); expect(y.end).toBeTruthy(); expect(p.trust).toBe(t); expect(mediaOf(s)).toBe(m - 1);
});

test('기자회견: 질문마다 2~4개의 답이 있고, 결과와 기사는 한 번만 나오며, 언제나 좋은 답은 없다', () => {
  for (const q of [...Object.values(PRESS).flatMap((x) => x.q), ...LAST]) { expect(q.a.length).toBeGreaterThanOrEqual(2); expect(q.a.length).toBeLessThanOrEqual(4); expect(new Set(q.a.map((a) => a[0])).size).toBe(q.a.length); }
  for (const k of Object.keys(PRESS) as PressKind[]) {
    const s = make(81), p = pro(s), b = body(p), con = JSON.stringify(p.contract), cash = s.agency.cash; s.press = [{ id: 'q1', k, pid: p.id, tid: p.teamId!, d: s.date, due: addDays(s.date, 9), b: '공식 발표', t: 't', x: 'x' }]; const y = s.press[0];
    expect(answer(s, 'q1', 0).ok).toBe(false); expect(actPress(s, 'q1', 'conf').ok).toBe(true); expect(actPress(s, 'q1', 'conf').ok).toBe(true); expect(answer(s, 'q1', 9).ok).toBe(false);
    const t = p.trust, n = s.news.length; for (const q of questions(y)) answer(s, 'q1', q.a.length - 1); expect(y.end).toBe(s.date); expect(y.art!.t).toContain('기자회견'); expect(s.news.length).toBe(n + 1); expect(answer(s, 'q1', 0).ok).toBe(false); expect(pressActs(s, y)).toEqual([]);
    expect(Math.abs(p.trust - t)).toBeLessThanOrEqual(5); expect(body(p)).toBe(b); expect(JSON.stringify(p.contract)).toBe(con); expect(s.agency.cash).toBe(cash);
  }
  const s = make(82), p = pro(s), y = { id: 'q', k: 'fa', pid: p.id, d: '', due: '', b: '공식 발표', t: '', x: '' } as never; for (const t of Object.keys(TONES) as Tone[]) { const f = toneFx({ ...p, personality: '야심', rel: { ...p.rel!, club: 30 } }, y, t); expect(Math.min(...Object.values(f))).toBeLessThan(0); }
});

test('오래 돌려도 장부가 겹치지 않고, 저장하고 불러와도 그대로다', () => {
  // 취재는 활약과 사건에 따라 오므로 두 커리어를 함께 본다
  let press = 0;
  for (const seed of [83, 84]) {
  const s = make(seed); for (let i = 0; i < 5; i++) pro(s, i * 7);
  play(s, 420, (g) => { expect((g.cases ?? []).filter((c) => !c.end).length).toBeLessThanOrEqual(3); expect(new Set((g.press ?? []).filter((y) => !y.end).map((y) => y.pid)).size).toBe((g.press ?? []).filter((y) => !y.end).length); });
  expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length); press += (s.press ?? []).length;
  const r = fromJson(toJson(s), 1); expect([r.cases, r.press, r.agency.media]).toEqual([s.cases, s.press, s.agency.media]);
  }
  expect(press).toBeGreaterThan(0);
}, 60000);

test('미국·일본 1군 42개와 독립리그 4개, 상무와 울산은 모두 로고 그림이 있고, 이름을 바꾸면 그림 대신 엠블럼을 쓴다', () => {
  const l = OVERSEAS_CLUBS.filter((c) => isMajor(c.league)); expect(l).toHaveLength(42); for (const id of [...l.map((c) => c.id), ...INDIE_IDS, 'SM', 'UL']) { expect(existsSync(`public/logo/${id}.webp`)).toBe(true); expect(hasLogoArt(id)).toBe(true); }
  expect(['AAA-NY', 'SD'].map(hasLogoArt)).toEqual([false, false]);
  setClubs({ labels: { abroad: { 'AMB-NY': { name: '뉴욕 이글스' } }, indie: { 'IND-PJ': '파주 이글스' } } } as never); expect(['AMB-NY', 'IND-PJ', 'AMB-BO', 'IND-YC'].map(hasLogoArt)).toEqual([false, false, true, true]); setClubs(); expect(hasLogoArt('AMB-NY')).toBe(true);
});

test('연봉 계약은 1년이 기본이고, 고르면 비FA 다년계약이 되며 FA 자격 뒤의 해에는 값을 더 얹는다', () => {
  const s = make(90); s.date = '2027-12-05'; let long = 0, over = 0;
  for (const p of pros(s).slice(0, 120)) {
    p.contract = { ...p.contract!, startYear: 2027, endYear: 2027 }; p.nextContract = null; sign(s, p); const n = createNegotiation(s, p, '연봉', 2028), o = n.offers[0], left = faLeft(p) || 1;
    expect(o.years).toBe(1); expect(o.maxYears).toBe(clubYears(s, p, p.teamId!)); expect(o.maxYears).toBeLessThanOrEqual(5); if (p.service < 3) expect(o.maxYears).toBe(1);
    if (!p.hadFa) expect(o.salary).toBeGreaterThanOrEqual(cutFloor(p.contract!.salary));
    const was = [annual(o) / n.want, annual(o) / o.ceiling, o.salary], con = JSON.stringify(p.contract), max = o.maxYears;
    if (max > 1) {
      long++; expect(setYears(s, n.id, max).ok).toBe(true); expect(o.salary).toBeGreaterThanOrEqual(was[2] * 0.999); expect(annual(o) / n.want).toBeCloseTo(was[0], 1); expect(annual(o) / o.ceiling).toBeCloseTo(was[1], 1);
      const top = o.salary; if (max > left && n.buy!.up > 0.1) { over++; setYears(s, n.id, left); expect(top).toBeGreaterThan(o.salary); }
      for (let i = 0; i < 6; i++) setYears(s, n.id, i % 2 ? 1 : max); expect(o.years).toBe(1); expect(Math.abs(o.salary / was[2] - 1)).toBeLessThan(0.001); setYears(s, n.id, max);
    }
    expect(setYears(s, n.id, max + 1).ok).toBe(false); expect(setYears(s, n.id, 0).ok).toBe(false); expect(JSON.stringify(p.contract)).toBe(con);
    if (signDeal(s, n.id, p.teamId!).ok) { expect(p.contract!.endYear - p.contract!.startYear + 1).toBe(o.years); expect(p.contract!.salary).toBe(o.salary); expect(p.contract!.type).toBe(p.contract!.trainee ? p.contract!.type : o.years > 1 ? '다년' : '연봉'); }
    p.agencyId = null as never;
  }
  expect(long).toBeGreaterThan(15); expect(over).toBeGreaterThan(0);
});

test('보류권: 계약이 끝나도 원소속구단하고만 협상하고, FA 승인이나 방출 뒤에만 모든 구단과 계약한다', () => {
  const s = make(91), p = sign(s, pros(s).find((x) => x.service >= 3 && faLeft(x) >= 2 && !x.hadFa)!), club = p.teamId!;
  p.contract = { ...p.contract!, type: '다년', startYear: 2026, endYear: 2027, opt: '선수' }; p.nextContract = null; s.date = '2027-11-07';
  optionDay(s); const it = s.inbox.find((i) => i.type === 'option')!; expect(it.options.map((x) => x.label)).toContain('연봉 협상으로'); expect(it.body).toContain('보류권');
  expect(resolveInbox(s, it.id, 'pass').ok).toBe(true); expect([p.status, p.teamId, !!p.faMarket]).toEqual(['프로', club, false]); expect(canDeclareFa(s, p)).toBe(false); expect(holdText(s, p)).toContain('보류권');
  s.date = '2027-12-05'; expect(availableKind(s, p)).toEqual({ kind: '연봉', startYear: 2028 });
  // 해를 넘겨 미계약이어도 다른 구단과는 협상할 수 없다. 에이전트 계약은 그대로다
  const agent = JSON.stringify(p.agent); s.year = 2028; s.date = '2028-03-02'; expect(availableKind(s, p)).toEqual({ kind: '연봉', startYear: 2028 }); const n = openNegotiation(s, p.id); if (typeof n === 'string') throw new Error(n);
  expect(n.offers.map((o) => o.teamId)).toEqual([club]); n.status = '종료';
  toFree(s, p); expect(availableKind(s, p)!.kind).toBe('입단'); expect(TEAMS.every((x) => canSign(s, p, x.id))).toBe(true); expect(createNegotiation(s, p, '입단', 2028).offers.some((o) => o.teamId !== club)).toBe(true); expect(holdText(s, p)).toContain('자유롭게'); expect(JSON.stringify(p.agent)).toBe(agent);
});

test('새 커리어의 국내 선수는 대부분 1년 계약이고, 예전 저장의 여러 해 계약은 그대로 남는다', () => {
  const s = make(92), l = pros(s).filter((p) => p.nationality === '대한민국' && !p.hadFa), long = l.filter((p) => p.contract!.endYear > p.contract!.startYear);
  expect(long.length / l.length).toBeLessThan(0.08); expect(long.every((p) => p.contract!.type === '다년')).toBe(true);
  const p = l[0]; p.contract = { ...p.contract!, type: '연봉', startYear: 2027, endYear: 2030 }; const t = fromJson(toJson(s), 1); expect(t.players[p.id].contract).toEqual(p.contract); t.date = '2027-12-05'; expect(availableKind(t, t.players[p.id])).toBeNull();
});

test('FA 표시: 올해 신청할 수 있는 선수, 자격만 얻은 선수, 시장에 나온 선수를 구분한다', () => {
  const s = make(93), p = sign(s, pros(s).find((x) => !x.hadFa)!), need = p.college ? 7 : 8; p.nextContract = null; s.date = '2027-06-01';
  const at = (left: number, end: number) => { p.faService = need - left; p.contract = { ...p.contract!, startYear: 2027, endYear: end }; return faMark(s, p)?.text; };
  expect([at(3, 2027), at(1, 2027), at(0, 2027), at(0, 2029), at(1, 2028)]).toEqual([undefined, '올해 FA 예정', '올해 FA', 'FA 자격', undefined]);
  s.date = '2027-12-01'; expect([at(1, 2027), at(0, 2027)]).toEqual([undefined, 'FA 자격']);
  declareFa(s, p); expect(faMark(s, p)!.text).toBe('FA');
});
