/**
 * 미국, 일본, 대만 리그의 순위와 가을 야구.
 * 결과는 구단의 기본 전력, 올해의 흐름, 소속 선수의 공개 능력치로 정한다. 게임의 난수 상태와 선수 성적은 바꾸지 않는다.
 */
import type { FutRecord, GameState } from './types';
import { GROUPS, isOpen, LEAGUES, leagueOf, OPEN as LIST, OVERSEAS, OVERSEAS_CLUBS, type OpenId } from './data/overseas';
import { teamName } from './data/teams';
import { osRings } from './rings';
import { runs } from './futures';
import { addDays, addNews, clamp, clients, diffDays, hash01, josa } from './util';

const OPEN = '03-27', DAYS = 186, FINAL = '10-28';
export const GAMES: Record<OpenId, number> = { AMB: 162, JPL: 143, TWL: 120 };
/** 대만은 60경기씩 전반기와 후반기로 나눠 저마다 우승 팀을 정한다 */
export const HALF = 60;
const empty = (): FutRecord => ({ w: 0, l: 0, t: 0, rs: 0, ra: 0, streak: 0 });

/** 구단별 전력. 0이 리그 평균 */
export function powers(s: GameState): Record<string, number> {
  const v = Object.fromEntries(OVERSEAS_CLUBS.filter((c) => isOpen(c.league)).map((c) => [c.id, (hash01(`${s.id}${c.id}base`) - 0.5) * 5 + (hash01(`${s.id}${c.id}${s.year}`) - 0.5) * 7])), star: Record<string, number> = {};
  for (const x of s.world?.stars ?? []) star[x.club] = (star[x.club] ?? 0) + (x.ovr - LEAGUES[x.league].need) * 0.12;
  for (const id in star) if (id in v) v[id] += clamp(star[id], -2, 3);
  for (const p of Object.values(s.players)) if (p.status === '해외' && p.overseas && p.overseas in v && !p.minor?.at && !p.injury) v[p.overseas] += clamp((p.ovr - leagueOf(p.overseas)!.level) * 0.12, -0.8, 1.6);
  return v;
}
/** 한 바퀴를 도는 대진 */
export const circle = (ids: string[], r: number): [string, string][] => {
  const n = ids.length, a = [ids[0], ...ids.slice(1).map((_, i) => ids[1 + ((i + r) % (n - 1))])];
  return Array.from({ length: n / 2 }, (_, i): [string, string] => ((i + r) % 2 ? [a[n - 1 - i], a[i]] : [a[i], a[n - 1 - i]]));
};
/** k번째 경기의 대진. 같은 상대와 세 경기씩 치른다 */
export function abroadPairs(league: OpenId, k: number): [string, string][] {
  const G = GROUPS[league], step = Math.floor(k / 3);
  if (league === 'AMB') { const ids = G.flatMap((x) => x.ids), turn = Math.floor(step / 29), set = circle(ids, step % 29); return turn % 2 ? set.map(([a, b]) => [b, a]) : set; }
  if (league === 'TWL') { const set = circle(G[0].ids, step % 5); return Math.floor(step / 5) % 2 ? set.map(([a, b]) => [b, a]) : set; }
  const r = step % 6, turn = Math.floor(step / 6), set = r === 5 ? G[0].ids.map((id, i): [string, string] => [id, G[1].ids[(i + turn) % 6]]) : G.flatMap((x) => circle(x.ids, r));
  return turn % 2 ? set.map(([a, b]) => [b, a]) : set;
}
/** 리그마다 정해진 경기 수를 시즌에 고르게 나눈다. 쉬는 날이면 -1 */
const gameNo = (league: OpenId, day: number) => { const at = (d: number) => Math.floor((d * GAMES[league]) / DAYS); return at(day + 1) > at(day) ? at(day) : -1; };

/** 매일: 아직 치르지 않은 날까지 경기를 진행한다. 시즌 중간의 예전 저장도 여기서 따라잡는다 */
export function playAbroad(s: GameState) {
  const from = `${s.year}-${OPEN}`, today = diffDays(from, s.date);
  if (today < 0) return;
  if (s.os?.y !== s.year) s.os = { y: s.year, n: 0, rec: {}, days: [] };
  const o = s.os;
  if (o.n < DAYS && o.n <= today) {
    const pw = powers(s);
    // 대만 리그가 열리기 전에 만든 저장은 그해에 지나간 대만 경기만 따로 채운다
    if (o.n && !GROUPS.TWL[0].ids.some((id) => o.rec[id])) for (let n = 0; n < o.n; n++) { const d = addDays(from, n), g = round(s, 'TWL', n, d, pw), old = o.days.find((x) => x.d === d); if (old) old.g.push(...g); }
    for (; o.n < DAYS && o.n <= today; o.n++) {
      const d = addDays(from, o.n), g: [string, string, number, number][] = [];
      for (const league of LIST) g.push(...round(s, league, o.n, d, pw));
      if (g.length) { o.days.unshift({ d, g }); o.days.length = Math.min(7, o.days.length); }
    }
  }
  if (o.n >= DAYS && s.date.slice(5) >= FINAL && s.osLog?.[0]?.y !== s.year) finals(s);
}
/** 하루 경기. 대만은 후반기 첫 경기 앞에서 전반기 성적을 따로 남긴다 */
function round(s: GameState, league: OpenId, n: number, d: string, pw: Record<string, number>) {
  const k = gameNo(league, n), o = s.os!; if (k < 0) return [];
  if (league === 'TWL' && k === HALF) o.half = structuredClone(Object.fromEntries(GROUPS.TWL[0].ids.map((id) => [id, o.rec[id] ?? empty()])));
  return abroadPairs(league, k).map(([h, a]) => game(s, league, d, h, a, pw[h] - pw[a]));
}
function game(s: GameState, league: OpenId, d: string, h: string, a: string, gap: number): [string, string, number, number] {
  const u = (x: string) => hash01(`${s.id}${d}${h}${a}${x}`), rec = s.os!.rec, mu = league === 'AMB' ? 4.5 : league === 'TWL' ? 4.3 : 3.9;
  let hs = runs(clamp(mu * 1.03 * Math.exp(gap / 66), 1.5, 11), u('h')), as = runs(clamp(mu * Math.exp(-gap / 66), 1.5, 11), u('a'));
  // 미국은 승부가 날 때까지, 일본과 대만은 연장 12회까지 한다
  if (hs === as && (league === 'AMB' || u('tie') > 0.35)) { if (u('x') < 0.53 + gap * 0.012) hs++; else as++; }
  const H = (rec[h] ??= empty()), A = (rec[a] ??= empty());
  H.rs += hs; H.ra += as; A.rs += as; A.ra += hs;
  if (hs === as) { H.t++; A.t++; } else {
    const [win, lose] = hs > as ? [H, A] : [A, H];
    win.w++; win.streak = Math.max(0, win.streak) + 1; lose.l++; lose.streak = Math.min(0, lose.streak) - 1;
  }
  return [h, a, hs, as];
}

const pct = (t: FutRecord) => (t.w + t.l ? t.w / (t.w + t.l) : 0);
export function abroadStandings(s: GameState, ids: string[]) {
  const rec = s.os?.y === s.year ? s.os.rec : {};
  return sortTable(ids.map((id) => ({ id, ...(rec[id] ?? empty()) })));
}
/** 대만의 전반기와 후반기 순위. 전반기가 끝나기 전에는 지금 성적이 전반기 성적이다 */
export function halfTable(s: GameState, half: 1 | 2) {
  const o = s.os?.y === s.year ? s.os : undefined, all = o?.rec ?? {}, one = o?.half;
  return sortTable(GROUPS.TWL[0].ids.map((id) => {
    const t = all[id] ?? empty(), f = one?.[id]; if (half === 1) return { id, ...(f ?? t) }; if (!f) return { id, ...empty() };
    const n = t.w + t.l + t.t - f.w - f.l - f.t; return { id, w: t.w - f.w, l: t.l - f.l, t: t.t - f.t, rs: t.rs - f.rs, ra: t.ra - f.ra, streak: Math.sign(t.streak) * Math.min(Math.abs(t.streak), n) };
  }));
}
/** 대만 가을 야구의 세 팀: 결승 직행, 1승을 안고 도전 시리즈에 나서는 팀, 상대 팀 */
export function twSeeds(s: GameState): [string, string, string] {
  const all = abroadStandings(s, GROUPS.TWL[0].ids).map((t) => t.id), a = halfTable(s, 1)[0].id, b = halfTable(s, 2)[0].id, rest = all.filter((x) => x !== a && x !== b);
  if (a === b) return [a, rest[0], rest[1]];
  return all.indexOf(a) < all.indexOf(b) ? [a, b, rest[0]] : [b, a, rest[0]];
}
export interface Row extends FutRecord { id: string; rank: number; pct: number; gb: number }
export function sortTable(rows: (FutRecord & { id: string })[]): Row[] {
  const list = rows.sort((a, b) => pct(b) - pct(a) || b.rs - b.ra - (a.rs - a.ra));
  return list.map((t, i) => ({ ...t, rank: i + 1, pct: pct(t), gb: (list[0].w - t.w + (t.l - list[0].l)) / 2 }));
}

/** 먼저 need번 이기는 팀이 올라간다 */
function series(s: GameState, pw: Record<string, number>, a: string, b: string, need: number, plus = 0): { id: string; lose: string; g: [number, number] } {
  let x = plus, y = 0;
  while (x < need && y < need) if (hash01(`${s.id}${s.year}${a}${b}post${x + y}`) < clamp(0.51 + (pw[a] - pw[b]) * 0.018, 0.3, 0.7)) x++; else y++;
  return x === need ? { id: a, lose: b, g: [x, y] } : { id: b, lose: a, g: [y, x] };
}
/** 가을 야구 진출 팀. 미국은 지구 1위 셋과 나머지 최고 승률 한 팀, 일본은 리그 상위 세 팀 */
export function entrants(s: GameState, league: OpenId, union: string): string[] {
  if (league === 'TWL') return twSeeds(s);
  const G = GROUPS[league].filter((g) => g.union === union), all = abroadStandings(s, G.flatMap((g) => g.ids));
  if (league === 'JPL') return all.slice(0, 3).map((t) => t.id);
  const top = new Set(G.map((g) => abroadStandings(s, g.ids)[0].id));
  return [...all.filter((t) => top.has(t.id)), all.find((t) => !top.has(t.id))!].map((t) => t.id);
}
function finals(s: GameState) {
  const pw = powers(s), log = (s.osLog ??= []), win: Record<string, ReturnType<typeof series>> = {};
  let semi: ReturnType<typeof series> | undefined;
  for (const league of LIST) {
    if (league === 'TWL') { const [, y, z] = twSeeds(s); semi = series(s, pw, y, z, 3, 1); }
    const [a, b] = league === 'TWL' ? [twSeeds(s)[0], semi!.id] : [...new Set(GROUPS[league].map((g) => g.union))].map((u) => {
      const t = entrants(s, league, u), play = (x: string, y: string, n: number) => series(s, pw, x, y, n).id;
      return league === 'AMB' ? play(play(t[0], t[3], 3), play(t[1], t[2], 3), 4) : play(t[0], play(t[1], t[2], 2), 4);
    });
    const f = (win[league] = series(s, pw, a, b, 4)), mine = clients(s).filter((p) => p.status === '해외' && p.overseas === f.id && !p.minor?.at);
    osRings(s, f.id);
    addNews(s, '리그', `${teamName(f.id)}, ${s.year} ${LEAGUES[league].name} 우승`, `${league === 'TWL' ? `전반기 1위 ${teamName(halfTable(s, 1)[0].id)}, 후반기 1위 ${teamName(halfTable(s, 2)[0].id)}. 도전 시리즈는 ${josa(teamName(semi!.id), '이/가')} 이겼다. ` : ''}결승에서 ${josa(teamName(f.lose), '을/를')} ${f.g[0]}승 ${f.g[1]}패로 꺾었다.${mine.length ? ` 우리 선수 ${mine.map((p) => p.name).join(', ')}도 정상에 함께했다.` : ''}`, mine.length ? { playerId: mine[0].id, mine: true } : undefined);
  }
  log.unshift({ y: s.year, win, ...(semi ? { semi } : {}) }); if (log.length > 40) log.length = 40;
}
export const clubLeague = (id: string) => OVERSEAS[id]?.league;
