/** 여러 시즌을 진행하며 매일 불변식을 검사한다. 시드별 파일로 나눠 병렬 실행한다. */
import { expect } from 'vitest';
import type { Difficulty, GameState } from '../src/engine/types';
import { newGame, type NewGameOptions } from '../src/engine/newGame';
import { START_CASH } from '../src/engine/data/config';
import { addDays } from '../src/engine/util';
import { play } from './bot';
import { features } from '../src/engine/features';

const start = (seed: number, difficulty: Difficulty, extra: Partial<NewGameOptions>) => newGame({ agentName: '김대리', agentAge: 33, agencyName: '테스트 스포츠', difficulty, slot: 1, seed, ...extra });
const ledgerOk = (s: GameState, base: number) => {
  expect(s.agency.cash).toBe(base + s.ledger.reduce((n, l) => n + l.amount, 0));
  expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length);
};

export function longRun(seed: number, diff: Difficulty, extra: Partial<NewGameOptions> = {}) {
    const base = START_CASH;
    features.global = seed % 2 === 0;
    const s = start(seed, diff, extra);
    let lastDate = s.date;
    let checked = 0;
    play(s, 365 * 3, (g) => {
      expect(g.date).toBe(addDays(lastDate, 1));
      lastDate = g.date;
      expect(g.year).toBe(Number(g.date.slice(0, 4)));
      if (g.date.endsWith('-06')) ledgerOk(g, base);
      // 정규시즌 종료일: 타자·투수 기록과 순위의 총합이 일치해야 한다
      if (g.post && !checked && g.schedule.every((x) => x.done)) {
        checked = 1;
        const ps = Object.values(g.players);
        const sum = (f: (p: (typeof ps)[number]) => number) => ps.reduce((n, p) => n + f(p), 0);
        const decided = g.schedule.filter((x) => x.hs !== x.as).length;
        expect(sum((p) => p.pit?.w ?? 0)).toBe(decided);
        expect(sum((p) => p.pit?.l ?? 0)).toBe(decided);
        expect(sum((p) => p.bat?.h ?? 0)).toBe(sum((p) => p.pit?.h ?? 0));
        expect(sum((p) => p.bat?.hr ?? 0)).toBe(sum((p) => p.pit?.hr ?? 0));
        expect(sum((p) => p.bat?.so ?? 0)).toBe(sum((p) => p.pit?.so ?? 0));
        expect(sum((p) => p.bat?.bb ?? 0)).toBe(sum((p) => p.pit?.bb ?? 0));
        expect(sum((p) => p.bat?.r ?? 0)).toBe(sum((p) => p.pit?.r ?? 0));
        expect(sum((p) => p.bat?.r ?? 0)).toBe(g.schedule.reduce((n, x) => n + x.hs + x.as, 0));
        expect(sum((p) => p.pit?.gs ?? 0)).toBe(1440);
        for (const t of Object.values(g.teams)) expect(t.w + t.l + t.t).toBe(144);
        for (const p of ps) if (p.bat) { expect(p.bat.g).toBeLessThanOrEqual(144); expect(p.bat.h + p.bat.so).toBeLessThanOrEqual(p.bat.ab); expect(p.bat.rbi).toBeGreaterThanOrEqual(p.bat.hr); }
      }
      if (g.date.endsWith('-12-31')) checked = 0;
    });
    if (!s.gameOver) {
      expect(s.year).toBe(2030);
      expect(s.history).toHaveLength(3);
      expect(s.history.every((h) => h.awards.length >= 15 && h.champion)).toBe(true);
    }
    for (const p of Object.values(s.players)) {
      const years = p.career.map((c) => c.year);
      expect(new Set(years).size).toBe(years.length);
      expect(Number.isFinite(p.ovr) && p.pot >= p.ovr).toBe(true);
      if (p.status === '프로') { expect(p.teamId).toBe(p.contract!.teamId); expect(p.contract!.salary).toBeGreaterThanOrEqual(3000); }
      if (p.status !== '프로') expect(p.teamId).toBeNull();
      expect(p.agent === null).toBe(p.agencyId === null || p.agencyId === 'overseas');
    }
    for (const id of Object.keys(s.teams)) {
      const n = Object.values(s.players).filter((p) => p.teamId === id).length;
      expect(n).toBeGreaterThan(38); expect(n).toBeLessThan(66);
    }
    ledgerOk(s, base);
    if (!features.global) expect(Object.values(s.players).some((p) => p.status === '해외')).toBe(false);
}
