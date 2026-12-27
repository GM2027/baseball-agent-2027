/**
 * 국제대회. 규정은 data/cupdef에 있다. 나라들이 조별리그와 토너먼트를 치르고, 큰 대회는 예비 엔트리, 최종 엔트리, 대체 발탁을 거친다.
 * 대한민국은 대표로 뽑힌 선수가 실제 능력치로 경기하고, 점수는 선수들의 타점과 자책점에서 나온다.
 * 다른 나라는 나라별 전력으로만 계산한다. 능력치, 부상, 재정은 바꾸지 않는다.
 */
import type { BatRatings, CupKey, GameState, InboxItem, Intl, IntlGame, PitRatings, Player } from './types';
import { CUPS, cupDef, type CupDef, fallCup, groupDays, INTL_DAYS, isGroup, KR, STAGE, stageOf } from './data/cupdef';
import { START_YEAR } from './data/config';
import { recordNat } from './legacy';
import { bankDays, serviceDays } from './season';
import { valueOvr } from './value';
import { cupScore } from './cups';
import { nationTable, rankCup } from './ranking';
import { at, quickBat, quickPit } from './sim';
import { ENV } from './data/env';
import { emptyBat, emptyPit, ip, lineText } from './stats';
import { addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, fmtShort, gauss, hash01, isPitcher, josa, nextId } from './util';

export { CUPS, cupDef, fallCup, groupDays, INTL, INTL_DAYS, isGroup, KR, STAGE, stageOf, type CupDef } from './data/cupdef';
/** 다음에 열리는 해. 올해 대회가 끝났으면 그다음 해부터 찾는다 */
export const nextCup = (s: GameState, d: CupDef): string => { let y = s.date.slice(5) > d.days.at(-1)! || s.intl?.some((t) => t.y === s.year && t.k === d.k && t.win) ? s.year + 1 : s.year; while (!d.on(y)) y++; return `${y}-${d.days[0]}`; };
/** 큰 대회에는 나라마다 가장 좋은 투수만 나와 타자가 평소보다 어렵다 */
const ACE = 3;
/** 한 조의 날짜별 대진. 다섯 나라면 하루에 한 나라가 쉰다 */
const FOUR = [[[0, 3], [1, 2]], [[0, 2], [3, 1]], [[0, 1], [2, 3]]];
function fixtures(size: number, day: number): number[][] {
  if (size === 4) return FOUR[day];
  const ring = [0, 1, 2, 3, 4, 5], turn = [ring[0], ...ring.slice(1).map((_, i) => ring[1 + ((i + day) % 5)])];
  return [0, 1, 2].map((i) => (day % 2 ? [turn[5 - i], turn[i]] : [turn[i], turn[5 - i]])).filter((x) => x.every((v) => v < size));
}
type Line = NonNullable<Intl['lines']>[string];
const plus = (a: object, b: object) => { const x = a as Record<string, number>; for (const [k, v] of Object.entries(b)) x[k] = (x[k] ?? 0) + (v as number); };

const REST = (pid: string, y: number, k?: CupKey) => `rest:${pid}:${y}${k ? `:${k}` : ''}`;
/** 면담에서 휴식을 권하면 대회에 나가지 않는다 */
export const skipIntl = (s: GameState, p: Player, k: CupKey | undefined = fallCup(s.year).k) => { s.done[REST(p.id, s.year, k)] = true; };
/** 올해 현역으로 입대한 선수는 남은 대회에 나오지 않는다. 상무 선수와, 복무 중에 메달 대회에 뽑힌 선수는 나온다 */
const gone = (s: GameState, p: Player) => !!p.duty?.until && !p.duty.sm && p.duty.from === `${s.year}-12-01`;
const fit = (s: GameState, p: Player, k?: CupKey) => p.status !== '은퇴' && !p.injury && !gone(s, p) && !s.done[REST(p.id, s.year, k)];
/** 지금 뛸 수 있는 대표 선수. 대회를 주지 않으면 11월 1일에 뽑힌 올해의 국가대표 */
export const nationals = (s: GameState, t: Pick<Intl, 'k' | 'squad'> = { k: fallCup(s.year).k }) => (t.squad ? t.squad.flatMap((id) => s.players[id] ?? []) : Object.values(s.players).filter((p) => p.awards.includes(`${s.year} 국가대표`))).filter((p) => fit(s, p, t.k));
const best = (l: Player[]) => [...l].sort((a, b) => b.ovr - a.ovr);
/** 포지션마다 가장 나은 선수와 지명타자. 자리가 비면 남은 야수가 채운다 */
function lineup(team: Player[]) {
  const bats = best(team.filter((p) => !isPitcher(p))), nine: Player[] = [];
  const take = (ok: (p: Player) => boolean, n: number) => { for (const p of bats) if (n > 0 && ok(p) && !nine.includes(p)) { nine.push(p); n--; } };
  for (const pos of ['C', '1B', '2B', '3B', 'SS']) take((p) => p.pos === pos, 1);
  take((p) => ['LF', 'CF', 'RF'].includes(p.pos), 3); take(() => true, 9 - nine.length);
  return { nine, bench: bats.filter((p) => !nine.includes(p)) };
}
const power = (s: GameState, t: Intl, n: string) => (cupDef(t).power[n] ?? 66) + (hash01(`${s.id}${t.y}${n}intl${t.k ?? ''}`) - 0.5) * 6;

/* ---------- 대표 선발 ---------- */
const SQUAD: [string[], number][] = [[['SP'], 5], [['RP'], 7], [['C'], 2], [['1B'], 1], [['2B'], 2], [['3B'], 1], [['SS'], 2], [['LF', 'CF', 'RF'], 4]];
/** 병역을 마쳤거나 특례를 받았는지. 병역 제도가 생기기 전부터 있던 스물아홉 살 이상은 이미 마친 것으로 본다 */
export const served = (s: GameState, p: Player) => !!p.duty?.done || (!p.duty && ageOf(s, p) >= 29);
/** 대회 규정에 맞는 신분인지 */
const able = (s: GameState, d: CupDef, p: Player) => p.nationality === KR && !p.contract?.trainee && !(p.duty?.until && !p.duty.sm) && (d.school ? p.status === '아마추어' && p.school?.level === '고교' : p.status === '프로' || (!!d.open && p.status === '해외'));
const teamKey = (p: Player) => p.teamId ?? p.overseas ?? p.school?.name;
/** 규정에 맞는 선수를 포지션별로 고른다. 한 구단에서 세 명까지, 실력이 비슷하면 병역을 마치지 않은 선수가 먼저다. keep은 이미 뽑힌 선수 */
function choose(s: GameState, d: CupDef, keep: Player[] = [], from?: string[], wide = 1): Player[] {
  const team = [...keep], old = (p: Player) => !!d.u && ageOf(s, p) > d.u, v = new Map<string, number>();
  const pool = Object.values(s.players).filter((p) => able(s, d, p) && (!from || from.includes(p.id)) && !team.includes(p) && fit(s, p, d.k) && (!old(p) || (!!d.wild && ageOf(s, p) <= 29)));
  for (const p of pool) v.set(p.id, valueOvr(p) - (d.free && served(s, p) ? 2 : 0) - (old(p) ? 3 : 0));
  pool.sort((a, b) => v.get(b.id)! - v.get(a.id)!);
  const each = d.open ? 5 : 3;
  for (const [pos, n] of SQUAD) for (const p of pool) {
    if (team.filter((x) => pos.includes(x.pos)).length >= Math.ceil(n * wide)) break;
    if (!pos.includes(p.pos) || team.includes(p) || team.filter((x) => teamKey(x) === teamKey(p)).length >= each * wide || (old(p) && team.filter(old).length >= d.wild! * wide)) continue;
    team.push(p);
  }
  return team;
}
/** 조 추첨. 묶음마다 한 나라씩 조에 넣는다. 세계 랭킹으로 참가국을 정하는 대회는 지금 순위로 묶는다 */
const potsOf = (s: GameState, d: CupDef): string[][] => { if (!d.top12) return d.pots; const l = nationTable(s).slice(0, 12).map((x) => x.n); if (!l.includes(KR)) l[11] = KR; return [0, 1, 2, 3, 4, 5].map((i) => l.slice(i * 2, i * 2 + 2)); };
function drawOf(s: GameState, d: CupDef): Intl['groups'] {
  const pots = potsOf(s, d), n = pots[0].length; if (n === 2) return halves(s, { ...d, pots });
  const rows = pots.map((p, i) => [...p].sort((a, b) => hash01(`${s.id}${s.year}${d.k}${i}${a}`) - hash01(`${s.id}${s.year}${d.k}${i}${b}`)));
  return Array.from({ length: n }, (_, k) => rows.map((r) => r[k]));
}
const halves = (s: GameState, d: CupDef): Intl['groups'] => { const side = d.pots.map((_, i) => (hash01(`${s.id}${s.year}${d.k ?? ''}pot${i}`) < 0.5 ? 0 : 1)); return [d.pots.map((p, i) => p[side[i]]), d.pots.map((p, i) => p[1 - side[i]])]; };
const put = (s: GameState, t: Intl) => { s.intl = [t, ...(s.intl ?? [])].slice(0, 40); return t; };
const blank = (s: GameState, d: CupDef): Intl => ({ ...(d.k ? { k: d.k } : {}), y: s.year, groups: drawOf(s, d), day: 0, next: `${s.year}-${d.days[0]}`, games: [], lines: {}, team: [] });
/** 예비 엔트리: 최종 명단의 한 배 반을 먼저 발표한다. 상담과 소집은 최종 명단부터 한다 */
function preCup(s: GameState, d: CupDef) {
  const l = choose(s, d, [], undefined, 1.5); if (l.length < 24) return;
  const t = put(s, blank(s, d)), ours = l.filter((p) => p.agencyId === 'me'); t.pre = l.map((p) => p.id);
  addNews(s, '리그', `${s.year} ${d.name} 예비 엔트리 ${l.length}명 발표`, `${best(l).slice(0, 8).map((p) => p.name).join(', ')} 등이 이름을 올렸다. 최종 명단은 ${fmtShort(`${s.year}-${d.pick}`)}에 정한다.${ours.length ? ` 우리 회사 선수는 ${ours.map((p) => p.name).join(', ')}.` : ''}`, ours.length ? { mine: true, nt: KR } : { nt: KR });
}
/** 발탁 발표 화면을 예약한다. 우리 선수가 여럿이면 한 화면에 함께 보여 준다 */
const queueCall = (s: GameState, d: CupDef, l: Player[], sub?: true) => { if (l.length) s.legacy.queue.push({ type: 'call', id: [d.k ?? '', s.year, best(l).map((p) => p.id).join(','), sub ? 1 : ''].join('|') }); };
/** 대표 발표일: 명단을 정하고 뽑힌 우리 선수를 돌려준다 */
function pickCup(s: GameState, d: CupDef): Intl | undefined {
  const was = s.intl?.find((x) => x.y === s.year && x.k === d.k); if (was?.squad || was?.win) return was;
  // 예비 엔트리가 있으면 그 안에서 뽑고, 부상으로 모자라면 밖에서 채운다
  const first = was?.pre ? choose(s, d, [], was.pre) : [], team = first.length >= 24 ? first : choose(s, d, first); if (team.length < (d.school ? 14 : 18)) return;
  const t = was ?? put(s, blank(s, d)); t.squad = team.map((p) => p.id); delete t.pre;
  addNews(s, '리그', `${s.year} ${d.name} 대표 ${team.length}명 발표`, `${best(team).slice(0, 8).map((p) => p.name).join(', ')} 등이 이름을 올렸다. ${fmtShort(t.next!)}에 첫 경기를 치른다.${d.free ? ` ${d.free === 1 ? '금메달을' : '동메달 이상을'} 따면 병역 특례를 받는다.` : ''}`);
  for (const p of team) if (p.agencyId === 'me') addNews(s, '선수', `${p.name}, ${s.year} ${d.name} 대표 발탁`, `포지션 ${p.pos}, OVR ${p.ovr}.`, { playerId: p.id, nt: KR });
  queueCall(s, d, team.filter((p) => p.agencyId === 'me'));
  return t;
}
/** 개막 이틀 전 소집: 다치거나 빠진 선수의 자리를 채우고, 대회가 끝날 때까지 구단 경기에서 뺀다 */
function gather(s: GameState, d: CupDef, t: Intl) {
  const was = t.squad!, team = choose(s, d, nationals(s, t).filter((p) => p.status === '프로' || able(s, d, p))), end = `${s.year}-${d.days.at(-1)}`;
  t.in = true; t.squad = team.map((p) => p.id);
  for (const p of team) { p.called = end; if (d.nat) recordNat(s, p, `${s.year} ${d.name} 국가대표`); }
  for (const p of team) if (p.agencyId === 'me' && !was.includes(p.id)) addNews(s, '선수', `${p.name}, ${d.name} 대체 발탁`, '부상과 불참으로 빈 자리를 채운다.', { playerId: p.id, nt: KR });
  queueCall(s, d, team.filter((p) => p.agencyId === 'me' && !was.includes(p.id)), true);
  s.inbox = s.inbox.filter((i) => !(i.type === 'request' && i.data?.kind === 'cup'));
}
/** 이날 대표팀 일정이 있는지 */
export function cupBusy(s: GameState, p: Player, day: string): boolean {
  const md = day.slice(5);
  if (md >= INTL_DAYS[0] && md <= INTL_DAYS.at(-1)! && p.awards.includes(`${day.slice(0, 4)} 국가대표`)) return true;
  const t = s.intl?.find((x) => !x.win && x.squad?.includes(p.id)); if (!t || s.done[REST(p.id, t.y, t.k)]) return false;
  const d = cupDef(t); return day >= addDays(`${t.y}-${d.days[0]}`, -2) && day <= `${t.y}-${d.days.at(-1)}`;
}

function open(s: GameState, d: CupDef) {
  let t = s.intl?.find((x) => x.y === s.year && x.k === d.k);
  if (t?.day || t?.games.length) return;
  if (!d.fall) { t = pickCup(s, d); if (!t) return; if (!t.in) gather(s, d, t); }
  // 11월에는 한 대회만 연다. 이미 시작한 대회가 있으면 새로 열지 않는다
  else { if (t || s.intl?.some((x) => x.y === s.year && cupDef(x).fall) || nationals(s).length < 18) return; t = put(s, blank(s, d)); }
  const g = t.groups.find((x) => x.includes(KR))!;
  addNews(s, '리그', `${s.year} ${d.name} 개막`, `${t.groups.flat().length}개 나라가 우승을 다툰다. 대한민국은 ${josa(g.filter((x) => x !== KR).join(', '), '과/와')} 같은 조다. 조 2위까지 ${t.groups.length > 2 ? '8강' : '4강'}에 오른다.`, { nt: KR });
}

interface Day { p: Player; l: Line; v: number }
/** 대한민국의 한 경기. 점수는 타자의 타점과 투수의 자책점으로 정한다 */
function krGame(s: GameState, t: Intl, foe: string): { us: number; them: number; star?: Day } {
  const lv = power(s, t, foe), team = nationals(s, t), { nine, bench } = lineup(team), sp = best(team.filter((p) => p.pos === 'SP')), rp = best(team.filter((p) => p.pos === 'RP'));
  const days: Day[] = [];
  nine.forEach((p, i) => { const bat = emptyBat(); quickBat(s, p.ratings as BatRatings, 0, i < 3 ? 5 : 4, 1, at(ENV.JPL, lv + ACE), bat); days.push({ p, l: { bat }, v: 0 }); });
  bench.slice(0, 6).filter((_, i) => i % 3 === t.day % 3).forEach((p) => { const bat = emptyBat(); quickBat(s, p.ratings as BatRatings, 0, 1, 1, at(ENV.JPL, lv + ACE), bat); days.push({ p, l: { bat }, v: 0 }); });
  // 4강과 결승은 푹 쉰 첫 두 선발이 다시 나선다
  const gd = groupDays(t.groups[0].length), turn = t.day < gd ? t.day % Math.min(5, Math.max(3, sp.length)) : t.day - gd;
  const arms = [...sp, ...rp], first = sp[turn] ?? arms[0], pen = (rp.length >= 3 ? rp : arms.filter((p) => p !== first)), relief = [0, 1, 2].map((i) => pen[(t.day * 2 + i) % Math.max(1, pen.length)]).filter((p, i, l) => p && l.indexOf(p) === i);
  const staff = [first, ...relief].filter(Boolean);
  staff.forEach((p, i) => { const pit = emptyPit(); quickPit(s, p.ratings as PitRatings, 0, i ? Math.ceil(9 / Math.max(1, staff.length - 1)) : 18, 1, i ? 0 : 1, at(ENV.JPL, lv), pit); days.push({ p, l: { pit }, v: 0 }); });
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

function match(s: GameState, t: Intl, a: string, b: string, r = stageOf(t, t.day)): string {
  const g: IntlGame = { r, a, b, as: 0, bs: 0 };
  if (a === KR || b === KR) {
    const foe = a === KR ? b : a, { us, them, star } = krGame(s, t, foe);
    [g.as, g.bs] = a === KR ? [us, them] : [them, us];
    if (star) Object.assign(g, { pid: star.p.id, name: star.p.name, t: dayText(star.l) });
    addNews(s, '리그', `${KR}, ${foe}에 ${us}:${them} ${us > them ? '승리' : '패배'}`, `${cupDef(t).name} ${STAGE[r]}. ${star ? `${josa(star.p.name, '이/가')} ${josa(dayText(star.l), '을/를')} 기록했다.` : ''}`, { nt: KR, ...(star ? { playerId: star.p.id } : {}) });
  } else {
    const gap = (power(s, t, a) - power(s, t, b)) * 0.14;
    g.as = Math.max(0, Math.round(gauss(s, 4.4 + gap, 2.4))); g.bs = Math.max(0, Math.round(gauss(s, 4.4 - gap, 2.4)));
    if (g.as === g.bs) { if (chance(s, clamp(0.5 + gap * 0.1, 0.3, 0.7))) g.as++; else g.bs++; }
  }
  t.games.push(g);
  return g.as > g.bs ? a : b;
}

export interface IntlRow { n: string; w: number; l: number; rs: number; ra: number }
/** 조 순위: 승수, 득실점 차, 득점 순서 */
export function intlTable(t: Intl, k: number): IntlRow[] {
  const rows = new Map(t.groups[k].map((n) => [n, { n, w: 0, l: 0, rs: 0, ra: 0 }]));
  for (const g of t.games) if (isGroup(g.r) && rows.has(g.a)) { const A = rows.get(g.a)!, B = rows.get(g.b)!; A.rs += g.as; A.ra += g.bs; B.rs += g.bs; B.ra += g.as; if (g.as > g.bs) { A.w++; B.l++; } else { B.w++; A.l++; } }
  return [...rows.values()].sort((a, b) => b.w - a.w || b.rs - b.ra - (a.rs - a.ra) || b.rs - a.rs);
}
/** 남은 일정. 조별리그는 대진까지, 토너먼트는 날짜와 단계만 정해져 있다 */
export function cupPlan(t: Intl): { d: string; r: number; pairs: [string, string][] }[] {
  if (t.win) return [];
  return cupDef(t).days.map((d, i) => ({ d: `${t.y}-${d}`, r: stageOf(t, i), i })).slice(t.day).map(({ d, r, i }) => ({ d, r, pairs: isGroup(r) ? t.groups.flatMap((g) => fixtures(g.length, i).map(([a, b]): [string, string] => [g[a], g[b]])) : [] }));
}
const flat = (n: string) => n.replace(/\s/g, '');
/** 다른 나라의 대표 후보: 게임에 등록된 그 나라 선수를 OVR 순서로 고른다. 경기 결과는 나라별 전력으로 계산한다 */
export function squadOf(s: GameState, n: string, d: CupDef): Player[] {
  return best(Object.values(s.players).filter((p) => flat(p.nationality) === flat(n) && (p.status === '프로' || p.status === '해외') && !p.injury && (!d.u || ageOf(s, p) <= d.u))).slice(0, 24);
}
export interface NatSum { cups: number; miss: number; win: number; medal: number; mvp: number; bat?: { ab: number; h: number; hr: number; rbi: number }; pit?: { outs: number; er: number; so: number; w: number; sv: number } }
/** 국가대표 통산. miss는 합산할 숫자가 없는 예전 대회 */
export function natSum(p: Player): NatSum {
  const x: NatSum = { cups: 0, miss: 0, win: 0, medal: 0, mvp: 0 };
  for (const c of p.intl ?? []) {
    x.cups++; if (c.r === '우승' || c.r === '금메달') x.win++; if (/^(은|동)메달$/.test(c.r)) x.medal++; if (c.mvp) x.mvp++;
    const n = c.n; if (!n) { if (c.t !== '출전 없음') x.miss++; continue; }
    if (n[0] === 1) { const b = (x.bat ??= { ab: 0, h: 0, hr: 0, rbi: 0 }); b.ab += n[1]; b.h += n[2]; b.hr += n[5]; b.rbi += n[6]; } else { const q = (x.pit ??= { outs: 0, er: 0, so: 0, w: 0, sv: 0 }); q.outs += n[1]; q.er += n[2]; q.so += n[3]; q.w += n[4]; q.sv += n[5]; }
  }
  return x;
}
/** 대한민국의 성적 */
export function krResult(t: Intl): string {
  const medal = !!cupDef(t).medal, third = t.games.find((g) => g.r === 5 && (g.a === KR || g.b === KR));
  if (t.win === KR) return medal ? '금메달' : '우승'; if (t.lose === KR) return medal ? '은메달' : '준우승';
  if (third) return (third.a === KR) === third.as > third.bs ? (medal ? '동메달' : '3위') : '4위';
  const at = (r: number) => t.games.some((g) => g.r === r && (g.a === KR || g.b === KR));
  return at(3) ? '4강' : at(6) ? '8강' : '조별리그';
}
export const intlLines = (s: GameState, t: Intl): Intl['team'] => (t.lines ? Object.entries(t.lines).flatMap(([id, l]) => { const p = s.players[id]; return p ? [{ v: cupScore(l), pid: id, name: p.name, pos: p.pos, t: lineText(l.bat, l.pit) }] : []; }).sort((a, b) => b.v - a.v).map(({ v: _, ...x }) => x) : t.team);

/** 메달을 따면 병역을 마치지 않은 대표 선수가 특례를 받는다. 복무 중이던 선수는 바로 돌아온다 */
function freeDuty(s: GameState, t: Intl, d: CupDef, r: string) {
  const rank = ['금메달', '은메달', '동메달'].indexOf(r) + 1; if (!d.free || !rank || rank > d.free) return;
  const l = t.squad!.flatMap((id) => s.players[id] ?? []).filter((p) => p.status !== '은퇴' && !served(s, p)); if (!l.length) return;
  t.free = l.map((p) => p.id);
  for (const p of l) { if (p.duty?.until) delete p.yr; p.duty = { done: true, medal: `${t.y} ${d.name} ${r}` }; delete p.mil; }
  addNews(s, '리그', `${d.name} ${r}, 대표 선수 ${l.length}명 병역 특례`, `${best(l).slice(0, 8).map((p) => p.name).join(', ')}${l.length > 8 ? ' 등' : ''}. 공백 없이 선수 생활을 이어 갈 수 있게 됐다.`);
  for (const p of l) if (p.agencyId === 'me') {
    addTrust(p, 4);
    const note: InboxItem = { id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 30), playerId: p.id, title: `${p.name}, 병역 특례 확정`, body: `${t.y} ${d.name} ${josa(r, '으로/로')} 군 복무 문제가 해결됐습니다. 신뢰도가 오르고 해외 구단의 평가도 조금 좋아집니다.`, options: [{ id: 'open', label: '선수 화면 열기', primary: true }, { id: 'ok', label: '확인' }] };
    s.inbox.unshift(note);
  }
}

/** 새로 발표된 세계 랭킹에서 대한민국의 자리 */
function rankLine(s: GameState) { const k = nationTable(s).find((x) => x.n === KR)!; return ` 세계 랭킹에서 대한민국은 ${k.rank}위(${k.pts.toLocaleString()}점)${k.up ? `로 ${Math.abs(k.up)}계단 ${k.up > 0 ? '올랐다' : '내려갔다'}` : '를 지켰다'}.`; }
/** 성적에 따른 FA 등록일 보상. 시즌이 짧으면 기준일에 맞춰 줄인다 */
export const cupDays = (s: GameState, d: CupDef, r: string) => (d.reg ? Math.round((d.reg[r === '조별리그' ? 0 : r === '8강' ? 1 : r === '4강' || r === '4위' || r === '3위' || r === '동메달' ? 2 : r === '준우승' || r === '은메달' ? 3 : 4] * serviceDays(s)) / 145) : 0);
/** 대회가 끝나면 한 번: 국내 구단 소속 대표 선수의 등록일을 더한다. 이 대회로 병역 특례를 받은 선수는 규정에 따라 빠진다 */
function payDays(s: GameState, t: Intl, d: CupDef, r: string, team: Player[]) {
  const v = cupDays(s, d, r); if (!v) return;
  const l = team.filter((p) => p.status === '프로' && p.nationality === KR && !t.free?.includes(p.id)), up = l.filter((p) => { const c = p.intl?.at(-1); if (c?.y === t.y && c.k === t.k) c.d = v; return bankDays(s, p, v) > 0; });
  const mine = l.filter((p) => p.agencyId === 'me'); if (!mine.length) return;
  const got = mine.filter((p) => up.includes(p));
  addNews(s, '선수', `${d.name} ${r}, 우리 선수 ${mine.length}명 FA 등록일 ${v}일 보상`, `${mine.map((p) => p.name).join(', ')}. 국가대표 보상일은 1군 등록일과 합쳐 FA 자격에 들어간다.${got.length ? ` ${got.map((p) => p.name).join(', ')}, 모아 둔 날과 합쳐 1시즌을 더 인정받았다.` : ''}`, { playerId: mine[0].id, mine: true, nt: KR });
}
/** v1.63 이전 세이브: 기준을 못 채운 시즌과 지난 국제대회의 보상일을 한 번만 모은다 */
export function ensureReg(s: GameState) {
  if (s.regBank) return; s.regBank = true;
  for (const p of Object.values(s.players)) {
    if (p.nationality !== KR || p.status === '은퇴' || p.status === '아마추어') continue;
    // FA 계약을 맺은 선수는 그 계약부터 다시 센다. 언제 다시 세기 시작했는지 모르면 더하지 않는다
    const from = Math.max(START_YEAR, !p.hadFa ? 0 : p.contract?.type === 'FA' ? p.contract.startYear : 9999), need = serviceDays(s);
    const home = new Set(p.career.filter((c) => c.teamId && !c.overseas).map((c) => c.year)); if (p.status === '프로') home.add(s.year);
    let sum = p.career.reduce((n, c) => n + (c.teamId && !c.overseas && !c.mil && c.year >= from && c.regDays < need ? c.regDays : 0), 0);
    for (const c of p.intl ?? []) {
      const d = CUPS.find((x) => x.k === c.k); if (!d || c.y < from || !home.has(c.y) || p.duty?.medal === `${c.y} ${d.name} ${c.r}`) continue;
      const v = cupDays(s, d, c.r); if (v) { c.d = v; sum += v; }
    }
    bankDays(s, p, sum);
  }
}
function finish(s: GameState, t: Intl) {
  const d = cupDef(t), team = nationals(s, t);
  const last = t.games.at(-1)!; [t.win, t.lose] = last.as > last.bs ? [last.a, last.b] : [last.b, last.a];
  t.team = intlLines(s, t);
  const r = krResult(t), champ = t.win === KR, mvp = champ ? t.team[0] : undefined;
  if (mvp) t.mvp = mvp.pid;
  rankCup(s, t);
  freeDuty(s, t, d, r);
  const nums = (l?: Line) => (l?.pit ? [2, l.pit.outs, l.pit.er, l.pit.so, l.pit.w, l.pit.sv] : l?.bat ? [1, l.bat.ab, l.bat.h, l.bat.d, l.bat.t, l.bat.hr, l.bat.rbi, l.bat.bb] : undefined), far = r !== '조별리그';
  for (const id of t.squad ?? []) { const p = s.players[id]; if (!p) continue; delete p.called; if (!t.lines![id]) (p.intl ??= []).push({ y: t.y, r, t: '출전 없음', k: t.k }); }
  for (const [i, x] of t.team.entries()) {
    const p = s.players[x.pid], star = x === mvp, n = nums(t.lines![x.pid]);
    (p.intl ??= []).push({ y: t.y, r, t: x.t, ...(t.k ? { k: t.k } : {}), ...(star ? { mvp: true as const } : {}), ...(far && i < 3 ? { top: true as const } : {}), ...(n ? { n } : {}) });
    p.fame = clamp(p.fame + (r === '조별리그' ? 1 : champ ? 5 : 3) + (star ? 5 : 0), 0, 100);
    if (p.agencyId !== 'me') continue;
    if (champ) addTrust(p, 2);
    if (star) addReputation(s, 1); else if (champ) addReputation(s, 0.4);
    if (star || champ) addNews(s, '선수', `${p.name}, ${d.name} ${star ? 'MVP' : r}`, `${x.t}. 국가대표로 이름을 널리 알렸다.`, { playerId: p.id, mine: true, nt: KR });
  }
  if (champ && t.team.some((x) => s.players[x.pid].agencyId === 'me')) s.legacy.queue.push({ type: 'champ', id: `${t.k ?? ''}|${t.y}` });
  addNews(s, '리그', `${t.win}, ${t.y} ${d.name} ${d.medal ? '금메달' : '우승'}`, `결승에서 ${josa(t.lose, '을/를')} ${Math.max(last.as, last.bs)}:${josa(String(Math.min(last.as, last.bs)), '으로/로')} 꺾었다. ${mvp ? `MVP는 ${mvp.name}(${mvp.pos}), ${mvp.t}.` : `대한민국은 ${r === '조별리그' ? '조별리그에서 대회를 마쳤다' : `${josa(r, '을/를')} 기록했다`}.`}${rankLine(s)}`, champ ? { nt: KR, ...(mvp ? { playerId: mvp.pid } : {}) } : {});
  payDays(s, t, d, r, team);
  delete t.lines; delete t.next; delete t.squad; delete t.in;
  // 세이브가 커지지 않게 오래된 대회는 대한민국의 경기와 4강 이후, 상위 선수만 남긴다
  for (const x of s.intl!) if (x.y < s.year - 1) { x.games = x.games.filter((g) => !isGroup(g.r) || g.a === KR || g.b === KR); x.team = x.team.slice(0, 5); }
}

/** 매일: 대표 발표, 소집, 대회 날짜의 경기를 처리한다. 대표를 발표한 날에는 뽑힌 우리 선수를 돌려준다 */
export function intlDay(s: GameState): { k: CupKey; list: Player[] } | undefined {
  const md = s.date.slice(5);
  for (const d of CUPS) {
    // 규정이 바뀌기 전에 시작한 대회는 끝까지 치른다
    if (!d.on(s.year) && !s.intl?.some((x) => x.y === s.year && x.k === d.k && !x.win && x.games.length)) continue;
    if (d.pre === md && !s.intl?.some((x) => x.y === s.year && x.k === d.k)) { preCup(s, d); return; }
    if (d.pick === md && !s.intl?.some((x) => x.y === s.year && x.k === d.k && (x.squad || x.win || x.games.length))) { const t = pickCup(s, d); if (t) return { k: d.k!, list: nationals(s, t).filter((p) => p.agencyId === 'me') }; }
    const day = d.days.indexOf(md), t0 = s.intl?.find((x) => x.y === s.year && x.k === d.k);
    if (!d.fall && t0?.squad && !t0.in && !t0.win && addDays(s.date, 2) === `${s.year}-${d.days[0]}`) gather(s, d, t0);
    if (day < 0) continue;
    if (!day) open(s, d);
    const t = s.intl?.find((x) => x.y === s.year && x.k === d.k);
    if (!t || t.win || t.day !== day) { if (d.fall) continue; return; }
    const r = stageOf(t, day), up = (g: IntlGame) => (g.as > g.bs ? g.a : g.b);
    if (isGroup(r)) for (const g of t.groups) for (const [a, b] of fixtures(g.length, day)) match(s, t, g[a], g[b]);
    else if (r === 6) { const l = t.groups.map((_, k) => intlTable(t, k)); for (const [a, b] of [[0, 1], [2, 3], [1, 0], [3, 2]]) match(s, t, l[a][0].n, l[b][1].n); }
    else if (r === 3 && t.groups.length > 2) { const q = t.games.filter((g) => g.r === 6).map(up); match(s, t, q[0], q[1]); match(s, t, q[2], q[3]); }
    else if (r === 3) { const [a, b] = [intlTable(t, 0), intlTable(t, 1)]; match(s, t, a[0].n, b[1].n); match(s, t, b[0].n, a[1].n); }
    else {
      const semi = t.games.filter((g) => g.r === 3), [x, y] = semi.map((g) => (g.as > g.bs ? g.a : g.b)), [p, q] = semi.map((g) => (g.as > g.bs ? g.b : g.a));
      if (d.medal || d.third) match(s, t, p, q, 5);
      match(s, t, x, y); finish(s, t); return;
    }
    t.day++; t.next = `${s.year}-${d.days[t.day]}`;
    return;
  }
}
