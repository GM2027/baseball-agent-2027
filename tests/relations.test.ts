import { LOGO_OF, LOGOS, newLogo } from '../src/engine/data/logos';
import { AGENCY_NAMES, WORLD_AGENCIES } from '../src/engine/data/names';
/** 관계 수치, 경쟁 에이전시, 광고, 선수 요청, 성장 스토리 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay, resolveInbox } from '../src/engine/advance';
import { meet } from '../src/engine/management';
import { dailyAds, offerAd } from '../src/engine/ads';
import { push, REQUESTS, tradePartner } from '../src/engine/requests';
import { startRelation } from '../src/engine/relations';
import { stintsOf } from '../src/engine/clubs';
import { arcOf, timelineOf } from '../src/engine/story';
import { recruitChance, terminate } from '../src/engine/recruiting';
import { addWork, openWorks } from '../src/engine/work';
import { addDays, addYears } from '../src/engine/util';
import { upgrade } from '../src/save/migrate';
import { fromJson, toJson } from '../src/save/db';
import type { GameState, Player, RequestKind } from '../src/engine/types';
import { decide, play } from './bot';

const make = (seed = 21) => newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed });
function take(s: GameState, p: Player, trust = 60) { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; startRelation(s, p); p.trust = trust; return p; }
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.contract!.endYear >= s.year);

test('면담을 되풀이해도 신뢰도는 끝없이 오르지 않는다', () => {
  const s = make(), p = take(s, pros(s)[0], 60);
  for (let i = 0; i < 60; i++) { s.agency.ap = 9; s.date = addDays(s.date, 31); meet(s, p.id); }
  expect(p.trust).toBeGreaterThan(75); expect(p.trust).toBeLessThan(93);
});
test('신뢰도가 낮아도 계약 기간에는 떠나지 않고, 재계약 확률이 크게 달라진다', () => {
  const s = make(), p = take(s, pros(s)[0], 5);
  for (let i = 0; i < 90; i++) { p.trust = Math.min(p.trust, 5); if (s.inbox.some((x) => x.blocking)) decide({ ...s, inbox: s.inbox.filter((x) => x.blocking) } as GameState); s.inbox = s.inbox.filter((x) => !x.blocking && (x.type !== 'request' || x.data?.kind === 'crisis')); nextDay(s); }
  expect(p.agencyId).toBe('me');
  expect(s.inbox.filter((x) => x.data?.kind === 'crisis')).toHaveLength(1);
  const at = (v: number) => { p.trust = v; return recruitChance(s, p, 5, 2); };
  expect(at(10)).toBeLessThan(0.25); expect(at(85)).toBeGreaterThan(0.85);
});
test('계약을 해지하면 그 선수의 진행 중인 업무도 그날 끝난다', () => {
  const s = make(), [a, b] = pros(s), p = take(s, a), q = take(s, b); s.agency.cash = 900000;
  addWork(s, p, 'play'); addWork(s, q, 'play');
  expect(terminate(s, p.id).ok).toBe(true);
  expect(openWorks(s).map((w) => w.pid)).toEqual([q.id]);
});
test('광고: 총액은 선수 몫과 수수료의 합이고, 장부에는 수수료만 회차마다 한 번 들어간다', () => {
  const s = make(), p = take(s, pros(s).sort((a, b) => b.fame - a.fame)[0]), cash = s.agency.cash;
  while (!offerAd(s, p));
  const it = s.inbox.find((i) => i.type === 'sponsor')!;
  expect(s.ads).toHaveLength(0); expect(s.agency.cash).toBe(cash);
  Object.assign(it.data!, { pays: 4, months: 12, cond: 'club' });
  expect(resolveInbox(s, it.id, 'accept').ok).toBe(true);
  const a = s.ads[0];
  for (let i = 0; i < 380; i++) { s.date = addDays(s.date, 1); dailyAds(s); dailyAds(s); }
  expect(a).toMatchObject({ status: '종료', paid: 4 });
  expect(a.earned + a.fee).toBe(a.total);
  expect(s.agency.cash - cash).toBe(a.fee);
  expect(s.ledger.filter((l) => l.key.startsWith(`ad:${a.id}:`))).toHaveLength(4);
});
test('모든 요청은 두세 가지 답이 있고, 성격에 따라 가장 좋은 답이 다르다', () => {
  for (const k of Object.keys(REQUESTS) as RequestKind[]) expect(Object.keys(REQUESTS[k].options).length, k).toBeGreaterThanOrEqual(2);
  const base = make(), best = (kind: RequestKind, personality: Player['personality']) => {
    const v = Object.keys(REQUESTS[kind].options).map((opt) => {
      let sum = 0;
      for (let i = 0; i < 12; i++) { const s = structuredClone(base); s.rng = i * 991; const p = take(s, pros(s)[0]); p.personality = personality; push(s, p, kind, {}); resolveInbox(s, s.inbox.find((x) => x.type === 'request')!.id, opt); sum += p.trust; }
      return [opt, sum] as const;
    });
    return v.sort((a, b) => b[1] - a[1])[0][0];
  };
  expect(best('play', '성실')).not.toBe(best('play', '다혈질'));
  expect(best('abroad', '야심')).toBe('support');
  expect(best('renew', '의리')).not.toBe(best('renew', '야심'));
}, 120000);
test('트레이드는 승인해야 이뤄지고 두 구단의 선수 수와 계약 금액이 그대로다', () => {
  const s = make(), p = take(s, pros(s).find((x) => tradePartner(s, x))!), q = tradePartner(s, p)!, from = p.teamId, to = q.teamId!;
  const count = () => Object.values(s.players).filter((x) => x.teamId === from).length, n = count(), salary = p.contract!.salary;
  push(s, p, 'trade', { qid: q.id, to });
  expect(p.teamId).toBe(from);
  expect(resolveInbox(s, s.inbox.find((x) => x.type === 'request')!.id, 'ok').ok).toBe(true);
  expect([p.teamId, q.teamId, p.contract!.teamId, count(), p.contract!.salary]).toEqual([to, from, to, n, salary]);
  for (const [x, was, now] of [[p, from, to], [q, to, from]] as const) expect(stintsOf(s, x).slice(-2)).toMatchObject([{ id: was, to: s.year }, { id: now, from: s.year, now: true }]);
});
test('성장 스토리는 숨은 성장 데이터가 달라도 같고, 문구에 드러나지 않는다', () => {
  const s = make();
  play(s, 420);
  const list = Object.values(s.players).filter((p) => p.story?.length || p.career.length);
  expect(list.length).toBeGreaterThan(100);
  for (const p of list) {
    const q = { ...p, pot: 99, dev: 1.6, growth: '대기만성' as const };
    expect([arcOf(s, q), timelineOf(s, q)]).toEqual([arcOf(s, p), timelineOf(s, p)]);
    expect(JSON.stringify([arcOf(s, p), timelineOf(s, p)])).not.toMatch(/잠재력|POT/);
  }
});
test('저장하고 불러와도 관계, 광고, 요청이 그대로다. 이전 저장은 채워서 연다', () => {
  const s = make(5);
  play(s, 200);
  expect(fromJson(toJson(s), 1)).toEqual(JSON.parse(JSON.stringify(s)));
  const old = structuredClone(s) as Omit<GameState, 'ads'> & { ads?: unknown };
  old.version = 5; delete old.ads;
  for (const r of old.rivals as Partial<GameState['rivals'][number]>[]) { delete r.region; delete r.logo; delete r.scouting; delete r.founded; delete r.moves; }
  for (const p of Object.values(old.players)) { delete p.rel; delete p.story; }
  const u = upgrade(old);
  expect(u.ads).toEqual([]); expect(u.agency.cash).toBe(s.agency.cash); expect(u.ledger).toEqual(s.ledger);
  expect(u.rivals.every((r) => r.region && r.logo && r.scouting > 0 && Array.isArray(r.moves))).toBe(true);
  expect(new Set(u.rivals.map((r) => r.logo)).size).toBe(u.rivals.length);
    // 이름이 정해진 회사는 어울리는 로고를 쓰고, 겹치는 짝은 없다
    expect(Object.keys(LOGO_OF).sort()).toEqual([...AGENCY_NAMES, ...WORLD_AGENCIES.AMB, ...WORLD_AGENCIES.JPL].sort());
    expect(new Set(Object.values(LOGO_OF)).size).toBe(Object.keys(LOGO_OF).length);
    expect(Object.values(LOGO_OF).every((x) => LOGOS.includes(x))).toBe(true);
    expect(u.rivals.every((r) => !LOGO_OF[r.name] || r.logo === LOGO_OF[r.name])).toBe(true);
    // 이전 저장의 로고는 새 로고로 옮긴다
    const v9 = structuredClone(u) as unknown as { version: number; agency: { logo: string }; rivals: { logo: string }[] }; v9.version = 9; v9.agency.logo = 'b7'; for (const r of v9.rivals) r.logo = 'c3';
    const w = upgrade(v9); expect(LOGOS).toContain(w.agency.logo); expect(w.rivals.map((r) => r.logo)).not.toContain(w.agency.logo); expect(new Set(w.rivals.map((r) => r.logo)).size).toBe(w.rivals.length);
    expect([newLogo('m5'), newLogo('data:image/png;base64,x'), newLogo('kestrel')]).toEqual(['m5', 'data:image/png;base64,x', 'kestrel']);
  expect(Object.values(u.players).filter((p) => p.agencyId === 'me').every((p) => p.rel)).toBe(true);
  play(u, 40);
});
/** 장기 검증 출력. SIM=시드, YEARS=시즌 수 */
test.runIf(process.env.SIM)('sim', () => {
  const s = make(Number(process.env.SIM)), rows: string[] = [], kinds: Record<string, number> = {}, seen = new Set<string>(), arcs: Record<string, number> = {};
  let year = s.year, n = 0, ads = 0, left = 0, had = new Set<string>();
  const reps = () => s.rivals.map((r) => r.reputation).sort((a, b) => b - a);
  play(s, 365 * Number(process.env.YEARS ?? 1) + 3, (g) => {
    for (const i of g.inbox) { if (seen.has(i.id)) continue; seen.add(i.id); if (i.type === 'request') { const k = String(i.data!.kind); kinds[k] = (kinds[k] ?? 0) + 1; n++; } else if (i.type === 'sponsor') ads++; }
    const now = new Set(Object.values(g.players).filter((p) => p.agencyId === 'me').map((p) => p.id));
    for (const id of had) if (!now.has(id)) left++;
    had = now;
    if (g.year === year) return;
    const mine = Object.values(g.players).filter((p) => p.agencyId === 'me'), avg = (f: (p: Player) => number) => (mine.reduce((a, p) => a + f(p), 0) / Math.max(1, mine.length)).toFixed(0);
    const by = (c: string) => g.ledger.filter((l) => l.date.startsWith(`${year}`) && (c === '+' ? l.amount > 0 : c === '-' ? l.amount < 0 : l.category === c)).reduce((a, l) => a + l.amount, 0);
    const pro = Object.values(g.players).filter((p) => p.status === '프로'), first = pro.filter((p) => p.squad === '1군');
    rows.push(`${year} 선수${mine.length}(떠남${left}) 신뢰${avg((p) => p.trust)} 계약${avg((p) => p.rel!.deal)} 구단${avg((p) => p.rel!.club)} | 요청${n} 광고제안${ads} | 수입${by('+')} 광고${by('광고 수수료')} 지출${by('-')} 자금${g.agency.cash} 명성${g.agency.reputation} 국내${g.legacy.ranks.at(-1)!.domestic} | 경쟁사${g.rivals.length} 명성${reps()[0]}~${reps().at(-1)} 폐업${g.news.filter((x) => x.title.endsWith(' 폐업') && x.date === g.date).length} 곤란${g.rivals.filter((r) => r.trouble).length} | 1군 ${(first.reduce((a, p) => a + p.ovr, 0) / first.length).toFixed(1)} 80+${pro.filter((p) => p.ovr >= 80).length} | ${JSON.stringify(g).length >> 10}KB`);
    n = ads = left = 0; year = g.year;
  });
  for (const p of Object.values(s.players)) { const a = arcOf(s, p); if (a) arcs[a.name] = (arcs[a.name] ?? 0) + 1; }
  const biz = s.news.filter((x) => / 폐업$| 설립$/.test(x.title)).length;
  const keys = new Set(s.ledger.map((l) => l.key)).size === s.ledger.length, sum = s.ledger.reduce((a, l) => a + l.amount, 0);
  const back = fromJson(toJson(s), 1); const same = JSON.stringify(back) === JSON.stringify({ ...JSON.parse(JSON.stringify(s)), slot: 1 });
  console.log(rows.join('\n'), '\n요청', JSON.stringify(kinds), '\n스토리', JSON.stringify(arcs), '\n폐업·설립 뉴스', biz, '회사 id', s.rivals.map((r) => r.founded).filter((y) => y >= 2027).length, '장부', keys, sum, s.agency.cash, '저장 왕복', same, s.gameOver ?? '');
}, 900000);
