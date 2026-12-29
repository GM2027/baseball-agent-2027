/** 선수의 리그 우승 기록. 1군에서 뛴 해의 우승만 적고, 몸값이나 능력치에는 쓰지 않는다 */
import type { GameState, Player } from './types';
import { leagueOf } from './data/overseas';
import { HOME } from './data/teams';

export const addRing = (p: Player, y: number, t: string) => { if (!p.rings?.some((x) => x.y === y && x.t === t)) (p.rings ??= []).push({ y, t }); };
export const hasRing = (p: Player, y: number) => !!p.rings?.some((x) => x.y === y);
export const ringLeague = (t: string) => leagueOf(t)?.name ?? HOME.KPB;
/** 10월 28일: 해외 리그 우승 팀의 1군 선수 */
export function osRings(s: GameState, club: string) {
  for (const p of Object.values(s.players)) if (p.status === '해외' && p.overseas === club && !p.minor?.at && p.contract && p.contract.startYear <= s.year) addRing(p, s.year, club);
}
/** 예전 저장: 남아 있는 시즌 기록과 역대 우승 팀을 맞춰 한 번만 채운다 */
export function ensureRings(s: GameState) {
  if (s.ringBook) return; s.ringBook = true;
  const home = new Map(s.history.map((h) => [h.year, h.champion])), away = new Map((s.osLog ?? []).map((x) => [x.y, new Set(Object.values(x.win).map((w) => w.id))]));
  for (const p of Object.values(s.players)) for (const c of p.career) {
    if (c.teamId && c.regDays > 0 && !c.mil && home.get(c.year) === c.teamId) addRing(p, c.year, c.teamId);
    if (c.overseas && !c.farm && away.get(c.year)?.has(c.overseas)) addRing(p, c.year, c.overseas);
  }
  const now = s.osLog?.find((x) => x.y === s.year); if (now && s.date.slice(5) < '11-01') for (const w of Object.values(now.win)) osRings(s, w.id);
}
