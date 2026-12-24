/** 연도 전환 시네마틱: 새해 첫날 한 번, 실제 결산 값으로 */
import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { advance, nextDay, resolveInbox } from '../src/engine/advance';
import { turnOf, turnStats } from '../src/ui/YearTurn';
import { fromJson, toJson } from '../src/save/db';

test('12월 31일에서 1월 1일로 넘어온 날에만 나오고, 확인하면 다시 나오지 않는다', () => {
  const s = newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed: 21 });
  expect(turnOf(s)).toBeNull(); s.date = `${s.year}-12-30`; nextDay(s); expect(turnOf(s)).toBeNull();
  for (const i of [...s.inbox]) if (i.blocking) resolveInbox(s, i.id, i.options[0].id);
  // 한 달을 눌러도 새해 첫날에 멈춘다
  const y = s.year; advance(s, 'month'); expect(s.date).toBe(`${y + 1}-01-01`);
  const r = turnOf(s)!; expect(r).toBe(s.reports.at(-1)); expect(r.year).toBe(y);
  const v = turnStats(r); expect(v.map((x) => x.name)).toEqual(['소속 선수', '계약 체결', '연간 수익', '에이전시 명성']);
  expect(v.map((x) => x.v)).toEqual([r.n, Object.values(r.kinds).reduce((n, k) => n + k[0], 0), r.revenue, r.rep[1]]); for (const x of v) expect(x.f(x.v) + x.sub).not.toMatch(/NaN|undefined/);
  // 확인하기 전에 저장하고 불러와도 이어서 볼 수 있다
  expect(turnOf(fromJson(toJson(s), 1))?.year).toBe(y);
  s.yearSeen = s.year; expect(turnOf(s)).toBeNull(); expect(turnOf(fromJson(toJson(s), 1))).toBeNull();
  for (const f of ['stadium', 'office']) expect(existsSync(`public/turn/${f}.webp`)).toBe(true);
});
