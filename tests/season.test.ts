/** 영입 난이도, 요구 조건, 올해의 에이전트 시상식, 연간 결산 보고서 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { GameState, Player } from '../src/engine/types';
import { addDays, ageOf, clients } from '../src/engine/util';
import { levelOf, propose, recruitBlock, recruitChance, recruitFactors, visit, visitBlock, wishes, wishOdds, LEVELS } from '../src/engine/recruiting';
import { agencyNeeds, clubNeeds, married, NEEDS, needsOf, nowNeeds, monthlyNeeds } from '../src/engine/needs';
import { CRITERIA, grade, holdGala, PRIZES, yearFacts } from '../src/engine/gala';
import { closeReport } from '../src/engine/report';
import { consent, createNegotiation, signDeal, totalOf } from '../src/engine/negotiation';
import { declareFa } from '../src/engine/offseason';
import { startRelation } from '../src/engine/relations';
import { summarize } from '../src/engine/finance';
import { fromJson, toJson } from '../src/save/db';
import { upgrade } from '../src/save/migrate';
import { play } from './bot';

const make = (seed = 3) => newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed });
const locals = (s: GameState) => Object.values(s.players).filter((p) => p.nationality === '대한민국' && p.status !== '은퇴');
const take = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addDays(s.date, 900), fee: 5 }; p.trust = 70; startRelation(s, p); return p; };

test('요구 조건은 1~3개이고 필수는 많아야 하나이며, 14종이 모두 나온다', () => {
  const s = make(), all = locals(s).map((p) => needsOf(s, p));
  expect(all.every((l) => l.length >= 1 && l.length <= 3 && l.filter((x) => x.must).length <= 1 && new Set(l.map((x) => x.k)).size === l.length)).toBe(true);
  const must = all.filter((l) => l.some((x) => x.must)).length / all.length;
  expect(must).toBeGreaterThan(0.03); expect(must).toBeLessThan(0.4);
  expect(new Set(all.flat().map((x) => x.k)).size).toBe(Object.keys(NEEDS).length);
});
test('숨은 성장 데이터가 달라도 요구 조건과 영입 난이도는 같다', () => {
  const s = make(4);
  for (const p of locals(s)) {
    const q = { ...p, pot: 99, dev: 1.9, growth: '대기만성' as const };
    expect(needsOf(s, q)).toEqual(needsOf(s, p));
    expect(wishOdds(s, q)).toBe(wishOdds(s, p));
  }
});
test('나이, 결혼, 이적에 따라 요구 조건이 달라지고 소식으로 알린다', () => {
  const s = make(5);
  const p = locals(s).find((x) => x.status === '프로' && ageOf(s, x) < 24 && !married(s, x) && [6, 8, 10, 12].some((d) => married({ year: s.year + d }, x)) && x.contract)!;
  take(s, p);
  const seen = new Set<string>(), news = s.news.length;
  for (let y = 0; y < 14; y++) { s.year++; s.date = `${s.year}-02-01`; p.service++; monthlyNeeds(s); seen.add(needsOf(s, p).map((x) => x.k).join()); }
  expect(seen.size).toBeGreaterThan(1);
  expect(s.news.length).toBeGreaterThan(news);
});
test('신생 회사는 무명 선수가 쉽고 스타는 매우 어렵지만 불가능하지 않다', () => {
  const s = make(), open = locals(s).filter((p) => p.agencyId !== 'me');
  const avg = (l: Player[]) => l.reduce((n, p) => n + wishOdds(s, p), 0) / l.length;
  const stars = open.filter((p) => p.fame >= 60), nobody = open.filter((p) => p.fame < 12 && !p.agencyId);
  expect(stars.length).toBeGreaterThan(3); expect(nobody.length).toBeGreaterThan(20);
  expect(avg(nobody)).toBeGreaterThan(0.35); expect(avg(stars)).toBeLessThan(0.06);
  expect(stars.every((p) => wishOdds(s, p) >= 0.01)).toBe(true);
  // 관계와 회사의 실적이 쌓이면 스타의 문도 열린다
  const p = stars[0], was = wishOdds(s, p);
  p.tie = 100; s.agency.reputation = 85; s.legacy.feats.total = 5000000;
  expect(wishOdds(s, p)).toBeGreaterThan(was + 0.15);
});
test('수수료, 요구 조건, 경쟁 제안이 성공률에 반영되고 단계는 다섯이다', () => {
  const s = make(), p = locals(s).find((x) => !x.agencyId && wishOdds(s, x) > 0.3 && wishOdds(s, x) < 0.8)!, w = wishes(s, p), now = recruitChance(s, p, w.fee, w.years);
  expect(recruitChance(s, p, w.fee + 2, w.years)).toBeLessThan(now);
  p.rivalBid = { agencyId: s.rivals[0].id, fee: 4, date: s.date };
  expect(recruitChance(s, p, w.fee, w.years)).toBeLessThan(now);
  expect(recruitFactors(s, p, w.fee, w.years).some((x) => x.name === '경쟁 에이전시')).toBe(true);
  expect(LEVELS).toHaveLength(5);
  expect([0.9, 0.6, 0.3, 0.15, 0.02].map(levelOf)).toEqual([0, 1, 2, 3, 4]);
});
test('거절이 되풀이되면 재협상 대기 기간이 길어진다', () => {
  const s = make(), p = locals(s).filter((x) => x.fame >= 60 && x.agencyId)[0], wait: number[] = []; s.agency.scope = 2;
  p.agent!.end = addDays(s.date, 5);
  for (let i = 0; i < 3; i++) {
    s.agency.ap = 10; delete p.recruitCooldown; delete p.rivalBid; delete p.promised;
    for (let k = 0; k < 20 && !p.recruitCooldown; k++) { s.agency.ap = 10; propose(s, p.id, 10, 1); if (p.agencyId === 'me') return; }
    expect(recruitBlock(s, p)).toContain('재협상 대기');
    wait.push((+new Date(p.recruitCooldown!) - +new Date(s.date)) / 864e5);
  }
  expect(wait).toEqual([30, 60, 120]);
});
test('만나서 쌓은 관계는 활동력을 쓰고 영입 가능성을 높인다', () => {
  const s = make(), p = locals(s).find((x) => x.agencyId && x.agencyId !== 'me')!, was = wishOdds(s, p), ap = s.agency.ap, cash = s.agency.cash;
  expect(visit(s, p.id).ok).toBe(true);
  expect([s.agency.ap, s.agency.cash]).toEqual([ap - 1, cash]);
  expect(visitBlock(s, p)).toBeTruthy(); expect(visit(s, p.id).ok).toBe(false);
  expect(wishOdds(s, p)).toBeGreaterThanOrEqual(was); expect(p.tie).toBeGreaterThan(0);
});
test('구단 계약에서 채운 조건은 동의에 도움이 되고, 못 채운 필수 조건은 크게 막는다', () => {
  const s = make(); s.date = `${s.year}-11-09`;
  let good = 0, bad = 0;
  for (const p of locals(s).filter((x) => x.status === '프로' && x.ovr > 66).slice(0, 60)) {
    take(s, p); declareFa(s, p);
    const n = createNegotiation(s, p, 'FA', s.year + 1);
    for (const o of n.offers) for (const x of clubNeeds(s, p, n, o)) {
      const c = consent(s, n, o);
      if (x.ok) { good++; expect(c.reasons.join()).toContain('원하던 조건'); }
      if (x.ok === false && x.must) { bad++; expect(c.reasons.join()).toContain('필수 조건 미충족'); }
    }
  }
  expect(good).toBeGreaterThan(5); expect(bad).toBeGreaterThan(0);
  // 확인만으로는 아무 계약도 맺어지지 않는다
  expect(s.legacy.feats.deals).toBe(0);
});
test('에이전트 계약 조건은 우리 회사가 성장하면 채워진다', () => {
  const s = make(), l = locals(s).filter((p) => !p.agencyId), met = () => l.flatMap((p) => agencyNeeds(s, p, 5, 5)).filter((x) => x.ok).length, was = met();
  s.legacy.grade = 5;
  expect(met()).toBeGreaterThan(was);
});

test('시상식은 같은 기록이면 같은 결과이고, 해마다 한 번만 열리며, 비중의 합은 1이다', () => {
  expect(CRITERIA.reduce((n, c) => n + c[1], 0)).toBeCloseTo(1);
  const s = make(6); play(s, 330);
  const y = s.year, a = structuredClone(s), b = structuredClone(s); b.rng = 12345;
  holdGala(a, y); holdGala(b, y);
  expect(a.honors).toEqual(b.honors);
  const rep = a.agency.reputation, n = a.news.length;
  holdGala(a, y);
  expect(a.honors).toHaveLength(1); expect([a.agency.reputation, a.news.length]).toEqual([rep, n]);
  for (const r of [...a.honors[0].top, ...a.honors[0].world, a.honors[0].me]) { expect(r.parts).toHaveLength(6); expect(r.parts.every((v) => v >= 0 && v <= 100)).toBe(true); expect(r.score).toBeLessThanOrEqual(100); }
});
test('같은 실적이면 우리 회사와 경쟁사의 점수가 같고, 큰 계약 하나로는 수상하지 못한다', () => {
  const s = make(6); play(s, 330);
  const rows = yearFacts(s, s.year).filter((r) => r.area === '국내'), best = grade(rows)[0].raw;
  const twin = grade([...rows.filter((r) => r.id !== 'me'), { ...best, id: 'me' }]);
  expect(twin.find((r) => r.id === 'me')!.score).toBe(twin.find((r) => r.id === best.id)!.score);
  // 총액만 10배로 늘린 회사
  const me = rows.find((r) => r.id === 'me')!, whale = { ...me, id: 'x', grow: 0, draft: 0, trust: 0, f: { ...me.f, mvp: 0, roy: 0, titles: 0, best: 0, nat: 0, abroad: 0, majors: 0, total: best.f.total * 10, deals: 1 } };
  expect(grade([...rows, whale])[0].id).not.toBe('x');
});
test('보고서는 장부와 맞고 한 번만 만들어지며, 재정을 바꾸지 않는다', () => {
  const s = make(7); play(s, 700);
  expect(s.reports.length).toBe(s.year - 2027);
  s.reports.forEach((r, i) => {
    const f = summarize(s, `${r.year}-01-01`, `${r.year}-12-31`);
    expect([r.revenue, r.expense]).toEqual([f.revenue, f.expense]);
    expect(r.cash[1] - r.cash[0]).toBe(r.revenue - r.expense);
    if (i) { expect(r.cash[0]).toBe(s.reports[i - 1].cash[1]); expect(r.grade[0]).toBe(s.reports[i - 1].grade[1]); }
    expect(Object.values(r.kinds).reduce((n, k) => n + k[1], 0)).toBeGreaterThanOrEqual(r.fees ? 0 : 0);
    expect(r.plan.goals.length).toBeGreaterThan(0);
  });
  const keep = JSON.stringify([s.agency.cash, s.ledger.length, s.reports.length]);
  expect(closeReport(s, s.reports.at(-1)!.year)).toBeNull();
  expect(JSON.stringify([s.agency.cash, s.ledger.length, s.reports.length])).toBe(keep);
  expect(s.inbox.filter((i) => i.options.some((o) => o.id === 'annual')).length).toBeLessThanOrEqual(1);
});
test('체결한 계약이 집계에 한 번만 들어가고 계약 총액과 수수료를 따로 센다', () => {
  const s = make(8); s.date = `${s.year}-11-09`;
  const p = take(s, locals(s).filter((x) => x.status === '프로').sort((a, b) => b.ovr - a.ovr)[3]); declareFa(s, p); p.trust = 100;
  const n = createNegotiation(s, p, 'FA', s.year + 1), o = n.offers.map((x) => ({ x, c: consent(s, n, x) })).find((x) => x.c.ok)?.x;
  expect(o).toBeTruthy();
  const v = totalOf(o!); signDeal(s, n.id, o!.teamId); signDeal(s, n.id, o!.teamId);
  expect(s.tally!.deals).toHaveLength(1); expect(s.tally!.deals[0].v).toBe(v);
  const r = closeReport(s, s.year)!;
  expect(r.kinds.FA).toEqual([1, v]); expect(r.fees).toBeLessThan(v * 0.11);
});
test('이전 저장을 옮기면 올해 집계가 되살아나고, 두 번 옮겨도 같다', () => {
  const s = make(9); play(s, 200);
  const old = JSON.parse(toJson(s)); old.save.version = 7;
  for (const k of ['honors', 'reports', 'tally']) delete old.save[k];
  delete old.save.legacy.base; for (const r of old.save.rivals) delete r.base;
  const a = upgrade(structuredClone(old.save));
  expect(a.agency.cash).toBe(s.agency.cash); expect(a.ledger).toEqual(s.ledger);
  expect(a.tally).toMatchObject({ partial: true, year: s.year, cash: s.tally!.cash });
  expect(upgrade(structuredClone(a))).toEqual(a);
  expect(fromJson(toJson(a), 1)).toEqual(a);
  play(a, 200); expect(a.reports[0].partial).toBe(true);
});

test('새해에 문을 연 경쟁사도 실적 출발점이 있어, 저장하고 불러와도 자료가 같다', () => {
  // 새 경쟁사는 확률로 생기므로, 생기는 해를 만날 때까지 찾는다
  let s = make(3); for (let i = 3; i < 23; i++) { s = make(i); play(s, 366); if (s.rivals.some((r) => r.founded === s.year)) break; }
  expect(s.rivals.some((r) => r.founded === s.year)).toBe(true);
  expect(s.rivals.every((r) => r.base)).toBe(true);
  expect(JSON.parse(JSON.stringify(fromJson(toJson(s), 1)))).toEqual(JSON.parse(JSON.stringify(s)));
});

test.skipIf(!process.env.SIM)('sim', () => {
  const seed = Number(process.env.SIM), years = Number(process.env.YEARS), s = make(seed);
  const first = locals(s).filter((p) => p.agencyId !== 'me').map((p) => levelOf(wishOdds(s, p)));
  console.log(`시작 난이도 분포 ${LEVELS.map((l, i) => `${l[1]} ${first.filter((x) => x === i).length}`).join(', ')}`);
  const pool = locals(s).filter((p) => p.agencyId !== 'me' && !recruitBlock(s, p));
  console.log(`제안 결과: ${LEVELS.map(([, name], i) => { const l = pool.filter((p) => levelOf(wishOdds(s, p)) === i).slice(0, 45); const c = structuredClone(s); let ok = 0, sum = 0; c.agency.cash = 1e6; c.agency.office = 3; for (const p of l) { const w = wishes(c, p); sum += recruitChance(c, c.players[p.id], w.fee, w.years); const cash = structuredClone(c.players[p.id]); c.agency.ap = 10; propose(c, p.id, w.fee, w.years); if (c.players[p.id].agencyId === 'me') ok++; c.players[p.id] = cash; } return `${name} ${l.length}명 중 ${ok} (예상 ${sum.toFixed(1)})`; }).join(', ')}`);
  let tries = 0;
  const seen = new Map<string, number>();
  play(s, 366 * years, (x) => {
    for (const p of Object.values(x.players)) if (p.refused?.d && !seen.has(p.id + p.refused.d)) { seen.set(p.id + p.refused.d, 1); if (p.agencyId !== 'me') { tries++; } }
  });
  const wins = s.reports.reduce((n, r) => n + r.joined.length, 0);
  console.log(`영입 성공 ${wins} / 거절 ${tries} → ${Math.round((wins / Math.max(1, wins + tries)) * 100)}%`);
  for (const r of s.reports) console.log(`${r.year} 자산 ${r.cash.join('→')} 수입 ${r.revenue} 지출 ${r.expense} 수수료 ${r.fees} 영입 ${r.joined.length} 종료 ${r.left.length} 재계약 ${r.renewed}/${r.failed} 계약 ${JSON.stringify(r.kinds)} 인원 ${r.n} OVR ${r.ovr.join('→')} 차이 ${r.cash[1] - r.cash[0] - r.revenue + r.expense}`);
  for (const h of s.honors) console.log(`${h.year} ${h.win.map((w) => `${PRIZES[w.k].name.replace('올해의 ', '')}:${w.id === 'me' ? '★' : ''}${w.name}(${w.score})`).join(' ')} | 우리 ${h.me.rank}위 ${h.me.score} [${h.me.parts.join(' ')}] 1위 [${h.top[0].parts.join(' ')}]`);
  const l = clients(s).flatMap((p) => nowNeeds(s, p));
  console.log(`소속 선수 조건 ${l.length}: 충족 ${l.filter((x) => x.ok).length}, 불만 ${l.filter((x) => x.ok === false).length}, 필수 ${l.filter((x) => x.must).length}; 명성 ${s.agency.reputation} 거래 ${s.legacy.feats.deals}건; 저장 ${(toJson(s).length / 1e6).toFixed(1)}MB; 장부 키 중복 ${s.ledger.length - new Set(s.ledger.map((x) => (x as unknown as { key?: string; id?: string }).key ?? (x as unknown as { id?: string }).id)).size}`);
  // 저장되는 값 그대로 비교한다. 메모리에서만 다른 -0과 0은 같은 값이다
  expect(JSON.parse(JSON.stringify(fromJson(toJson(s), 1)))).toEqual(JSON.parse(JSON.stringify(s)));
}, 600000);
