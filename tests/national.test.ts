/** 새 국제대회, 예비와 최종 엔트리, 대표팀 유니폼, 발표 연출 */
import { existsSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { cupDef, cupPlan, CUPS, fallCup, groupDays, intlDay, intlTable, isGroup, KR, krResult, nationals, natSum, squadOf } from '../src/engine/intl';
import { pickNational } from '../src/engine/legacy';
import { nationTable, placesOf } from '../src/engine/ranking';
import { NATIONS } from '../src/engine/data/ranking';
import { marketParts } from '../src/engine/value';
import { addDays, ageOf } from '../src/engine/util';
import { fromJson, toJson } from '../src/save/db';
import { KIT_NECK } from '../src/ui/fits';
import { gameKit, natKit } from '../src/ui/nation';
import { newsArt } from '../src/ui/Art';
import type { CupKey, GameState } from '../src/engine/types';

const YEAR: Partial<Record<CupKey, number>> = { wc: 2030, og: 2028, ag: 2030, pm: 2027, u18: 2027, u23: 2028, nx: 2027 };
const make = (k: CupKey, seed = 5) => {
  const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed }), n = YEAR[k]! - s.year; s.year = YEAR[k]!;
  for (const p of Object.values(s.players)) { p.birthYear += n; delete p.duty; if (p.contract) { p.contract.startYear += n; p.contract.endYear += n; } }
  return s;
};
const day = (s: GameState, md: string) => { s.date = `${s.year}-${md}`; return intlDay(s); };
const upto = (s: GameState, k: CupKey) => { const d = cupDef({ k }); if (d.pre) day(s, d.pre); if (d.pick) { day(s, d.pick); day(s, addDays(`${s.year}-${d.days[0]}`, -2).slice(5)); } else { s.date = `${s.year}-11-01`; pickNational(s); } return d; };
const run = (s: GameState, k: CupKey) => { upto(s, k).days.forEach((x) => day(s, x)); return s.intl![0]; };

test('대회마다 참가국, 경기 수, 토너먼트, 순위와 세계 랭킹이 맞는다', () => {
  for (const [k, n, g, ko] of [['wc', 20, 40, [6, 6, 6, 6, 3, 3, 4]], ['pm', 12, 30, [3, 3, 5, 4]], ['u18', 12, 30, [3, 3, 5, 4]], ['u23', 12, 30, [3, 3, 5, 4]]] as [CupKey, number, number, number[]][]) {
    const s = make(k), before = new Map(nationTable(s).map((x) => [x.n, x.pts])), cash = s.agency.cash, ovr = Object.values(s.players).map((p) => p.ovr).join(), t = run(s, k), d = cupDef(t);
    expect(t.win, k).toBeTruthy(); expect(new Set(t.groups.flat()).size, k).toBe(n); expect(t.groups.flat()).toContain(KR); for (const x of t.groups.flat()) expect(NATIONS, x).toContain(x);
    const stage = t.games.filter((x) => isGroup(x.r)), size = t.groups[0].length; expect(stage, k).toHaveLength(g); expect(t.games.filter((x) => !isGroup(x.r)).map((x) => x.r), k).toEqual(ko);
    // 같은 날 두 번 뛰거나 같은 상대를 두 번 만나는 나라가 없다
    for (const r of new Set(stage.map((x) => x.r))) { const l = stage.filter((x) => x.r === r).flatMap((x) => [x.a, x.b]); expect(new Set(l).size).toBe(l.length); }
    expect(new Set(stage.map((x) => [x.a, x.b].sort().join())).size).toBe(g); t.groups.forEach((_, i) => expect(intlTable(t, i).every((x) => x.w + x.l === size - 1)).toBe(true));
    const l = placesOf(t); expect(new Set(l).size).toBe(n); expect(l.slice(0, 2)).toEqual([t.win, t.lose]); expect(krResult(t)).not.toBe('');
    expect(d.days).toHaveLength(groupDays(size) + (t.groups.length > 2 ? 3 : 2)); expect(nationTable(s).some((x) => before.get(x.n) !== x.pts)).toBe(true);
    expect(s.agency.cash).toBe(cash); expect(Object.values(s.players).map((p) => p.ovr).join()).toBe(ovr); expect(fromJson(toJson(s), 1).intl).toEqual(s.intl);
  }
});
test('예비 엔트리에서 최종 명단을 뽑고, 규정에 맞는 신분만 부른다', () => {
  const s = make('wc'), d = cupDef({ k: 'wc' }); day(s, d.pre!); const t = s.intl![0], pre = [...t.pre!]; expect(pre.length).toBeGreaterThan(28); expect(t.squad).toBeUndefined(); expect(fromJson(toJson(s), 1).intl).toEqual(s.intl);
  expect(day(s, d.pick!)!.k).toBe('wc'); expect(s.intl).toHaveLength(1); expect(t.pre).toBeUndefined(); expect(t.squad).toHaveLength(24); expect(t.squad!.every((x) => pre.includes(x))).toBe(true);
  // 다친 선수의 자리는 새 선수로 채우고, 우리 선수면 발표 화면을 예약한다
  const out = nationals(s, t)[0]; out.injury = { name: '염좌', until: '2099-01-01' } as never; for (const p of Object.values(s.players)) if (!t.squad!.includes(p.id)) p.agencyId = 'me';
  s.legacy.queue = []; day(s, '03-03'); expect(t.squad).toHaveLength(24); expect(t.squad).not.toContain(out.id); expect(s.legacy.queue.map((q) => q.type)).toEqual(['call']); expect(s.legacy.queue[0].id.endsWith('|1')).toBe(true);
  const u = make('u18'); upto(u, 'u18'); expect(nationals(u, u.intl![0]).every((p) => p.school?.level === '고교' && ageOf(u, p) <= 18)).toBe(true); expect(u.intl![0].squad!.length).toBeGreaterThan(13);
  const y = make('u23'); upto(y, 'u23'); expect(nationals(y, y.intl![0]).every((p) => p.status === '프로' && ageOf(y, p) <= 23)).toBe(true);
});
test('U-23 대회 도중 현역으로 입대한 선수는 남은 경기에 나오지 않는다', () => {
  const s = make('u23'), d = upto(s, 'u23'); for (const x of d.days.slice(0, 4)) day(s, x); const t = s.intl![0], [a, b] = nationals(s, t);
  a.duty = { from: '2028-12-01', until: '2030-06-01' }; b.duty = { from: '2028-12-01', until: '2030-06-01', sm: true }; expect(nationals(s, t)).not.toContain(a); expect(nationals(s, t)).toContain(b);
  const was = JSON.stringify(t.lines![a.id]); for (const x of d.days.slice(4, 6)) day(s, x); expect(JSON.stringify(t.lines![a.id])).toBe(was); day(s, d.days[6]); expect(t.win).toBeTruthy(); expect(a.called).toBeUndefined();
});
test('11월에는 한 대회만 열리고, 규정이 바뀌기 전에 시작한 대회는 끝까지 치른다', () => {
  for (let y = 2027; y < 2040; y++) expect(CUPS.filter((d) => d.fall && d.on(y))).toHaveLength(1);
  expect([fallCup(2027).k, fallCup(2028).k]).toEqual(['pm', undefined]);
  const s = make('pm'), w = cupDef({}); s.date = '2027-11-01'; pickNational(s);
  s.intl = [{ y: 2027, groups: w.pots.length ? [w.pots.map((p) => p[0]), w.pots.map((p) => p[1])] : [], day: 0, games: [], lines: {}, team: [] }];
  const on = w.on; w.on = () => true; const pm = cupDef({ k: 'pm' }), was = pm.on; pm.on = () => false; day(s, '11-12'); w.on = on; pm.on = was;
  for (const x of ['11-13', '11-14', '11-15', '11-16', '11-19', '11-21']) day(s, x);
  expect(s.intl!.map((t) => [t.k, !!t.win])).toEqual([[undefined, true]]);
});
test('남은 일정은 실제로 치른 경기와 같다', () => {
  const s = make('pm'); upto(s, 'pm'); day(s, '11-12'); const t = s.intl![0], plan = cupPlan(t); expect(plan).toHaveLength(6); expect(plan[0].d).toBe('2027-11-13');
  day(s, '11-13'); expect(t.games.filter((x) => x.r === plan[0].r).map((x) => [x.a, x.b])).toEqual(plan[0].pairs); day(s, '11-14'); day(s, '11-15'); day(s, '11-16'); expect(cupPlan(t).map((x) => x.r)).toEqual([3, 4]); day(s, '11-19'); day(s, '11-21'); expect(cupPlan(t)).toEqual([]);
});
test('우리 선수가 뽑히고 우승하면 발표 화면이 한 번씩 예약되고, 활약은 가치와 통산 기록에 남는다', () => {
  let won = false;
  for (let i = 0; i < 40 && !won; i++) {
    const s = make('ag', 5); s.rng = i * 7919 + 13; for (const p of Object.values(s.players)) p.agencyId = 'me';
    const t = run(s, 'ag'), q = s.legacy.queue.filter((x) => x.type === 'call' || x.type === 'champ'); if (t.win !== KR) { expect(q.filter((x) => x.type === 'champ')).toEqual([]); continue; }
    won = true; expect(q.filter((x) => x.type === 'champ').map((x) => x.id)).toEqual(['ag|2030']); expect(q.filter((x) => x.type === 'call')[0].id.startsWith('ag|2030|')).toBe(true);
    const p = s.players[t.mvp!], sum = natSum(p); expect([sum.cups, sum.win, sum.mvp, sum.miss]).toEqual([1, 1, 1, 0]); expect(sum.bat ?? sum.pit).toBeTruthy();
    const now = marketParts(s, p).honor, keep = p.intl; p.intl = []; expect(now).toBeGreaterThan(marketParts(s, p).honor); p.intl = keep;
    expect(newsArt(s.news.find((x) => x.title.startsWith('대한민국, 2030'))!)).toBe('champion'); expect(s.news.find((x) => x.title.startsWith('대한민국, 2030'))!.nt).toBe(KR);
  }
  expect(won).toBe(true);
});
test('나라마다 홈과 원정 유니폼이 있고, 게임에 등록된 그 나라 선수로 선수단을 만든다', () => {
  const s = make('wc'), L = ['대한민국', '일본', '미국', '도미니카 공화국', '멕시코', '쿠바', '베네수엘라', '대만'];
  for (const n of L) { const k = [gameKit(n, true)!, gameKit(n, false)!]; expect(new Set(k).size).toBe(2); expect(k).toContain(natKit(n)); for (const x of k) { expect(KIT_NECK[x], x).toBeTruthy(); expect(statSync(`public/kit/${x}.webp`).size).toBeLessThan(40000); } }
  expect(natKit('도미니카공화국')).toBe('NT-DO'); expect(natKit('오스트리아')).toBeUndefined(); expect(natKit(undefined)).toBeUndefined();
  // 한 벌뿐인 나라는 홈과 원정에서 같은 유니폼을 입는다. 대회에 정해진 나라는 모두 유니폼이 있다
  const one = '푸에르토리코 캐나다 네덜란드 파나마 이탈리아 콜롬비아 호주 이스라엘 니카라과 영국 체코 브라질 중국 필리핀 홍콩 태국 인도네시아 독일 프랑스 스페인 남아프리카공화국 아르헨티나 파키스탄 뉴질랜드'.split(' ');
  expect(new Set([...one, ...L].map(natKit)).size).toBe(32);
  for (const n of one) { const k = natKit(n)!; expect([gameKit(n, true), gameKit(n, false)]).toEqual([k, k]); expect(KIT_NECK[k], k).toBeTruthy(); expect(statSync(`public/kit/${k}.webp`).size).toBeLessThan(40000); }
  for (const c of CUPS) for (const n of c.pots.flat()) expect(natKit(n), `${c.name} ${n}`).toBeTruthy();
  for (const n of ['미국', '일본', '대만', '도미니카 공화국']) { const l = squadOf(s, n, cupDef({ k: 'wc' })); expect(l.length, n).toBeGreaterThan(5); expect(l.every((p) => p.nationality.replace(/\s/g, '') === n.replace(/\s/g, ''))).toBe(true); }
  for (const f of ['tunnel', 'win', 'photo', 'park', 'dome', 'press']) expect(existsSync(`public/scene/${f}.webp`)).toBe(true); expect(existsSync('public/news/champion.webp')).toBe(true);
});
