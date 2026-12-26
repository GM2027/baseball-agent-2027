/** 잠재력 비공개와 성장의 다양성 */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { editPlayer } from '../src/engine/editor';
import { assess } from '../src/engine/scouting';
import { applyRosterPatch, dropHidden, exportRoster } from '../src/engine/rosterPatch';
import { recruitChance, signCost, wishes } from '../src/engine/recruiting';
import { rookieSlot } from '../src/engine/negotiation';
import { marketValue, potOf } from '../src/engine/value';
import { nextDay } from '../src/engine/advance';
import { ageOf } from '../src/engine/util';
import { play } from './bot';

const make = (seed: number) => newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed });

test('화면에 쓰는 값은 숨은 성장 데이터가 달라도 같다', () => {
  const s = make(6);
  for (const p of Object.values(s.players)) {
    const q = { ...p, pot: 99, dev: 1.6, growth: '대기만성' as const }, w = wishes(s, p);
    const d = { year: 2027, round: 2, pick: 3, teamId: 'SD' };
    const all = (x: typeof p) => [marketValue(s, x), signCost(x), wishes(s, x), recruitChance(s, x, w.fee, w.years), rookieSlot({ ...x, draft: d })];
    expect(all(q)).toEqual(all(p));
  }
  for (const p of Object.values(s.players).slice(0, 60)) expect(assess(s, { ...p, pot: 99, dev: 1.6, growth: '대기만성' })).toEqual(assess(s, p));
});
test('잠재력은 우리와 계약한 선수만 보인다', () => {
  const t = make(6), p = Object.values(t.players).find((x) => x.status === '프로')!;
  for (const x of Object.values(t.players)) expect(potOf(x)).toBeNull();
  expect(potOf({ ...p, agencyId: 'me' })).toBe(Math.round(Math.max(p.pot, p.ovr))); expect(potOf({ ...p, agencyId: t.rivals[0].id })).toBeNull();
});
test('편집 창 밖의 화면은 잠재력을 potOf로만 읽는다', () => {
  for (const f of readdirSync('src/ui')) if (/\.tsx?$/.test(f) && f !== 'Editor.tsx') expect(readFileSync(`src/ui/${f}`, 'utf8'), f).not.toMatch(/\.pot\b|\.growth\b|\.dev\b/);
  const s = make(6);
  expect(JSON.stringify(s.news) + JSON.stringify(s.inbox)).not.toMatch(/잠재력|POT/);
  expect(exportRoster(s).players.some((p) => 'pot' in p)).toBe(false);
  expect(dropHidden(exportRoster(s, true))).toEqual({ hid: true, patch: exportRoster(s) });
  expect(exportRoster(s, true).players.every((p) => typeof p.pot === 'number')).toBe(true);
});
test('편집 모드에서 잠재력을 바꾸고, 잘못된 값은 거절한다', () => {
  const s = make(6), p = Object.values(s.players).find((x) => x.status === '프로' && x.ovr < 60)!;
  const date = s.date, cash = s.agency.cash;
  expect(editPlayer(s, p.id, { pot: 91 }).ok).toBe(true);
  expect(p.pot).toBe(91);
  expect(editPlayer(s, p.id, { pot: 120 }).ok).toBe(false);
  expect([p.pot, s.date, s.agency.cash]).toEqual([91, date, cash]);
  const t = applyRosterPatch(s, { type: 'baseball-agent-roster', players: [{ id: p.id, ratings: Object.fromEntries(Object.entries(p.ratings).map(([k, v]) => [k, Math.min(99, v + 5)])) }] }).state.players[p.id];
  expect(t.ovr - t.lastOvr!).toBe(p.ovr - p.lastOvr!);
});
test('능력치 변화가 해마다 기록되고, 늦게 크는 선수와 정체되는 선수가 모두 나온다', () => {
  const s = make(11);
  const from = Object.fromEntries(Object.values(s.players).map((p) => [p.id, { age: ageOf(s, p), ovr: p.ovr, gap: p.pot - p.ovr }]));
  const avg = () => { const l = Object.values(s.players).filter((p) => p.status === '프로' && p.squad === '1군'); return l.reduce((n, p) => n + p.ovr, 0) / l.length; };
  const base = avg();
  play(s, 365 * 3 + 20, () => undefined);
  expect(s.year).toBe(2030);
  expect(Math.abs(avg() - base)).toBeLessThan(4);
  const young = Object.values(s.players).filter((p) => from[p.id] && p.status === '프로' && from[p.id].gap >= 5);
  const late = young.filter((p) => from[p.id].age >= 23 && p.ovr - from[p.id].ovr >= 7), stuck = young.filter((p) => from[p.id].age <= 23 && p.ovr - from[p.id].ovr <= 3);
  if (process.env.SHOW) console.log(`1군 평균 ${base.toFixed(1)} → ${avg().toFixed(1)}, 대상 ${young.length}, 늦게 성장 ${late.length}, 정체 ${stuck.length}`);
  expect(late.length).toBeGreaterThan(2);
  expect(stuck.length).toBeGreaterThan(2);
  const vet = Object.values(s.players).find((p) => p.status === '프로' && from[p.id] && p.career.length >= 3)!;
  expect(vet.career.at(-1)!.ovr).toBeTypeOf('number');
  expect(vet.lastOvr).toBeTypeOf('number');
}, 60000);
test('능력치 기록이 없는 이전 저장도 그대로 진행된다', () => {
  const s = make(6);
  for (const p of Object.values(s.players)) { delete p.lastOvr; for (const c of p.career) delete c.ovr; }
  s.date = '2027-12-31'; s.inbox = [];
  nextDay(s);
  expect(s.date).toBe('2028-01-01');
  expect(Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국').every((p) => p.lastOvr === p.ovr)).toBe(true);
}, 180000);
