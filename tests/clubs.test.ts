/** 이전 소속: 연도순 정리, 떠날 때 남기는 기록 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { keepTeam, stintsOf } from '../src/engine/clubs';
import { toFree } from '../src/engine/draft';
import { nextDay, blockers, resolveInbox } from '../src/engine/advance';
import type { Player } from '../src/engine/types';

const make = () => newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed: 12 });
const rec = (year: number, teamId: string | null, overseas?: string) => ({ year, teamId, regDays: 0, salary: 0, awards: [], ...(overseas ? { overseas } : {}) }) as Player['career'][number];

test('학교, 독립리그, 구단, 트레이드가 순서대로 나온다', () => {
  const s = make(), p = Object.values(s.players).find((x) => x.status === '아마추어' && x.school?.level === '고교' && x.school.grade === 3)!, hs = p.school!.name, y = s.year;
  expect(stintsOf(s, p)).toEqual([{ name: hs, from: y - 2, to: y, now: true }]);
  p.youth = [{ y, at: `${hs} 3학년`, ovr: 40, t: '-' }]; toFree(s, p); p.indie = '파주 호크스';
  expect(stintsOf(s, p)).toEqual([{ name: hs, from: y - 2, to: y }, { name: '파주 호크스', from: y, to: y, now: true }]);
  s.year = y + 1; keepTeam(s, p); delete p.indie; Object.assign(p, { status: '프로', teamId: 'SD' });
  p.career.push(rec(y + 1, 'SD'), rec(y + 2, 'SD')); s.year = y + 3; keepTeam(s, p); p.teamId = 'BT';
  expect(stintsOf(s, p).slice(1)).toEqual([{ name: '파주 호크스', from: y + 1, to: y + 1 }, { id: 'SD', from: y + 1, to: y + 3 }, { id: 'BT', from: y + 3, to: y + 3, now: true }]);
  p.career.push(rec(y + 3, 'BT'), rec(y + 4, 'SD')); s.year = y + 5; p.teamId = 'SD';
  expect(stintsOf(s, p).slice(2)).toEqual([{ id: 'SD', from: y + 1, to: y + 3 }, { id: 'BT', from: y + 3, to: y + 3 }, { id: 'SD', from: y + 4, to: y + 5, now: true }]);
  Object.assign(p, { status: '은퇴', teamId: null }); expect(stintsOf(s, p).some((x) => x.now)).toBe(false);
});

test('한 해를 진행하면 프로가 된 신인에게 출신 학교가 남고, 지금 소속은 하나뿐이다', () => {
  const s = make();
  while (s.date < '2028-02-01') { for (const b of blockers(s)) resolveInbox(s, b.id, b.options[0].id); nextDay(s); }
  const rookies = Object.values(s.players).filter((p) => p.status === '프로' && p.draft?.year === 2027);
  expect(rookies.length).toBeGreaterThan(30);
  for (const p of rookies) { const l = stintsOf(s, p); expect(l.at(-1)).toMatchObject({ id: p.teamId, now: true }); expect(l.length).toBeGreaterThan(1); expect(l[0].id).toBeUndefined(); }
  for (const p of Object.values(s.players)) { const l = stintsOf(s, p); expect(l.filter((x) => x.now).length).toBeLessThanOrEqual(1); for (const x of l) { expect(x.from).toBeLessThanOrEqual(x.to); expect(!!x.id !== !!x.name).toBe(true); } }
});
