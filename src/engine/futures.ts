/**
 * 퓨처스리그: 10개 구단의 2군과 퓨처스 전용 팀인 상무, 울산이 북부와 남부로 나뉘어 겨룬다.
 * 결과는 그날 2군에서 뛸 수 있는 선수들의 공개 능력치와 컨디션으로 정한다. 선수 개인 성적과 1군 경기, 난수 상태는 바꾸지 않는다.
 */
import type { FutName, FutRecord, FutYear, GameState, Player } from './types';
import { FUT_CLUB, HOME, TEAM, TEAMS, teamShort } from './data/teams';
import { canPlay } from './sim';
import { avg, era, rate3 } from './stats';
import { addNews, clamp, diffDays, hash01, isPitcher, weekday } from './util';

export type Side = '북부' | '남부';
export const DIVISIONS: Record<Side, string[]> = { 북부: ['SD', 'SG', 'GD', 'IE', 'DH', 'SM'], 남부: ['SW', 'DL', 'CR', 'BT', 'GP', 'UL'] };
/** 1군이 없는 퓨처스 전용 팀이 리그 평균 2군과 견줘 갖는 전력 차이 */
const ONLY: Record<string, number> = { SM: 1.5, UL: -1 };
export const futName = (id: string) => teamShort(id);
export const futColor = (id: string) => (FUT_CLUB[id] ?? TEAM[id]).color;

const empty = (): FutRecord => ({ w: 0, l: 0, t: 0, rs: 0, ra: 0, streak: 0 });
const mean = (l: number[], n: number) => { const a = l.sort((x, y) => y - x).slice(0, n); while (a.length < n) a.push(40); return a.reduce((x, y) => x + y, 0) / n; };
/** 팀별 공격력과 투수력 */
function powers(s: GameState): Record<string, { bat: number; pit: number }> {
  const by: Record<string, { bat: number[]; pit: number[] }> = Object.fromEntries(TEAMS.map((t) => [t.id, { bat: [], pit: [] }]));
  for (const p of Object.values(s.players)) if (p.squad === '2군' && p.teamId && by[p.teamId] && canPlay(s, p)) by[p.teamId][isPitcher(p) ? 'pit' : 'bat'].push(p.ovr + p.form * 0.4);
  const out: Record<string, { bat: number; pit: number }> = {};
  for (const id in by) out[id] = { bat: mean(by[id].bat, 9), pit: mean(by[id].pit, 8) };
  const all = Object.values(out), bat = all.reduce((n, x) => n + x.bat, 0) / all.length, pit = all.reduce((n, x) => n + x.pit, 0) / all.length;
  // 상무는 입대한 선수들의 실력이 전력이 된다. 아직 선수가 모자라면 추정값을 쓴다
  const sm = Object.values(s.players).filter((p) => p.duty?.sm && p.duty.until && !p.injury), v = (l: Player[]) => l.map((p) => p.ovr + p.form * 0.4), arms = v(sm.filter(isPitcher)), men = v(sm.filter((p) => !isPitcher(p)));
  for (const id in ONLY) { const v = ONLY[id] + (hash01(`${s.id}${id}${s.year}`) - 0.5) * 3; out[id] = { bat: bat + v, pit: pit + v }; }
  if (men.length >= 9 && arms.length >= 8) out.SM = { bat: clamp(mean(men, 9), bat - 3, bat + 6), pit: clamp(mean(arms, 8), pit - 3, pit + 6) };
  return out;
}
/** k번째 경기일의 대진. 같은 리그 안에서 다섯 번 돌고 나면 하루는 두 리그가 만난다 */
export function futPairs(k: number): [string, string][] {
  const n = DIVISIONS.북부, m = DIVISIONS.남부, r = k % 6, turn = Math.floor(k / 6), flip = turn % 2 === 1;
  const set = r === 5 ? n.map((id, i): [string, string] => [id, m[(i + turn) % 6]])
    : [n, m].flatMap((d) => { const a = [d[0], ...d.slice(1).map((_, i) => d[1 + ((i + r) % 5)])]; return [0, 1, 2].map((i): [string, string] => [a[i], a[5 - i]]); });
  return set.map(([a, b]) => (flip ? [b, a] : [a, b]));
}
/** 평균이 λ인 득점 */
export function runs(mu: number, u: number): number {
  let k = 0, p = Math.exp(-mu), c = p;
  while (u > c && k < 25) { k++; p *= mu / k; c += p; }
  return k;
}
/** 화요일부터 토요일까지 경기를 치른다. 비로 취소되는 날도 있다 */
export function playFutures(s: GameState, open: string) {
  const w = weekday(s.date);
  if (w === 0 || w === 1) return;
  const day = diffDays(open, s.date), k = Math.floor(day / 7) * 5 + (w - 2), f = (s.fut ??= {}), pw = powers(s);
  for (const [h, a] of futPairs(k)) {
    const u = (x: string) => hash01(`${s.id}${s.date}${h}${a}${x}`);
    if (u('rain') < 0.07) continue;
    const mu = (x: string, y: string) => clamp(5 * Math.exp((pw[x].bat - pw[y].pit - (pw.UL.bat - pw.UL.pit)) / 24), 1.5, 12);
    const hs = runs(mu(h, a) * 1.04, u('h')), as = runs(mu(a, h), u('a')), H = (f[h] ??= empty()), A = (f[a] ??= empty());
    H.rs += hs; H.ra += as; A.rs += as; A.ra += hs;
    if (hs === as) { H.t++; A.t++; continue; }
    const [win, lose] = hs > as ? [H, A] : [A, H];
    win.w++; win.streak = Math.max(0, win.streak) + 1; lose.l++; lose.streak = Math.min(0, lose.streak) - 1;
  }
}

const pct = (t: FutRecord) => (t.w + t.l ? t.w / (t.w + t.l) : 0);
export function futStandings(s: GameState, side: Side) {
  const list = DIVISIONS[side].map((id) => ({ id, ...(s.fut?.[id] ?? empty()) })).sort((a, b) => pct(b) - pct(a) || b.rs - b.ra - (a.rs - a.ra));
  return list.map((t, i) => ({ ...t, rank: i + 1, pct: pct(t), gb: (list[0].w - t.w + (t.l - list[0].l)) / 2 }));
}
/** 정규시즌 마지막 날: 두 리그의 우승 팀을 알린다 */
export function endFutures(s: GameState) {
  if (!s.fut) return;
  const [n, m] = (['북부', '남부'] as const).map((x) => futStandings(s, x)[0]);
  const text = (t: typeof n) => `${futName(t.id)} ${t.w}승 ${t.l}패 ${t.t}무`;
  const y = yearLog(s);
  y.win = [n, m].map(({ id, w, l, t }) => ({ id, w, l, t })); y.best = titles(s);
  for (const b of y.best) if (s.players[b.pid]?.agencyId === 'me') addNews(s, '선수', `${b.name}, ${HOME.FUT} ${b.k}`, `${futName(b.team)} 2군에서 ${b.t}.`, { playerId: b.pid, mine: true });
  addNews(s, '리그', `${HOME.FUT} ${futName(n.id)}, ${futName(m.id)} 우승`, `북부리그 ${text(n)}, 남부리그 ${text(m)}의 성적으로 정상에 올랐다.`);
}

/* ---------- 역대 기록과 개인 타이틀 ---------- */
function yearLog(s: GameState): FutYear {
  const l = (s.futLog ??= []);
  if (l[0]?.y !== s.year) { l.unshift({ y: s.year }); if (l.length > 40) l.length = 40; }
  return l[0];
}
const nameOf = (p: Player, t?: string): FutName => ({ pid: p.id, name: p.name, team: p.duty?.sm && p.duty.until ? 'SM' : p.teamId!, pos: p.pos, ...(t ? { t } : {}) });
function titles(s: GameState): NonNullable<FutYear['best']> {
  const pros = Object.values(s.players).filter((p) => p.status === '프로' && p.teamId), bat = pros.filter((p) => (p.minorBat?.pa ?? 0) >= 200), pit = pros.filter((p) => (p.minorPit?.outs ?? 0) >= 210);
  const top = (l: Player[], v: (p: Player) => number) => [...l].sort((a, b) => v(b) - v(a) || (a.id < b.id ? -1 : 1))[0], out: NonNullable<FutYear['best']> = [];
  const add = (k: string, p: Player | undefined, t: (p: Player) => string) => { if (p) out.push({ k, ...nameOf(p, t(p)) }); };
  add('타격왕', top(bat, (p) => avg(p.minorBat!)), (p) => `타율 ${rate3(avg(p.minorBat!))}`);
  add('홈런왕', top(bat, (p) => p.minorBat!.hr + avg(p.minorBat!)), (p) => `${p.minorBat!.hr}홈런`);
  add('평균자책점왕', top(pit, (p) => -era(p.minorPit!)), (p) => `ERA ${era(p.minorPit!).toFixed(2)}`);
  add('탈삼진왕', top(pit, (p) => p.minorPit!.so - era(p.minorPit!) / 100), (p) => `${p.minorPit!.so}탈삼진`);
  return out;
}
/** 선수가 퓨처스리그에서 받은 개인 타이틀 */
export const futHonors = (s: GameState, pid: string) => (s.futLog ?? []).flatMap((x) => (x.best ?? []).filter((b) => b.pid === pid).map((b) => ({ y: x.y, k: b.k, t: b.t! })));
