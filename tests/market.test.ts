/** 숨은 유망주 발굴, FA 입찰 경쟁, 시장 가치 변동 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { GameState, Player } from '../src/engine/types';
import { advance, nextDay, resolveInbox } from '../src/engine/advance';
import { addDays, ageOf, clients } from '../src/engine/util';
import { goesAbroad, annual, bargain, BIG_FA, clubFit, clubRank, consent, createNegotiation, payroll, preference, pushOdds, pushTerms, rejectOffer, roleOf, signDeal, totalOf, updateNegotiations, walkRisk } from '../src/engine/negotiation';
import { declareFa } from '../src/engine/offseason';
import { drivers, ensureMarket, expectedSalary, faRange, revalue, similar, yoy } from '../src/engine/market';
import { marketParts, marketSalary, marketValue, outlookOf } from '../src/engine/value';
import { addFind, kindOf, opinion, rivalsOnFinds, stageForm, stageText, strengths, watchers, youthStage } from '../src/engine/gems';
import { startMission } from '../src/engine/recruiting';
import { startRelation } from '../src/engine/relations';
import { editPlayer } from '../src/engine/editor';
import { fromJson, toJson } from '../src/save/db';
import { upgrade } from '../src/save/migrate';
import { era, ops } from '../src/engine/stats';
import { play } from './bot';

const make = (seed = 3) => newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed });
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국');
const take = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addDays(s.date, 900), fee: 5 }; p.trust = 70; startRelation(s, p); return p; };
const star = (s: GameState) => { s.date = `${s.year}-11-09`; const p = take(s, pros(s).filter((x) => ageOf(s, x) <= 31).sort((a, b) => b.ovr - a.ovr)[0]); declareFa(s, p); return { p, n: createNegotiation(s, p, 'FA', s.year + 1) }; };

test('모든 프로 선수에게 시장 가치가 있고, 평가를 거듭해도 계약과 재정은 그대로다', () => {
  const s = make(), all = Object.values(s.players).filter((p) => p.status === '프로' || p.status === '무소속');
  expect(all.every((p) => p.mv!.length > 0 && marketValue(s, p) > 0)).toBe(true);
  const keep = () => JSON.stringify([s.agency.cash, s.ledger, Object.values(s.players).map((p) => [p.contract, p.nextContract, p.ovr, p.pot])]), was = keep();
  const p = pros(s).sort((a, b) => b.ovr - a.ovr)[5], v = marketValue(s, p);
  // 능력치가 갑자기 크게 바뀌어도 한 번에는 제한된 폭만 움직인다
  const ovr = p.ovr; p.ovr = 95; revalue(s, 1);
  expect(marketValue(s, p) / v).toBeLessThan(1.21); expect(marketValue(s, p)).toBeGreaterThan(v);
  p.ovr = 50; revalue(s, 2);
  expect(marketValue(s, p)).toBeGreaterThan(v * 0.7);
  p.ovr = ovr;
  expect(keep()).toBe(was);
});
test('화면에 보이는 요인과 연봉, 발굴 보고서는 숨은 성장 데이터가 달라도 같다. 총액에 주는 영향은 어린 선수에게만 조금 있다', () => {
  const s = make(6);
  play(s, 150);
  for (const p of Object.values(s.players)) {
    const q = { ...p, pot: 99, dev: 1.6, growth: '대기만성' as const };
    const all = (x: Player) => [marketValue(s, x), marketSalary(s, x), marketParts(s, x), drivers(s, x), opinion(s, x), strengths(x), stageText(x), watchers(s, x).map((r) => r.id), kindOf(s, x)];
    expect(all(q)).toEqual(all(p));
    const r = outlookOf(s, q, 5) / outlookOf(s, p, 5); if (ageOf(s, p) > 26 || p.status === '아마추어') expect(r).toBe(1); else expect(r).toBeLessThan(1.25);
  }
  expect(JSON.stringify(s.news) + JSON.stringify(s.inbox) + JSON.stringify(s.finds)).not.toMatch(/잠재력|POT|성장 등급/);
}, 60000);
test('프로필에 쓰는 값: 예상 연봉, FA 범위, 요인, 유사 계약', () => {
  const s = make(8);
  for (const p of pros(s).slice(0, 80)) {
    const [lo, hi] = faRange(s, p), v = marketValue(s, p);
    expect(lo).toBeLessThanOrEqual(v); expect(hi).toBeGreaterThanOrEqual(v);
    expect(expectedSalary(s, p)).toBeGreaterThanOrEqual(3000);
    for (const x of similar(s, p)) { expect(x.contract).toBeTruthy(); expect(x.id).not.toBe(p.id); }
  }
  const p = pros(s)[0], r = yoy(s, p);
  expect(r).not.toBeNull();
  editPlayer(s, p.id, { ratings: Object.fromEntries(Object.entries(p.ratings).map(([k, x]) => [k, Math.min(99, (x as number) + 8)])) });
  expect(yoy(s, s.players[p.id])!).toBeCloseTo(r!, 0);
});
test('고교, 대학, 독립리그 선수도 시즌 성적이 쌓이고 기록으로 남는다', () => {
  const s = make(4);
  play(s, 240);
  const am = Object.values(s.players).filter((p) => youthStage(p)), done = am.filter((p) => p.minorBat || p.minorPit);
  expect(done.length / am.length).toBeGreaterThan(0.8);
  expect(am.some((p) => p.indie)).toBe(true);
  if (process.env.SHOW) for (const l of ['고교', '대학', '독립'] as const) {
    const g = am.filter((p) => (l === '독립' ? p.indie : p.school?.level === l)), b = g.filter((p) => p.minorBat), t = g.filter((p) => p.minorPit);
    const avg = (a: number[]) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(3);
    console.log(l, g.length, 'OPS', avg(b.map((p) => ops(p.minorBat!))), 'ERA', avg(t.map((p) => era(p.minorPit!))), 'OVR', avg(g.map((p) => p.ovr)), '평가', g.map((p) => stageForm(p) ?? 0).sort((x, y) => x - y).filter((_, i, a) => i % Math.ceil(a.length / 9) === 0).map((v) => v.toFixed(1)).join(' '));
  }
  play(s, 80);
  expect(Object.values(s.players).some((p) => p.youth?.length && p.status === '아마추어')).toBe(true);
  expect(Object.values(s.players).filter((p) => p.status === '아마추어').every((p) => !p.minorBat && !p.minorPit)).toBe(true);
}, 60000);
test('발굴 의뢰는 보고서와 알림을 남기고, 능력치는 바꾸지 않는다', () => {
  const s = make(5); s.agency.scope = 2;
  expect(startMission(s, '무소속').ok).toBe(true);
  const snap = Object.fromEntries(Object.values(s.players).map((p) => [p.id, [p.ovr, p.pot]]));
  while (s.missions.length && s.date.slice(5) < '01-31') nextDay(s);
  expect(s.finds).toHaveLength(5);
  for (const f of s.finds) { const p = s.players[f.pid]; expect([p.ovr, p.pot]).toEqual(snap[p.id]); expect(p.scout).toBeGreaterThanOrEqual(60); }
  const it = s.inbox.find((i) => i.title.startsWith('무소속 발굴 보고서'))!;
  expect(it.options[0].id).toBe('report');
  expect(resolveInbox(s, it.id, 'report').ok).toBe(true);
  // 계약하지 않고 두면 다른 에이전시가 먼저 데려갈 수 있다
  const p = s.players[s.finds[0].pid]; p.agencyId = null; p.agent = null; p.fame = 60;
  for (let i = 0; i < 400 && !p.agencyId; i++) { s.finds[0].d = s.date; rivalsOnFinds(s); }
  expect(p.agencyId).not.toBe('me');
});
test('FA 입찰: 모든 구단이 나서지는 않고, 제안마다 역할과 선호도, 금액이 다르다', () => {
  let offers = 0, games = 0;
  for (let i = 0; i < 8; i++) {
    const s = make(20 + i), { p, n } = star(s);
    offers += n.offers.filter((o) => o.teamId.length === 2).length; games++;
    for (const o of n.offers) {
      expect(['주전', '주전 경쟁', '백업', '육성']).toContain(roleOf(s, p, o.teamId));
      expect(['매우 높음', '높음', '보통', '낮음']).toContain(preference(s, p, o.teamId));
      expect(clubRank(s, o.teamId)).toBeNull();
      expect(annual(o)).toBeLessThanOrEqual(o.ceiling * 1.02);
      expect(clubFit(s, p, o.teamId).score).toBeTypeOf('number');
    }
    expect(p.contract).toBeNull();
    expect(s.inbox.filter((x) => x.negId === n.id).length).toBe(n.offers.length ? 1 : 0);
  }
  expect(offers / games).toBeGreaterThan(1); expect(offers / games).toBeLessThan(8);
});
test('제안을 거절하면 그 구단은 다시 오지 않고, 무리한 요구에는 철회할 수 있다', () => {
  let gone = 0, tries = 0, up = 0;
  for (let i = 0; i < 25; i++) {
    const s = make(40), { p, n } = star(s); s.rng = i * 7919;
    if (n.offers.length < 2) continue;
    const id = n.offers[0].teamId, best = n.offers[1].teamId;
    if (!i) {
      expect(rejectOffer(s, n.id, id).ok).toBe(true); expect(rejectOffer(s, n.id, id).ok).toBe(false);
      for (let d = 0; d < 60; d++) { const was = new Map(n.offers.map((o) => [o.teamId, annual(o)])); s.date = addDays(s.date, 1); updateNegotiations(s); expect(n.offers.some((o) => o.teamId === id)).toBe(false); if (n.offers.some((o) => annual(o) > (was.get(o.teamId) ?? 1e9))) up++; }
      expect(p.status).toBe('무소속'); expect(p.contract).toBeNull();
      continue;
    }
    tries++;
    const r = bargain(s, n.id, best, 'bold');
    if (!n.offers.some((o) => o.teamId === best)) { gone++; expect(r.ok).toBe(false); }
  }
  expect(gone).toBeGreaterThan(0); expect(gone).toBeLessThan(tries); expect(up).toBeGreaterThan(0);
  const n = star(make(41)).n;
  expect(walkRisk(n, 'safe', 0)).toBe(0); expect(walkRisk({ ...n, kind: '연봉' }, 'bold', 0)).toBe(0);
  // 회사가 성장할수록 수락 확률은 오르고 철회 위험은 준다
  { const o = n.offers[0], t = pushTerms(n, o, 'bold'); expect(pushOdds(o, t, 5)).toBeGreaterThan(pushOdds(o, t, 0)); expect(walkRisk(n, 'bold', 5)).toBeLessThan(walkRisk(n, 'bold', 0)); }
});
test('대형 FA는 승인한 뒤에만 발표되고, 수수료는 한 번만 들어온다', () => {
  for (let i = 0; i < 20; i++) {
    const s = make(60 + i), { p, n } = star(s), o = [...n.offers].filter((x) => totalOf(x) >= BIG_FA && consent(s, n, x).ok)[0];
    if (!o) continue;
    expect(s.legacy.queue.some((q) => q.type === 'deal')).toBe(false);
    const cash = s.agency.cash;
    expect(signDeal(s, n.id, o.teamId).ok).toBe(true); expect(signDeal(s, n.id, o.teamId).ok).toBe(false);
    expect(s.legacy.queue.filter((q) => q.type === 'deal')).toHaveLength(1);
    expect(s.news.some((x) => x.title.startsWith('[대형 FA]') && x.playerId === p.id)).toBe(true);
    expect(s.agency.cash - cash).toBe(Math.round(o.bonus * 0.05));
    expect(s.inbox.some((x) => x.negId === n.id)).toBe(false);
    return;
  }
  throw new Error('대형 FA가 나오지 않았다');
});
test('2월까지 팀을 못 찾은 FA는 미계약 상태로 협상을 이어 간다', () => {
  const s = make(9), { p, n } = star(s);
  s.date = `${s.year + 1}-01-31`; s.year++; n.offers = []; n.no = [];
  const want = n.want;
  s.date = addDays(s.date, 1); updateNegotiations(s);
  expect(n.want).toBeLessThan(want); expect(n.status).toBe('진행'); expect(p.contract).toBeNull();
  expect(s.news.some((x) => x.title.includes('미계약 FA'))).toBe(true);
});
test('저장 왕복과 이전 저장(버전 6) 열기', () => {
  const s = make(5);
  play(s, 330);
  expect(fromJson(toJson(s), 1)).toEqual(JSON.parse(JSON.stringify(s)));
  const old = JSON.parse(JSON.stringify(s));
  old.version = 6; delete old.finds; delete old.demand;
  for (const p of Object.values(old.players) as Partial<Player>[]) { delete p.mv; delete p.youth; delete p.indie; }
  const u = upgrade(old);
  expect(u.finds).toEqual([]); expect(u.ledger).toEqual(s.ledger); expect(u.agency.cash).toBe(s.agency.cash);
  expect(pros(u).every((p) => p.mv!.length >= 1)).toBe(true);
  expect(clients(u).length).toBe(clients(s).length);
  play(u, 60);
  ensureMarket(u); advance(u, 'day');
}, 60000);

/** 장기 검증 출력. MARKET=시드, YEARS=시즌 수 */
test.runIf(process.env.MARKET)('market sim', () => {
  const s = make(Number(process.env.MARKET)), rows: string[] = [], start = new Map<string, { ovr: number; kind: string; y: number; by: string }>(), end = new Map<string, number>();
  let year = s.year, stops = 0, tips = 0, clientsFa = 0; const fa: Record<number, number[]> = {}, seen = new Set<string>(), raise = { n: 0 }, lost = new Set<string>(), mineSigned = new Set<string>(), gone = new Set<string>(), signed = new Set<string>();
  play(s, 365 * Number(process.env.YEARS ?? 1) + 3, (g) => {
    for (const f of g.finds) { if (!start.has(f.pid)) { start.set(f.pid, { ovr: f.ovr, kind: f.kind, y: g.year, by: f.by }); if (f.by === '제보') tips++; } }
    for (const id of start.keys()) { const p = g.players[id]; if (!p) { gone.add(id); continue; } end.set(id, Math.max(p.status === '은퇴' ? 0 : p.ovr, end.get(id) ?? 0)); if (p.agencyId === 'me') mineSigned.add(id); }
    for (const x of g.news) { if (x.date !== g.date) break; if (seen.has(x.id)) continue; seen.add(x.id); if (x.title.endsWith('제안 상향')) raise.n++; if (x.title.endsWith('먼저 영입')) lost.add(x.playerId!); }
    for (const p of Object.values(g.players)) { const c = p.contract; if (c?.type === 'FA' && c.signedOn >= addDays(g.date, -1) && !signed.has(p.id + c.signedOn)) { signed.add(p.id + c.signedOn); (fa[g.year] ??= []).push(totalOf({ ...c, years: c.endYear - c.startYear + 1 })); if (p.agencyId === 'me') clientsFa++; } }
    if (g.inbox.some((i) => i.title.startsWith('발굴 제보') && i.date === g.date)) stops++;
    if (g.year === year) return;
    const list = pros(g), v = list.map((p) => marketValue(g, p)).sort((a, b) => b - a), ch = list.map((p) => { const m = p.mv ?? [], a = m.filter((x) => x.y === year - 1).at(-1), b = m.filter((x) => x.y === year).at(-1); return a && b ? b.v / a.v - 1 : 0; }).sort((a, b) => b - a), F = (fa[year] ?? []).sort((a, b) => b - a);
    const load = Object.keys(g.teams).map((t) => payroll(g, t) / g.teams[t].cap);
    rows.push(`${year} 제보${tips} 상향${raise.n} | FA ${F.length}건 최고${Math.round((F[0] ?? 0) / 10000)}억 중앙${Math.round((F[F.length >> 1] ?? 0) / 10000)}억 합${Math.round(F.reduce((a, b) => a + b, 0) / 10000)}억 대형${F.filter((x) => x >= BIG_FA).length} 내선수${clientsFa} | 샐러리캡 사용 ${Math.round(Math.min(...load) * 100)}~${Math.round(Math.max(...load) * 100)}% | 가치 1위${Math.round(v[0] / 10000)}억 100위${(v[99] / 10000).toFixed(1)}억 중앙${(v[v.length >> 1] / 10000).toFixed(1)}억 합${Math.round(v.reduce((a, b) => a + b, 0) / 10000)}억 변동 +${Math.round(ch[0] * 100)}/${Math.round(ch[ch.length >> 1] * 100)}/${Math.round(ch.at(-1)! * 100)}% | 독립 ${Object.values(g.players).filter((p) => p.indie).length} | 자금${g.agency.cash} 1군 ${(list.filter((p) => p.squad === '1군').reduce((a, p) => a + p.ovr, 0) / Math.max(1, list.filter((p) => p.squad === '1군').length)).toFixed(1)} | ${JSON.stringify(g).length >> 10}KB`);
    tips = 0; raise.n = 0; clientsFa = 0; year = g.year;
  });
  const by: Record<string, { n: number; up: number; star: number; first: number }> = {};
  for (const [id, f] of start) { const k = (by[f.kind] ??= { n: 0, up: 0, star: 0, first: 0 }), top = end.get(id) ?? f.ovr; k.n++; if (top - f.ovr >= 8) k.up++; if (top >= 62) k.first++; if (top >= 72) k.star++; }
  console.log(rows.join('\n'), '\n발굴', start.size, JSON.stringify(by), '우리 영입', mineSigned.size, '경쟁사 선점', lost.size, '떠남', gone.size, '\n장부', new Set(s.ledger.map((l) => l.key)).size === s.ledger.length, s.ledger.reduce((a, l) => a + l.amount, 0), s.agency.cash, '저장 왕복', JSON.stringify(fromJson(toJson(s), 1)) === JSON.stringify({ ...JSON.parse(JSON.stringify(s)), slot: 1 }), '연봉 기준 예', marketSalary(s, pros(s)[0]), addFind.length);
}, 900000);
test('국내 드래프트 출신의 대형 FA도 해외로 가면 해외 진출 화면이 나온다', () => {
  expect(goesAbroad({ nationality: '대한민국' }, null, 'AMB-LA')).toBe(true); expect(goesAbroad({ nationality: '대한민국' }, 'TWL-TP', 'AMB-LA')).toBe(true);
  expect(goesAbroad({ nationality: '대한민국' }, 'AMB-NY', 'AMB-LA')).toBe(false); expect(goesAbroad({ nationality: '미국' }, null, 'AMB-LA')).toBe(false); expect(goesAbroad({ nationality: '대한민국' }, 'AMB-NY', 'SD')).toBe(false);
  const s = make(61), { p, n } = star(s), o = n.offers[0]; p.trust = 100;
  p.draft = { year: 2018, round: 1, pick: 1, teamId: 'SD' } as never;
  Object.assign(o, { teamId: 'AMB-LA', salary: 900000, bonus: 900000, years: 4 }); n.want = n.floor = 1; n.offers = [o];
  const r = signDeal(s, n.id, o.teamId); expect(r.ok, r.msg).toBe(true); expect(p.status).toBe('해외');
  expect(s.legacy.queue.filter((q) => q.type === 'deal').map((q) => q.id.split('|')[5])).toEqual(['abroad']);
});
