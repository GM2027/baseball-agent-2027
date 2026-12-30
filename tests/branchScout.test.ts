/** v1.65.1: 지사 스카우팅은 현지 선수를 다 살펴본 뒤에도 빈손으로 끝나지 않는다 */
import { describe, expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { ensureNatives, fillNatives, isNative, NATIVE_MAX } from '../src/engine/foreign';
import { LEAGUES, OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { finishMissions, startMission } from '../src/engine/recruiting';
import { HQ, MISSION_FINDS } from '../src/engine/data/config';
import { addDays } from '../src/engine/util';
import type { GameState } from '../src/engine/types';

const BASE = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 9 });
const make = (): GameState => { const s = structuredClone(BASE); ensureNatives(s); s.legacy.grade = s.legacy.top = 6; s.agency.office = HQ; s.agency.cash = 9e6; s.agency.branch = { AMB: { lv: 2, since: s.date }, JPL: { lv: 2, since: s.date }, TWL: { lv: 2, since: s.date } }; return s; };
const men = (s: GameState, land: string) => Object.values(s.players).filter((p) => isNative(p) && p.status === '해외' && p.nationality === land && p.agencyId !== 'me');

describe('지사 스카우팅', () => {
  test.each(['미국', '일본', '대만'] as const)('%s: 두 해 동안 달마다 해도 늘 선수를 찾아온다', (land) => {
    const s = make(), day = s.date; let fresh = 0;
    for (let i = 0; i < 24; i++) {
      s.date = addDays(day, i * 32); s.agency.ap = 10; const before = new Set(s.finds.map((f) => f.pid));
      expect(startMission(s, land).ok).toBe(true); s.date = addDays(s.date, 9); expect(finishMissions(s)).toBe(true);
      const l = s.finds.filter((f) => f.d === s.date); expect(l.length, `${land} ${i}`).toBe(MISSION_FINDS); for (const f of l) expect(s.players[f.pid].nationality).toBe(land); fresh += l.filter((f) => !before.has(f.pid)).length;
    }
    expect(fresh).toBeGreaterThan(40); expect(men(s, land).length).toBeLessThanOrEqual(land === '대만' ? 100 : NATIVE_MAX); expect(new Set(Object.keys(s.players)).size).toBe(Object.keys(s.players).length);
  });
  test('일본에서 뛰는 대만 선수가 많아도 일본 선수를 정원까지 채운다', () => {
    const s = make(), club = OVERSEAS_CLUBS.find((c) => c.league === 'JPL')!.id; men(s, '대만').slice(0, 20).forEach((p) => { p.overseas = club; }); men(s, '일본').slice(3).forEach((p) => { delete s.players[p.id]; });
    fillNatives(s); expect(men(s, LEAGUES.JPL.country).length).toBeGreaterThanOrEqual(30);
  });
  test('빈손으로 끝난 세이브는 한 번만 바로 다시 스카우팅할 수 있다', () => {
    const s = make(); delete s.done['scout-empty']; s.agency.branch!.JPL!.scouted = s.date; s.agency.branch!.AMB!.scouted = s.date; for (const p of men(s, '일본')) p.scout = 80;
    ensureNatives(s); expect(s.agency.branch!.JPL!.scouted).toBeUndefined(); expect(s.agency.branch!.AMB!.scouted).toBe(s.date); s.agency.branch!.JPL!.scouted = s.date; ensureNatives(s); expect(s.agency.branch!.JPL!.scouted).toBe(s.date);
  });
});
