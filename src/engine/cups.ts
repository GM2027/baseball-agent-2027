/**
 * 전국 고교야구 대회. 한 해 세 번, 16개 학교가 토너먼트로 겨룬다.
 * 승패와 개인 성적은 실제 고교생 선수의 능력치로 계산하고, 성적은 그해 학교 기록과 대회별 기록에 함께 남는다.
 * 잘했다고 능력치나 성장 데이터를 바꾸지 않는다.
 */
import type { BatLine, BatRatings, Cup, CupGame, GameState, PitLine, PitRatings, Player } from './types';
import { addDays, addNews, clamp, gauss, isPitcher, josa, nextId, chance, shuffle } from './util';
import { emptyBat, emptyPit, era, ip, lineText, ops } from './stats';
import { at, quickBat, quickPit } from './sim';
import { ENV } from './data/env';
import { recruitBlock } from './recruiting';
import { addFind } from './gems';

export const CUPS: { id: string; name: string; at: string }[] = [{ id: 'spring', name: '청람기', at: '05-06' }, { id: 'summer', name: '백호기', at: '07-04' }, { id: 'last', name: '태양배', at: '08-08' }];
export const ROUND = ['16강', '8강', '4강', '결승'];
/** 라운드 사이의 날 수 */
const GAP = 3, LEVEL = at(ENV.YTH, 41);
type Line = { bat?: BatLine; pit?: PitLine };
const plus = (a: object, b: object) => { const x = a as Record<string, number>; for (const [k, v] of Object.entries(b)) x[k] = (x[k] ?? 0) + (v as number); };

const pupils = (s: GameState, school: string) => Object.values(s.players).filter((p) => p.status === '아마추어' && p.school?.level === '고교' && p.school.name === school);
/** 학교 전력: 상위 네 선수의 OVR 평균. 빈자리는 이름 없는 선수로 본다 */
const strength = (list: Player[]) => { const top = list.map((p) => p.ovr).sort((a, b) => b - a).slice(0, 4); while (top.length < 4) top.push(33); return top.reduce((a, b) => a + b, 0) / 4; };

function open(s: GameState, c: (typeof CUPS)[number]) {
  const by = new Map<string, Player[]>();
  for (const p of Object.values(s.players)) if (p.status === '아마추어' && p.school?.level === '고교') by.set(p.school.name, [...(by.get(p.school.name) ?? []), p]);
  // 지역 예선을 통과한 16곳. 전력이 좋은 학교가 유리하지만 이변도 있다
  const field = [...by].map(([name, list]) => ({ name, v: strength(list) + gauss(s, 0, 2.5) })).sort((a, b) => b.v - a.v).slice(0, 16).map((x) => x.name);
  if (field.length < 16) return;
  s.cups.unshift({ id: c.id, name: c.name, y: s.year, next: s.date, alive: shuffle(s, field), games: [], lines: {}, best: [] });
  if (s.cups.length > 30) s.cups.length = 30;
  addNews(s, '리그', `${c.name} 전국고교야구대회 개막`, `16개 학교가 출전한다. 강호로 꼽히는 곳은 ${field.slice(0, 3).join(', ')}.`);
}

interface Day { p: Player; l: Line; v: number }
/** 한 학교의 하루: 뛸 수 있는 선수마다 실제 능력치로 기록을 만든다 */
function appear(s: GameState, school: string): Day[] {
  const list = pupils(s, school).filter((p) => !p.injury), sp = list.filter((p) => p.pos === 'SP').sort((a, b) => b.ovr - a.ovr);
  return list.filter((p) => p.pos !== 'SP' || sp.indexOf(p) < 2).map((p) => {
    if (isPitcher(p)) {
      const pit = emptyPit(), ace = p === sp[0];
      quickPit(s, p.ratings as PitRatings, 0, ace ? 18 : p.pos === 'SP' ? 9 : 5, 1, ace ? 1 : 0, LEVEL, pit);
      return { p, l: { pit }, v: pit.outs / 3 - pit.er * 1.7 + pit.so * 0.45 };
    }
    const bat = emptyBat();
    quickBat(s, p.ratings as BatRatings, 0, 4, 1, LEVEL, bat);
    return { p, l: { bat }, v: bat.h * 1.3 + bat.d + bat.t * 2 + bat.hr * 3.2 + bat.rbi * 0.8 + bat.bb * 0.5 - 0.6 };
  });
}
const dayText = (l: Line) => (l.pit ? `${ip(l.pit.outs)}이닝 ${l.pit.er}자책 ${l.pit.so}탈삼진` : `${l.bat!.ab}타수 ${l.bat!.h}안타${l.bat!.hr ? ` ${l.bat!.hr}홈런` : ''}${l.bat!.rbi ? ` ${l.bat!.rbi}타점` : ''}`);

function playMatch(s: GameState, c: Cup, a: string, b: string, r: number): string {
  const A = appear(s, a), B = appear(s, b), gap = (strength(pupils(s, a)) - strength(pupils(s, b))) * 0.3;
  const runs = (me: Day[], foe: Day[], edge: number) => {
    const hr = me.reduce((n, x) => n + (x.l.bat?.hr ?? 0), 0), rbi = me.reduce((n, x) => n + (x.l.bat?.rbi ?? 0), 0), er = foe.reduce((n, x) => n + (x.l.pit?.er ?? 0), 0);
    return Math.max(rbi, hr, Math.round(gauss(s, 2.6 + edge, 1.7) + rbi * 0.5 + er * 0.4));
  };
  let as = Math.max(0, runs(A, B, gap)), bs = Math.max(0, runs(B, A, -gap));
  if (as === bs) { if (chance(s, clamp(0.5 + gap * 0.08, 0.25, 0.75))) as++; else bs++; }
  const [W, L, win] = as > bs ? [A, B, a] : [B, A, b];
  const ace = (d: Day[]) => d.filter((x) => x.l.pit).sort((x, y) => y.l.pit!.outs - x.l.pit!.outs)[0]?.l.pit;
  const w = ace(W), l = ace(L); if (w) w.w++; if (l) l.l++;
  for (const x of [...A, ...B]) {
    const mine = (c.lines![x.p.id] ??= {});
    if (x.l.pit) { plus((mine.pit ??= emptyPit()), x.l.pit); plus((x.p.minorPit ??= emptyPit()), x.l.pit); } else { plus((mine.bat ??= emptyBat()), x.l.bat!); plus((x.p.minorBat ??= emptyBat()), x.l.bat!); }
  }
  const star = [...W].sort((x, y) => y.v - x.v)[0], g: CupGame = { r, a, b, as, bs, ...(star ? { pid: star.p.id, name: star.p.name, t: dayText(star.l) } : {}) };
  c.games.push(g);
  return win;
}

/** 대회 전체의 활약. 적게 뛴 선수는 낮게 본다 */
export const cupScore = (l: Line) => (l.pit ? (4.6 - Math.min(9, era(l.pit))) * Math.min(1, l.pit.outs / 27) * 2 + l.pit.so * 0.12 : l.bat ? (ops(l.bat) - 0.75) * Math.min(1, l.bat.pa / 12) * 9 + l.bat.hr * 0.5 : 0);

function finish(s: GameState, c: Cup, win: string) {
  const last = c.games.at(-1)!; c.win = win; c.lose = last.a === win ? last.b : last.a;
  const out = new Map<string, number>(); for (const g of c.games) out.set(g.as > g.bs ? g.b : g.a, g.r);
  const list = Object.entries(c.lines!).flatMap(([id, l]) => { const p = s.players[id]; return p?.school ? [{ p, l, v: cupScore(l) + (p.school.name === win ? 1 : 0) }] : []; }).sort((a, b) => b.v - a.v);
  const mvp = list.find((x) => x.p.school!.name === win) ?? list[0];
  c.best = [mvp, ...list.filter((x) => x !== mvp).slice(0, 5)].filter(Boolean).map((x) => ({ pid: x.p.id, name: x.p.name, school: x.p.school!.name, pos: x.p.pos, t: lineText(x.l.bat, x.l.pit) }));
  for (const x of list) {
    const r = x.p.school!.name === win ? '우승' : out.get(x.p.school!.name) === 3 ? '준우승' : ROUND[out.get(x.p.school!.name) ?? 0];
    (x.p.cups ??= []).push({ y: s.year, n: c.name, r, t: lineText(x.l.bat, x.l.pit), ...(x === mvp ? { mvp: true as const } : {}) });
    if (x.p.agencyId === 'me' && (x === mvp || r === '우승' || r === '준우승')) addNews(s, '선수', `${x.p.name}, ${c.name} ${x === mvp ? 'MVP' : r}`, `${x.p.school!.name} ${lineText(x.l.bat, x.l.pit)}.`, { playerId: x.p.id });
  }
  if (mvp) mvp.p.fame = clamp(mvp.p.fame + 4, 0, 40);
  addNews(s, '리그', `${josa(win, '이/가')} ${c.name} 우승`, `결승에서 ${josa(c.lose, '을/를')} ${Math.max(last.as, last.bs)} : ${josa(String(Math.min(last.as, last.bs)), '으로/로')} 꺾었다.${mvp ? ` MVP는 ${mvp.p.name}(${mvp.p.pos}), ${c.best[0].t}.` : ''}`, { playerId: mvp?.p.id });
  // 이름이 덜 알려진 선수가 눈에 띄게 잘했으면 한 명만 알린다
  const known = new Set(s.finds.filter((f) => f.d > addDays(s.date, -300)).map((f) => f.pid)), top = Object.values(s.players).filter((p) => p.status === '아마추어' && p.school?.level === '고교').map((p) => p.ovr).sort((a, b) => b - a), bar = top[Math.floor(top.length * 0.12)] ?? 60;
  const dark = list.find((x) => x.v >= 2.5 && x.p.agencyId !== 'me' && x.p.ovr < bar && !known.has(x.p.id) && !recruitBlock(s, x.p));
  if (dark) {
    addFind(s, dark.p, '대회', 60);
    s.inbox.unshift({
      id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 45), playerId: dark.p.id, title: `${c.name}에서 눈에 띈 선수: ${dark.p.name}`,
      body: `${dark.p.school!.name} ${dark.p.school!.grade}학년 ${dark.p.pos}, OVR ${dark.p.ovr}. 큰 주목을 받지 못했지만 이번 대회에서 ${josa(lineText(dark.l.bat, dark.l.pit), '을/를')} 기록했습니다.`,
      options: [{ id: 'report', label: '보고서 보기', primary: true }, { id: 'ok', label: '확인' }],
    });
  }
  delete c.lines; delete c.next; c.alive = [];
  // 지난해보다 오래된 대회는 결승만 남긴다
  for (const x of s.cups) if (x.y < s.year - 1 && x.games.length > 1) x.games = x.games.slice(-1);
}

/** 매일: 개막과 라운드 진행 */
export function cupDay(s: GameState) {
  const md = s.date.slice(5), c0 = CUPS.find((c) => c.at === md);
  if (c0 && !s.cups.some((c) => c.y === s.year && c.id === c0.id)) open(s, c0);
  const c = s.cups.find((x) => x.next);
  if (!c || c.next! > s.date) return;
  const r = 4 - Math.log2(c.alive.length), win: string[] = [];
  for (let i = 0; i < c.alive.length; i += 2) win.push(playMatch(s, c, c.alive[i], c.alive[i + 1], r));
  c.alive = win; c.next = addDays(s.date, GAP);
  if (win.length === 1) finish(s, c, win[0]);
}
