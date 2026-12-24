/**
 * 가상의 국제대회 월드 다이아몬드컵. 해마다 11월 12~21일에 여덟 나라가 두 조로 나뉘어 조별리그, 4강, 결승을 치른다.
 * 대한민국은 11월 1일에 뽑힌 국가대표가 실제 능력치로 경기하고, 점수는 선수들의 타점과 자책점에서 나온다.
 * 다른 나라는 나라별 전력으로만 계산한다. 능력치, 부상, 재정은 바꾸지 않는다.
 */
import type { BatLine, BatRatings, GameState, Intl, IntlGame, PitRatings, Player } from './types';
import { cupScore } from './cups';
import { quickBat, quickPit } from './sim';
import { emptyBat, emptyPit, ip, lineText } from './stats';
import { addNews, addReputation, addTrust, chance, clamp, gauss, hash01, isPitcher, josa } from './util';

export const INTL = '월드 다이아몬드컵', KR = '대한민국';
/** 조별리그 3일, 4강, 결승 */
export const INTL_DAYS = ['11-12', '11-13', '11-15', '11-19', '11-21'];
export const STAGE = ['조별리그 1차전', '조별리그 2차전', '조별리그 3차전', '4강', '결승'];
/** 나라별 기본 전력. 해마다 조금씩 달라진다 */
const POWER: Record<string, number> = { 미국: 83, 일본: 82, '도미니카 공화국': 82, 베네수엘라: 80, 쿠바: 77, 캐나다: 75, 네덜란드: 75 };
const POTS = [['미국', '일본'], ['도미니카 공화국', '베네수엘라'], [KR, '쿠바'], ['캐나다', '네덜란드']];
/** 큰 대회에는 나라마다 가장 좋은 투수만 나와 타자가 평소보다 어렵다 */
const ACE = 3;
const FIXTURES = [[[0, 3], [1, 2]], [[0, 2], [3, 1]], [[0, 1], [2, 3]]];
type Line = NonNullable<Intl['lines']>[string];
const plus = (a: object, b: object) => { const x = a as Record<string, number>; for (const [k, v] of Object.entries(b)) x[k] = (x[k] ?? 0) + (v as number); };

const REST = (pid: string, y: number) => `rest:${pid}:${y}`;
/** 면담에서 휴식을 권하면 대회에 나가지 않는다 */
export const skipIntl = (s: GameState, p: Player) => { s.done[REST(p.id, s.year)] = true; };
/** 지금 뛸 수 있는 올해의 국가대표 */
export const nationals = (s: GameState) => Object.values(s.players).filter((p) => p.awards.includes(`${s.year} 국가대표`) && p.status !== '은퇴' && !p.injury && !s.done[REST(p.id, s.year)]);
const best = (l: Player[]) => [...l].sort((a, b) => b.ovr - a.ovr);
/** 포지션마다 가장 나은 선수와 지명타자. 자리가 비면 남은 야수가 채운다 */
function lineup(team: Player[]) {
  const bats = best(team.filter((p) => !isPitcher(p))), nine: Player[] = [];
  const take = (ok: (p: Player) => boolean, n: number) => { for (const p of bats) if (n > 0 && ok(p) && !nine.includes(p)) { nine.push(p); n--; } };
  for (const pos of ['C', '1B', '2B', '3B', 'SS']) take((p) => p.pos === pos, 1);
  take((p) => ['LF', 'CF', 'RF'].includes(p.pos), 3); take(() => true, 9 - nine.length);
  return { nine, bench: bats.filter((p) => !nine.includes(p)) };
}
const power = (s: GameState, y: number, n: string) => (POWER[n] ?? 75) + (hash01(`${s.id}${y}${n}intl`) - 0.5) * 6;

function open(s: GameState) {
  if (nationals(s).length < 18) return;
  const side = POTS.map((_, i) => (hash01(`${s.id}${s.year}pot${i}`) < 0.5 ? 0 : 1)), groups: Intl['groups'] = [POTS.map((p, i) => p[side[i]]), POTS.map((p, i) => p[1 - side[i]])];
  const t: Intl = { y: s.year, groups, day: 0, games: [], lines: {}, team: [] };
  s.intl = [t, ...(s.intl ?? [])].slice(0, 20);
  const g = groups.find((x) => x.includes(KR))!;
  addNews(s, '리그', `${s.year} ${INTL} 개막`, `여덟 나라가 우승을 다툰다. 대한민국은 ${josa(g.filter((x) => x !== KR).join(', '), '과/와')} 같은 조다. 조 2위까지 4강에 오른다.`);
}

/** 간이 기록은 타점을 넉넉히 준다. 점수로 쓸 때는 홈런 말고는 절반만 인정해 실제 경기 점수에 맞춘다 */
const thin = (s: GameState, b: BatLine) => { let n = b.hr; for (let i = b.hr; i < b.rbi; i++) if (chance(s, 0.45)) n++; b.rbi = n; b.r = Math.min(b.r, Math.max(n, b.hr) + 1); };
interface Day { p: Player; l: Line; v: number }
/** 대한민국의 한 경기. 점수는 타자의 타점과 투수의 자책점으로 정한다 */
function krGame(s: GameState, t: Intl, foe: string): { us: number; them: number; star?: Day } {
  const lv = power(s, t.y, foe), team = nationals(s), { nine, bench } = lineup(team), sp = best(team.filter((p) => p.pos === 'SP')), rp = best(team.filter((p) => p.pos === 'RP'));
  const days: Day[] = [];
  nine.forEach((p, i) => { const bat = emptyBat(); quickBat(s, p.ratings as BatRatings, 0, i < 3 ? 5 : 4, 1, lv + ACE, bat); thin(s, bat); days.push({ p, l: { bat }, v: 0 }); });
  bench.slice(0, 6).filter((_, i) => i % 3 === t.day % 3).forEach((p) => { const bat = emptyBat(); quickBat(s, p.ratings as BatRatings, 0, 1, 1, lv + ACE, bat); thin(s, bat); days.push({ p, l: { bat }, v: 0 }); });
  // 4강과 결승은 푹 쉰 첫 두 선발이 다시 나선다
  const arms = [...sp, ...rp], first = sp[t.day % 3] ?? arms[0], pen = (rp.length >= 3 ? rp : arms.filter((p) => p !== first)), relief = [0, 1, 2].map((i) => pen[(t.day * 2 + i) % Math.max(1, pen.length)]).filter((p, i, l) => p && l.indexOf(p) === i);
  const staff = [first, ...relief].filter(Boolean);
  staff.forEach((p, i) => { const pit = emptyPit(); quickPit(s, p.ratings as PitRatings, i ? Math.ceil(9 / Math.max(1, staff.length - 1)) : 18, 1, i ? 0 : 1, lv - 4, pit); days.push({ p, l: { pit }, v: 0 }); });
  let us = days.reduce((n, x) => n + (x.l.bat?.rbi ?? 0), 0), them = days.reduce((n, x) => n + (x.l.pit?.er ?? 0), 0);
  if (us === them) { if (chance(s, clamp(0.5 + (strengthOf(nine) - lv) * 0.02, 0.3, 0.7))) us++; else them++; }
  const pits = days.filter((x) => x.l.pit), st = pits[0], last = pits.at(-1);
  if (st && us > them) { const w = st.l.pit!.er <= 3 || pits.length < 2 ? st : pits[1]; w.l.pit!.w++; if (last && last !== w && us - them <= 3) last.l.pit!.sv++; } else if (st) [...pits].sort((a, b) => b.l.pit!.er - a.l.pit!.er)[0].l.pit!.l++;
  for (const x of days) {
    const { bat, pit } = x.l, mine = (t.lines![x.p.id] ??= {});
    if (pit) { x.v = pit.outs / 3 - pit.er * 1.7 + pit.so * 0.45; plus((mine.pit ??= emptyPit()), pit); } else { x.v = bat!.h * 1.3 + bat!.d + bat!.t * 2 + bat!.hr * 3.2 + bat!.rbi * 0.8 + bat!.bb * 0.5 - 0.6; plus((mine.bat ??= emptyBat()), bat!); }
  }
  return { us, them, star: [...days].sort((a, b) => b.v - a.v)[0] };
}
const strengthOf = (l: Player[]) => l.reduce((n, p) => n + p.ovr, 0) / Math.max(1, l.length);
const dayText = (l: Line) => (l.pit ? `${ip(l.pit.outs)}이닝 ${l.pit.er}자책 ${l.pit.so}탈삼진` : `${l.bat!.ab}타수 ${l.bat!.h}안타${l.bat!.hr ? ` ${l.bat!.hr}홈런` : ''}${l.bat!.rbi ? ` ${l.bat!.rbi}타점` : ''}`);

function match(s: GameState, t: Intl, a: string, b: string): string {
  const g: IntlGame = { r: t.day, a, b, as: 0, bs: 0 };
  if (a === KR || b === KR) {
    const foe = a === KR ? b : a, { us, them, star } = krGame(s, t, foe);
    [g.as, g.bs] = a === KR ? [us, them] : [them, us];
    if (star) Object.assign(g, { pid: star.p.id, name: star.p.name, t: dayText(star.l) });
    addNews(s, '리그', `${KR}, ${foe}에 ${us}:${them} ${us > them ? '승리' : '패배'}`, `${INTL} ${STAGE[t.day]}. ${star ? `${josa(star.p.name, '이/가')} ${josa(dayText(star.l), '을/를')} 기록했다.` : ''}`, star ? { playerId: star.p.id } : {});
  } else {
    const gap = (power(s, t.y, a) - power(s, t.y, b)) * 0.14;
    g.as = Math.max(0, Math.round(gauss(s, 4.4 + gap, 2.4))); g.bs = Math.max(0, Math.round(gauss(s, 4.4 - gap, 2.4)));
    if (g.as === g.bs) { if (chance(s, clamp(0.5 + gap * 0.1, 0.3, 0.7))) g.as++; else g.bs++; }
  }
  t.games.push(g);
  return g.as > g.bs ? a : b;
}

export interface IntlRow { n: string; w: number; l: number; rs: number; ra: number }
/** 조 순위: 승수, 득실점 차, 득점 순서 */
export function intlTable(t: Intl, k: 0 | 1): IntlRow[] {
  const rows = new Map(t.groups[k].map((n) => [n, { n, w: 0, l: 0, rs: 0, ra: 0 }]));
  for (const g of t.games) if (g.r < 3 && rows.has(g.a)) { const A = rows.get(g.a)!, B = rows.get(g.b)!; A.rs += g.as; A.ra += g.bs; B.rs += g.bs; B.ra += g.as; if (g.as > g.bs) { A.w++; B.l++; } else { B.w++; A.l++; } }
  return [...rows.values()].sort((a, b) => b.w - a.w || b.rs - b.ra - (a.rs - a.ra) || b.rs - a.rs);
}
/** 대한민국의 성적 */
export function krResult(t: Intl): string {
  if (t.win === KR) return '우승'; if (t.lose === KR) return '준우승';
  return t.games.some((g) => g.r === 3 && (g.a === KR || g.b === KR)) ? '4강' : '조별리그';
}
export const intlLines = (s: GameState, t: Intl): Intl['team'] => (t.lines ? Object.entries(t.lines).flatMap(([id, l]) => { const p = s.players[id]; return p ? [{ v: cupScore(l), pid: id, name: p.name, pos: p.pos, t: lineText(l.bat, l.pit) }] : []; }).sort((a, b) => b.v - a.v).map(({ v: _, ...x }) => x) : t.team);

function finish(s: GameState, t: Intl) {
  const last = t.games.at(-1)!; [t.win, t.lose] = last.as > last.bs ? [last.a, last.b] : [last.b, last.a];
  t.team = intlLines(s, t);
  const r = krResult(t), champ = r === '우승', mvp = champ ? t.team[0] : undefined;
  if (mvp) t.mvp = mvp.pid;
  for (const x of t.team) {
    const p = s.players[x.pid], star = x === mvp;
    (p.intl ??= []).push({ y: t.y, r, t: x.t, ...(star ? { mvp: true as const } : {}) });
    p.fame = clamp(p.fame + (r === '조별리그' ? 1 : champ ? 5 : 3) + (star ? 5 : 0), 0, 100);
    if (p.agencyId !== 'me') continue;
    if (champ) addTrust(p, 2);
    if (star) addReputation(s, 1); else if (champ) addReputation(s, 0.4);
    if (star || champ) addNews(s, '선수', `${p.name}, ${INTL} ${star ? 'MVP' : '우승'}`, `${x.t}. 국가대표로 이름을 널리 알렸다.`, { playerId: p.id, mine: true });
  }
  addNews(s, '리그', `${t.win}, ${t.y} ${INTL} 우승`, `결승에서 ${josa(t.lose, '을/를')} ${Math.max(last.as, last.bs)}:${Math.min(last.as, last.bs)}로 꺾었다. ${mvp ? `MVP는 ${mvp.name}(${mvp.pos}), ${mvp.t}.` : `대한민국은 ${r === '조별리그' ? '조별리그에서 대회를 마쳤다' : `${josa(r, '을/를')} 기록했다`}.`}`, mvp ? { playerId: mvp.pid } : {});
  delete t.lines; delete t.next;
  // 세이브가 커지지 않게 오래된 대회는 대한민국의 경기와 4강 이후, 상위 선수만 남긴다
  for (const x of s.intl!) if (x.y < s.year - 1) { x.games = x.games.filter((g) => g.r >= 3 || g.a === KR || g.b === KR); x.team = x.team.slice(0, 5); }
}

/** 매일: 대회 날짜면 그날 경기를 치른다 */
export function intlDay(s: GameState) {
  const day = INTL_DAYS.indexOf(s.date.slice(5));
  if (day < 0) return;
  if (!day && !s.intl?.some((x) => x.y === s.year)) open(s);
  const t = s.intl?.[0];
  if (!t || t.y !== s.year || t.win || t.day !== day) return;
  if (day < 3) for (const g of t.groups) for (const [a, b] of FIXTURES[day]) match(s, t, g[a], g[b]);
  else if (day === 3) { const [a, b] = [intlTable(t, 0), intlTable(t, 1)]; match(s, t, a[0].n, b[1].n); match(s, t, b[0].n, a[1].n); }
  else { const [x, y] = t.games.filter((g) => g.r === 3).map((g) => (g.as > g.bs ? g.a : g.b)); match(s, t, x, y); finish(s, t); return; }
  t.day++; t.next = `${s.year}-${INTL_DAYS[t.day]}`;
}
