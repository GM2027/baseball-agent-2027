/**
 * 국제대회. 해마다 11월에 열리는 월드 다이아몬드컵과 정해진 해에만 열리는 아시아 넥스트컵, 올림픽, 아시안게임이 있다.
 * 모두 여덟 나라가 두 조로 나뉘어 조별리그, 4강, 결승을 치르고, 메달이 있는 대회는 동메달 결정전도 한다.
 * 대한민국은 대표로 뽑힌 선수가 실제 능력치로 경기하고, 점수는 선수들의 타점과 자책점에서 나온다.
 * 다른 나라는 나라별 전력으로만 계산한다. 능력치, 부상, 재정은 바꾸지 않는다.
 */
import type { BatRatings, CupKey, GameState, InboxItem, Intl, IntlGame, PitRatings, Player } from './types';
import { recordNat } from './legacy';
import { valueOvr } from './value';
import { cupScore } from './cups';
import { nationTable, rankCup } from './ranking';
import { at, quickBat, quickPit } from './sim';
import { ENV } from './data/env';
import { emptyBat, emptyPit, ip, lineText } from './stats';
import { addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, fmtShort, gauss, hash01, isPitcher, josa, nextId } from './util';

export const INTL = '월드 다이아몬드컵', KR = '대한민국';
/** 조별리그 3일, 4강, 결승 */
export const INTL_DAYS = ['11-12', '11-13', '11-15', '11-19', '11-21'];
export const STAGE = ['조별리그 1차전', '조별리그 2차전', '조별리그 3차전', '4강', '결승', '동메달 결정전'];
/** 나라별 기본 전력. 해마다 조금씩 달라진다 */
const POWER: Record<string, number> = { 미국: 83, 일본: 82, '도미니카 공화국': 82, 베네수엘라: 80, 쿠바: 77, 캐나다: 75, 네덜란드: 75 };
const POTS = [['미국', '일본'], ['도미니카 공화국', '베네수엘라'], [KR, '쿠바'], ['캐나다', '네덜란드']];
/** 대회 하나의 규정. pick은 대표 발표일, u와 wild는 나이 제한과 예외 인원, medal은 메달 대회, free는 병역 특례를 받는 가장 낮은 순위 */
export interface CupDef { k?: CupKey; name: string; short: string; days: string[]; pick?: string; on: (y: number) => boolean; cycle: string; power: Record<string, number>; pots: string[][]; u?: number; wild?: number; medal?: true; free?: number; /** 국가대표 경력으로 적는지 */ nat?: true; who: string }
const ASIA = [['일본', '대만'], [KR, '중국'], ['필리핀', '홍콩'], ['태국', '인도네시아']];
export const CUPS: CupDef[] = [
  { k: 'nx', name: '아시아 넥스트컵', short: '넥스트컵', days: ['03-04', '03-05', '03-07', '03-09', '03-11'], pick: '02-10', on: (y) => y % 2 === 1, cycle: '홀수 해 3월', power: { 일본: 74, 대만: 71, 중국: 60, 필리핀: 55, 홍콩: 52, 태국: 50, 인도네시아: 50 }, pots: ASIA, u: 24, who: '24세 이하 선수 24명' },
  { k: 'og', name: '올림픽', short: '올림픽', days: ['07-13', '07-14', '07-16', '07-18', '07-20'], pick: '06-20', on: (y) => y % 4 === 0, cycle: '4년마다 7월', power: { 일본: 81, 미국: 78, '도미니카 공화국': 77, 베네수엘라: 75, 쿠바: 74, 캐나다: 72, 네덜란드: 72 }, pots: POTS, medal: true, free: 3, nat: true, who: '국내 구단 선수 24명' },
  { k: 'ag', name: '아시안게임', short: '아시안게임', days: ['09-20', '09-21', '09-23', '09-25', '09-27'], pick: '08-25', on: (y) => y % 4 === 2, cycle: '4년마다 9월', power: { 일본: 73, 대만: 72, 중국: 63, 필리핀: 57, 홍콩: 53, 태국: 52, 인도네시아: 51 }, pots: ASIA, u: 25, wild: 3, medal: true, free: 1, nat: true, who: '25세 이하 선수와 29세 이하 와일드카드 3명, 모두 24명' },
  { name: INTL, short: '다이아몬드컵', days: INTL_DAYS, on: () => true, cycle: '해마다 11월', power: POWER, pots: POTS, who: '11월 1일에 뽑힌 국가대표 28명' },
];
export const cupDef = (t: { k?: CupKey }) => CUPS.find((d) => d.k === t.k)!;
/** 다음에 열리는 해. 올해 대회가 끝났으면 그다음 해부터 찾는다 */
export const nextCup = (s: GameState, d: CupDef): string => { let y = s.date.slice(5) > d.days.at(-1)! || s.intl?.some((t) => t.y === s.year && t.k === d.k && t.win) ? s.year + 1 : s.year; while (!d.on(y)) y++; return `${y}-${d.days[0]}`; };
/** 큰 대회에는 나라마다 가장 좋은 투수만 나와 타자가 평소보다 어렵다 */
const ACE = 3;
const FIXTURES = [[[0, 3], [1, 2]], [[0, 2], [3, 1]], [[0, 1], [2, 3]]];
type Line = NonNullable<Intl['lines']>[string];
const plus = (a: object, b: object) => { const x = a as Record<string, number>; for (const [k, v] of Object.entries(b)) x[k] = (x[k] ?? 0) + (v as number); };

const REST = (pid: string, y: number, k?: CupKey) => `rest:${pid}:${y}${k ? `:${k}` : ''}`;
/** 면담에서 휴식을 권하면 대회에 나가지 않는다 */
export const skipIntl = (s: GameState, p: Player, k?: CupKey) => { s.done[REST(p.id, s.year, k)] = true; };
const fit = (s: GameState, p: Player, k?: CupKey) => p.status !== '은퇴' && !p.injury && !s.done[REST(p.id, s.year, k)];
/** 지금 뛸 수 있는 대표 선수. 대회를 주지 않으면 11월 1일에 뽑힌 올해의 국가대표 */
export const nationals = (s: GameState, t?: Intl) => (t?.squad ? t.squad.flatMap((id) => s.players[id] ?? []) : Object.values(s.players).filter((p) => p.awards.includes(`${s.year} 국가대표`))).filter((p) => fit(s, p, t?.k));
const best = (l: Player[]) => [...l].sort((a, b) => b.ovr - a.ovr);
/** 포지션마다 가장 나은 선수와 지명타자. 자리가 비면 남은 야수가 채운다 */
function lineup(team: Player[]) {
  const bats = best(team.filter((p) => !isPitcher(p))), nine: Player[] = [];
  const take = (ok: (p: Player) => boolean, n: number) => { for (const p of bats) if (n > 0 && ok(p) && !nine.includes(p)) { nine.push(p); n--; } };
  for (const pos of ['C', '1B', '2B', '3B', 'SS']) take((p) => p.pos === pos, 1);
  take((p) => ['LF', 'CF', 'RF'].includes(p.pos), 3); take(() => true, 9 - nine.length);
  return { nine, bench: bats.filter((p) => !nine.includes(p)) };
}
const power = (s: GameState, t: Intl, n: string) => (cupDef(t).power[n] ?? 75) + (hash01(`${s.id}${t.y}${n}intl${t.k ?? ''}`) - 0.5) * 6;

/* ---------- 대표 선발 ---------- */
const SQUAD: [string[], number][] = [[['SP'], 5], [['RP'], 7], [['C'], 2], [['1B'], 1], [['2B'], 2], [['3B'], 1], [['SS'], 2], [['LF', 'CF', 'RF'], 4]];
/** 병역을 마쳤거나 특례를 받았는지. 병역 제도가 생기기 전부터 있던 스물아홉 살 이상은 이미 마친 것으로 본다 */
export const served = (s: GameState, p: Player) => !!p.duty?.done || (!p.duty && ageOf(s, p) >= 29);
/** 규정에 맞는 선수를 포지션별로 고른다. 한 구단에서 세 명까지, 실력이 비슷하면 병역을 마치지 않은 선수가 먼저다. keep은 이미 뽑힌 선수 */
function choose(s: GameState, d: CupDef, keep: Player[] = []): Player[] {
  const team = [...keep], old = (p: Player) => !!d.u && ageOf(s, p) > d.u, v = new Map<string, number>();
  const pool = Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === KR && !p.contract?.trainee && !(p.duty?.until && !p.duty.sm) && !team.includes(p) && fit(s, p, d.k) && (!old(p) || (!!d.wild && ageOf(s, p) <= 29)));
  for (const p of pool) v.set(p.id, valueOvr(p) - (d.free && served(s, p) ? 2 : 0) - (old(p) ? 3 : 0));
  pool.sort((a, b) => v.get(b.id)! - v.get(a.id)!);
  for (const [pos, n] of SQUAD) for (const p of pool) {
    if (team.filter((x) => pos.includes(x.pos)).length >= n) break;
    if (!pos.includes(p.pos) || team.includes(p) || team.filter((x) => x.teamId === p.teamId).length >= 3 || (old(p) && team.filter(old).length >= d.wild!)) continue;
    team.push(p);
  }
  return team;
}
const drawOf = (s: GameState, d: CupDef): Intl['groups'] => { const side = d.pots.map((_, i) => (hash01(`${s.id}${s.year}${d.k ?? ''}pot${i}`) < 0.5 ? 0 : 1)); return [d.pots.map((p, i) => p[side[i]]), d.pots.map((p, i) => p[1 - side[i]])]; };
const put = (s: GameState, t: Intl) => { s.intl = [t, ...(s.intl ?? [])].slice(0, 40); return t; };
/** 대표 발표일: 명단을 정하고 뽑힌 우리 선수를 돌려준다 */
function pickCup(s: GameState, d: CupDef): Intl | undefined {
  const team = choose(s, d); if (team.length < 18) return;
  const t = put(s, { k: d.k, y: s.year, groups: drawOf(s, d), day: 0, next: `${s.year}-${d.days[0]}`, games: [], lines: {}, team: [], squad: team.map((p) => p.id) });
  addNews(s, '리그', `${s.year} ${d.name} 대표 ${team.length}명 발표`, `${best(team).slice(0, 8).map((p) => p.name).join(', ')} 등이 이름을 올렸다. ${fmtShort(t.next!)}에 첫 경기를 치른다.${d.free ? ` ${d.free === 1 ? '금메달을' : '동메달 이상을'} 따면 병역 특례를 받는다.` : ''}`);
  for (const p of team) if (p.agencyId === 'me') addNews(s, '선수', `${p.name}, ${s.year} ${d.name} 대표 발탁`, `포지션 ${p.pos}, OVR ${p.ovr}.`, { playerId: p.id });
  return t;
}
/** 개막 이틀 전 소집: 다치거나 빠진 선수의 자리를 채우고, 대회가 끝날 때까지 구단 경기에서 뺀다 */
function gather(s: GameState, d: CupDef, t: Intl) {
  const was = t.squad!, team = choose(s, d, nationals(s, t).filter((p) => p.status === '프로')), end = `${s.year}-${d.days.at(-1)}`;
  t.in = true; t.squad = team.map((p) => p.id);
  for (const p of team) { p.called = end; if (d.nat) recordNat(s, p, `${s.year} ${d.name} 국가대표`); }
  for (const p of team) if (p.agencyId === 'me' && !was.includes(p.id)) addNews(s, '선수', `${p.name}, ${d.name} 대체 발탁`, '부상과 불참으로 빈 자리를 채운다.', { playerId: p.id });
  s.inbox = s.inbox.filter((i) => !(i.type === 'request' && i.data?.kind === 'cup'));
}
/** 이날 대표팀 일정이 있는지 */
export function cupBusy(s: GameState, p: Player, day: string): boolean {
  const md = day.slice(5);
  if (md >= INTL_DAYS[0] && md <= INTL_DAYS.at(-1)! && p.awards.includes(`${day.slice(0, 4)} 국가대표`)) return true;
  const t = s.intl?.[0]; if (!t?.squad?.includes(p.id) || t.win || s.done[REST(p.id, t.y, t.k)]) return false;
  const d = cupDef(t); return day >= addDays(`${t.y}-${d.days[0]}`, -2) && day <= `${t.y}-${d.days.at(-1)}`;
}

function open(s: GameState, d: CupDef) {
  let t = s.intl?.find((x) => x.y === s.year && x.k === d.k);
  if (t?.day || t?.games.length) return;
  if (d.k) { t ??= pickCup(s, d); if (!t) return; if (!t.in) gather(s, d, t); }
  else { if (t || nationals(s).length < 18) return; t = put(s, { y: s.year, groups: drawOf(s, d), day: 0, games: [], lines: {}, team: [] }); }
  const g = t.groups.find((x) => x.includes(KR))!;
  addNews(s, '리그', `${s.year} ${d.name} 개막`, `여덟 나라가 우승을 다툰다. 대한민국은 ${josa(g.filter((x) => x !== KR).join(', '), '과/와')} 같은 조다. 조 2위까지 4강에 오른다.`);
}

interface Day { p: Player; l: Line; v: number }
/** 대한민국의 한 경기. 점수는 타자의 타점과 투수의 자책점으로 정한다 */
function krGame(s: GameState, t: Intl, foe: string): { us: number; them: number; star?: Day } {
  const lv = power(s, t, foe), team = nationals(s, t), { nine, bench } = lineup(team), sp = best(team.filter((p) => p.pos === 'SP')), rp = best(team.filter((p) => p.pos === 'RP'));
  const days: Day[] = [];
  nine.forEach((p, i) => { const bat = emptyBat(); quickBat(s, p.ratings as BatRatings, 0, i < 3 ? 5 : 4, 1, at(ENV.JPL, lv + ACE), bat); days.push({ p, l: { bat }, v: 0 }); });
  bench.slice(0, 6).filter((_, i) => i % 3 === t.day % 3).forEach((p) => { const bat = emptyBat(); quickBat(s, p.ratings as BatRatings, 0, 1, 1, at(ENV.JPL, lv + ACE), bat); days.push({ p, l: { bat }, v: 0 }); });
  // 4강과 결승은 푹 쉰 첫 두 선발이 다시 나선다
  const arms = [...sp, ...rp], first = sp[t.day % 3] ?? arms[0], pen = (rp.length >= 3 ? rp : arms.filter((p) => p !== first)), relief = [0, 1, 2].map((i) => pen[(t.day * 2 + i) % Math.max(1, pen.length)]).filter((p, i, l) => p && l.indexOf(p) === i);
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

function match(s: GameState, t: Intl, a: string, b: string, r = t.day): string {
  const g: IntlGame = { r, a, b, as: 0, bs: 0 };
  if (a === KR || b === KR) {
    const foe = a === KR ? b : a, { us, them, star } = krGame(s, t, foe);
    [g.as, g.bs] = a === KR ? [us, them] : [them, us];
    if (star) Object.assign(g, { pid: star.p.id, name: star.p.name, t: dayText(star.l) });
    addNews(s, '리그', `${KR}, ${foe}에 ${us}:${them} ${us > them ? '승리' : '패배'}`, `${cupDef(t).name} ${STAGE[r]}. ${star ? `${josa(star.p.name, '이/가')} ${josa(dayText(star.l), '을/를')} 기록했다.` : ''}`, star ? { playerId: star.p.id } : {});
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
export function intlTable(t: Intl, k: 0 | 1): IntlRow[] {
  const rows = new Map(t.groups[k].map((n) => [n, { n, w: 0, l: 0, rs: 0, ra: 0 }]));
  for (const g of t.games) if (g.r < 3 && rows.has(g.a)) { const A = rows.get(g.a)!, B = rows.get(g.b)!; A.rs += g.as; A.ra += g.bs; B.rs += g.bs; B.ra += g.as; if (g.as > g.bs) { A.w++; B.l++; } else { B.w++; A.l++; } }
  return [...rows.values()].sort((a, b) => b.w - a.w || b.rs - b.ra - (a.rs - a.ra) || b.rs - a.rs);
}
/** 대한민국의 성적 */
export function krResult(t: Intl): string {
  const medal = !!cupDef(t).medal, third = t.games.find((g) => g.r === 5 && (g.a === KR || g.b === KR));
  if (t.win === KR) return medal ? '금메달' : '우승'; if (t.lose === KR) return medal ? '은메달' : '준우승';
  if (third) return (third.a === KR) === third.as > third.bs ? '동메달' : '4위';
  return t.games.some((g) => g.r === 3 && (g.a === KR || g.b === KR)) ? '4강' : '조별리그';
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
function finish(s: GameState, t: Intl) {
  const d = cupDef(t);
  const last = t.games.at(-1)!; [t.win, t.lose] = last.as > last.bs ? [last.a, last.b] : [last.b, last.a];
  t.team = intlLines(s, t);
  const r = krResult(t), champ = t.win === KR, mvp = champ ? t.team[0] : undefined;
  if (mvp) t.mvp = mvp.pid;
  rankCup(s, t);
  freeDuty(s, t, d, r);
  for (const id of t.squad ?? []) { const p = s.players[id]; if (!p) continue; delete p.called; if (!t.lines![id]) (p.intl ??= []).push({ y: t.y, r, t: '출전 없음', k: t.k }); }
  for (const x of t.team) {
    const p = s.players[x.pid], star = x === mvp;
    (p.intl ??= []).push({ y: t.y, r, t: x.t, ...(t.k ? { k: t.k } : {}), ...(star ? { mvp: true as const } : {}) });
    p.fame = clamp(p.fame + (r === '조별리그' ? 1 : champ ? 5 : 3) + (star ? 5 : 0), 0, 100);
    if (p.agencyId !== 'me') continue;
    if (champ) addTrust(p, 2);
    if (star) addReputation(s, 1); else if (champ) addReputation(s, 0.4);
    if (star || champ) addNews(s, '선수', `${p.name}, ${d.name} ${star ? 'MVP' : r}`, `${x.t}. 국가대표로 이름을 널리 알렸다.`, { playerId: p.id, mine: true });
  }
  addNews(s, '리그', `${t.win}, ${t.y} ${d.name} ${d.medal ? '금메달' : '우승'}`, `결승에서 ${josa(t.lose, '을/를')} ${Math.max(last.as, last.bs)}:${josa(String(Math.min(last.as, last.bs)), '으로/로')} 꺾었다. ${mvp ? `MVP는 ${mvp.name}(${mvp.pos}), ${mvp.t}.` : `대한민국은 ${r === '조별리그' ? '조별리그에서 대회를 마쳤다' : `${josa(r, '을/를')} 기록했다`}.`}${rankLine(s)}`, mvp ? { playerId: mvp.pid } : {});
  delete t.lines; delete t.next; delete t.squad; delete t.in;
  // 세이브가 커지지 않게 오래된 대회는 대한민국의 경기와 4강 이후, 상위 선수만 남긴다
  for (const x of s.intl!) if (x.y < s.year - 1) { x.games = x.games.filter((g) => g.r >= 3 || g.a === KR || g.b === KR); x.team = x.team.slice(0, 5); }
}

/** 매일: 대표 발표, 소집, 대회 날짜의 경기를 처리한다. 대표를 발표한 날에는 뽑힌 우리 선수를 돌려준다 */
export function intlDay(s: GameState): { k: CupKey; list: Player[] } | undefined {
  const md = s.date.slice(5);
  for (const d of CUPS) {
    if (!d.on(s.year)) continue;
    if (d.pick === md && !s.intl?.some((x) => x.y === s.year && x.k === d.k)) { const t = pickCup(s, d); if (t) return { k: d.k!, list: nationals(s, t).filter((p) => p.agencyId === 'me') }; }
    const day = d.days.indexOf(md), t0 = s.intl?.find((x) => x.y === s.year && x.k === d.k);
    if (d.k && t0 && !t0.in && !t0.win && addDays(s.date, 2) === `${s.year}-${d.days[0]}`) gather(s, d, t0);
    if (day < 0) continue;
    if (!day) open(s, d);
    const t = s.intl?.find((x) => x.y === s.year && x.k === d.k);
    if (!t || t.win || t.day !== day) return;
    if (day < 3) for (const g of t.groups) for (const [a, b] of FIXTURES[day]) match(s, t, g[a], g[b]);
    else if (day === 3) { const [a, b] = [intlTable(t, 0), intlTable(t, 1)]; match(s, t, a[0].n, b[1].n); match(s, t, b[0].n, a[1].n); }
    else {
      const semi = t.games.filter((g) => g.r === 3), [x, y] = semi.map((g) => (g.as > g.bs ? g.a : g.b)), [p, q] = semi.map((g) => (g.as > g.bs ? g.b : g.a));
      if (d.medal) match(s, t, p, q, 5);
      match(s, t, x, y); finish(s, t); return;
    }
    t.day++; t.next = `${s.year}-${d.days[t.day]}`;
    return;
  }
}
