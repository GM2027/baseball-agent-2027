import { expect, test } from 'vitest';
import { hasCrest } from '../src/ui/Crest';
import { INDIE_IDS } from '../src/engine/data/indie';
import { farmChamp, farmDay, farmNews, farmPast, farmTable } from '../src/engine/farm';
import { ABROAD_ALL, FARM, FARM_CLUBS, farmClub, farmGroups, FARMS, MARKS } from '../src/engine/data/farm';
import { GROUPS, OVERSEAS_CLUBS, isMajor } from '../src/engine/data/overseas';
import { clubLogo, setClubs, teamName } from '../src/engine/data/teams';
import { applyRosterPatch } from '../src/engine/rosterPatch';
import { fromJson, toJson } from '../src/save/db';
import { newGame } from '../src/engine/newGame';

const make = () => newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 5 });

test('미국 150개, 일본 14개, 대만 6개 구단의 코드와 이름이 겹치지 않고 모구단마다 다섯 단계가 있다', () => {
  expect(FARMS.map((k) => FARM_CLUBS.filter((c) => c.level === k).length)).toEqual([30, 30, 30, 30, 30, 14, 6]);
  for (const k of ['id', 'name'] as const) expect(new Set(ABROAD_ALL.map((c) => c[k])).size).toBe(ABROAD_ALL.length);
  for (const k of FARMS) expect(new Set(FARM_CLUBS.filter((c) => c.level === k).map((c) => c.short)).size).toBe(k === 'JDL' ? 14 : k === 'TDL' ? 6 : 30);
  for (const p of GROUPS.AMB.flatMap((g) => g.ids)) for (const k of ['AAA', 'AA', 'HA', 'SA', 'RK'] as const) expect(farmClub(p, k).parent).toBe(p);
  expect(FARM_CLUBS.filter((c) => !c.parent)).toHaveLength(2);
  for (const k of FARMS) expect(farmGroups(k).flatMap((g) => g.ids).sort()).toEqual(FARM_CLUBS.filter((c) => c.level === k).map((c) => c.id).sort());
  for (const c of ABROAD_ALL) if (isMajor(OVERSEAS_CLUBS.find((x) => x.id === c.id)?.league) || c.id in MARKS) { expect(MARKS[c.id]).toBeTruthy(); expect(c.color).toMatch(/^#[0-9a-f]{6}$/); expect(c.name.length).toBeLessThanOrEqual(20); expect(c.short.length).toBeLessThanOrEqual(10); }
  expect(Object.keys(MARKS)).toHaveLength(218); expect([...Object.keys(MARKS), ...INDIE_IDS].every(hasCrest)).toBe(true); expect([hasCrest('SD'), hasCrest(null)]).toEqual([false, false]);
});
test('순위는 경기 수와 승패가 맞고, 언제 계산해도 같으며 저장과 난수를 바꾸지 않는다', () => {
  const s = make(), was = toJson(s);
  s.date = '2027-06-01'; const mid = farmTable(s, 'AA', farmGroups('AA')[0].ids);
  s.date = '2027-10-01';
  for (const k of FARMS) {
    const t = farmTable(s, k, farmGroups(k).flatMap((g) => g.ids));
    expect(t.every((x) => x.w + x.l + x.t === FARM[k].games)).toBe(true); expect(t.reduce((n, x) => n + x.w - x.l, 0)).toBe(0);
    if (k !== 'JDL' && k !== 'TDL') expect(t.every((x) => !x.t)).toBe(true);
    expect(t[0].pct).toBeGreaterThan(0.53); expect(t[0].pct).toBeLessThan(k === 'RK' ? 0.85 : 0.8); expect(t.at(-1)!.pct).toBeGreaterThan(k === 'RK' ? 0.15 : 0.2);
  }
  s.date = '2027-06-01'; expect(farmTable(s, 'AA', farmGroups('AA')[0].ids)).toEqual(mid); expect(farmDay(s, 'AA')!.g).toHaveLength(15);
  s.date = '2027-05-20'; expect(farmDay(s, 'RK')).toBeNull(); s.date = '2027-06-20'; expect(farmDay(s, 'RK')!.g).toHaveLength(15); s.date = '2027-09-20'; expect(farmDay(s, 'RK')!.d <= '2027-08-26').toBe(true);
  s.date = '2027-03-01'; expect(farmDay(s, 'AA')).toBeNull(); expect(farmTable(s, 'AA', farmGroups('AA')[0].ids).every((x) => !x.w && !x.l)).toBe(true);
  s.date = JSON.parse(was).date ?? s.date; expect(s.rng).toBe(make().rng);
});
test('우승은 해마다 정해지고 9월 25일에 한 번만 알린다', () => {
  const s = make(); s.date = '2027-09-24'; farmNews(s); expect(farmPast(s, 'AAA')).toHaveLength(0); const n = s.news.length;
  s.date = '2027-09-25'; farmNews(s); farmNews(s); expect(s.news).toHaveLength(n + 1);
  expect(farmPast(s, 'AAA')).toHaveLength(1); expect(farmPast(s, 'AAA')[0].id).toBe(farmChamp(s.id, 2027, 'AAA').id);
  s.year = 2029; s.date = '2029-05-01'; expect(farmPast(s, 'JDL').map((x) => x.y)).toEqual([2028, 2027]);
  expect(new Set(FARMS.flatMap((k) => [2027, 2028, 2029].map((y) => k + farmChamp(s.id, y, k).id))).size).toBeGreaterThan(9);
});
test('하부리그 구단의 이름과 로고도 패치로 바꾸고 되돌릴 수 있다', () => {
  const s = make(), r = applyRosterPatch(s, { type: 'baseball-agent-roster', players: [], overseas: [{ id: 'AAA-NY', name: '스크랜턴 테스터스' }, { id: 'JDL-NI', logo: 'data:image/png;base64,AAAA' }], leagues: [{ id: 'APDL', name: '새 마이너' }] });
  const g = fromJson(toJson(r.state), 1); setClubs(g);
  expect([teamName('AAA-NY'), teamName('AAA-BO'), clubLogo('JDL-NI')]).toEqual(['스크랜턴 테스터스', '우스터 밀워커스', 'data:image/png;base64,AAAA']);
  expect(Object.keys(g.labels!.abroad!)).toEqual(['AAA-NY']);
  setClubs(); expect(teamName('AAA-NY')).toBe('스크랜턴 콜파이어스');
});
