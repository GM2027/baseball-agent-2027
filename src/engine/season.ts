/** 일정, 1·2군 운영, 성장, 포스트시즌 */
import { hurtNudge } from './market';
import type { BatRatings, GameResult, GameState, PitLine, PitRatings, Player, PostSeries, Position } from './types';
import { FIRST_SQUAD } from './data/config';
import { RULES, TEAMS, teamName, teamShort } from './data/teams';
import { clubAt } from './data/farm';
import { addDays, addNews, addTrust, ageOf, chance, clamp, fmtShort, gauss, hash01, isPitcher, josa, range, shuffle, weekday, diffDays } from './util';
import { emptyBat, emptyPit } from './stats';
import { calcOvr, faLeft, faNeed, perfOvr } from './value';
import { endFutures, playFutures } from './futures';
import { at, canPlay, groupOf, leagueMid, playGame, quickBat, quickPit, rollInjury, swingOf, usage } from './sim';
import { ENV } from './data/env';

/* ---------- 정규시즌 일정: 팀당 144경기, 상대별 16경기 ---------- */
/** 경기 수는 27경기 단위로 바꿀 수 있다. 상대마다 같은 수로 만난다 */
export const GAME_COUNTS = [90, 117, 144];
/** 올해 일정에서 센 팀당 경기 수 */
export const gamesOf = (s: GameState) => (s.schedule.length ? Math.round(s.schedule.length / 5) : 144);
export function makeSchedule(s: GameState, year: number): GameResult[] {
  const ids = shuffle(s, TEAMS.map((t) => t.id));
  const rounds: [string, string][][] = [];
  for (let r = 0; r < 9; r++) {
    const arr = [ids[0], ...ids.slice(1).map((_, i) => ids[1 + ((i + r) % 9)])];
    rounds.push([0, 1, 2, 3, 4].map((i) => [arr[i], arr[9 - i]]));
  }
  const homeFirst = (a: string, b: string) => (ids.indexOf(a) + ids.indexOf(b)) % 2 === (a < b ? 0 : 1);
  let d = `${year}-03-24`;
  while (weekday(d) !== 2) d = addDays(d, 1);
  const out: GameResult[] = [];
  const put = (day: string, r: number, flip: boolean) => {
    for (const [a, b] of rounds[r]) {
      const aHome = homeFirst(a, b) !== flip;
      out.push({ d: day, h: aHome ? a : b, a: aHome ? b : a, hs: 0, as: 0, done: false });
    }
  };
  let rest = false;
  for (let k = 0; k < (RULES.games - 9) / 3; k++) {
    // 7월 둘째 주말은 올스타 휴식기
    if (!rest && d >= `${year}-07-09` && weekday(d) === 5) { d = addDays(d, 4); rest = true; }
    for (let g = 0; g < 3; g++) put(addDays(d, g), k % 9, Math.floor(k / 9) % 2 === 1);
    d = addDays(d, weekday(d) === 2 ? 3 : 4);
  }
  while (weekday(d) !== 2) d = addDays(d, 1);
  // 잔여 9경기는 화·목·토에 편성
  for (let k = 0; k < 9; k++) { put(d, k, true); d = addDays(d, weekday(d) === 6 ? 3 : 2); }
  return out;
}
export const openingDay = (s: GameState) => s.schedule[0]?.d ?? `${s.year}-03-30`;
export const closingDay = (s: GameState) => s.schedule[s.schedule.length - 1]?.d ?? `${s.year}-09-28`;

/** 한 시즌으로 인정받는 1군 등록일 수. 144경기 기준 145일을 올해 경기 수에 맞춘다 */
export const serviceDays = (s: GameState) => Math.round((145 * gamesOf(s)) / 144);
/** 한 시즌이 되지 않은 등록일을 모은다. 기준(need일)이 차면 1시즌으로 바꾸고 남은 날은 계속 쌓는다. 늘어난 시즌 수를 돌려준다 */
export function bankDays(s: GameState, p: Player, days: number): number {
  if (p.nationality !== '대한민국' || days <= 0) return 0;
  const need = serviceDays(s), sum = (p.faDays ?? 0) + days, n = Math.floor(sum / need);
  p.service += n; p.faService += n;
  if (sum - n * need) p.faDays = sum - n * need; else delete p.faDays;
  return n;
}
/** 시즌 결산: 기준을 채운 해는 1시즌, 못 채운 해의 등록일은 다음으로 이어진다 */
export function closeReg(s: GameState, p: Player) {
  if (p.regDays >= serviceDays(s)) { p.service++; p.faService++; } else bankDays(s, p, p.regDays);
}
/**
 * FA 자격까지의 1군 등록일. 시즌 결산과 같은 규정으로 센다. 한 해에는 need일까지만 인정하고, 못 채운 해의 날은 bank에 모여 이어진다.
 * now는 올해 등록일, more는 1시즌이 되기까지 올해 더 채울 날, rest는 정규시즌에 남은 날, days/total은 FA까지 채운 날과 필요한 날, left는 남은 날
 */
export function regOf(s: GameState, p: Player) {
  const need = serviceDays(s), seasons = faLeft(p), all = faNeed(p), now = p.regDays, bank = p.faDays ?? 0, end = closingDay(s), from = s.date < openingDay(s) ? openingDay(s) : s.date;
  const rest = Math.max(0, diffDays(from, end)), more = Math.max(0, need - now - bank), got = seasons ? Math.min(seasons * need, bank + Math.min(now, need)) : 0, over = s.date.slice(5) >= '11-01';
  return { need, now, bank, more, rest: over ? 0 : rest, seasons, all, total: all * need, days: (all - seasons) * need + got, left: seasons * need - got, /** 올해 1시즌 인정: 채움, 아직 가능, 다음 시즌으로 이어짐, 시즌이 끝나 새로 셈 */ st: over ? 'off' as const : more === 0 ? 'full' as const : more <= rest ? 'open' as const : 'miss' as const };
}

/* ---------- 엔트리 ---------- */
export function setSquad(s: GameState, teamId: string, announce: boolean) {
  const all = Object.values(s.players).filter((p) => p.teamId === teamId && p.status === '프로');
  // 육성선수는 정식 전환 전까지 1군에 등록할 수 없다
  const ok = all.filter((p) => canPlay(s, p) && !p.contract?.trainee);
  const score = new Map(ok.map((p) => [p.id, usage(s, p) + (p.squad === '1군' ? 1.5 : 0) + (ageOf(s, p) <= 23 && p.pot >= 75 ? 1.5 : 0) + (p.nationality !== '대한민국' ? 6 : 0)]));
  const by = (a: Player, b: Player) => score.get(b.id)! - score.get(a.id)!;
  const chosen = new Set<string>();
  const take = (list: Player[], n: number) => list.filter((p) => !chosen.has(p.id)).sort(by).slice(0, n).forEach((p) => chosen.add(p.id));
  take(ok.filter((p) => p.pos === 'SP'), FIRST_SQUAD.SP);
  take(ok.filter((p) => p.pos === 'RP'), FIRST_SQUAD.RP);
  take(ok.filter((p) => p.pos === 'C'), FIRST_SQUAD.C);
  for (const pos of ['1B', '2B', '3B', 'SS'] as Position[]) take(ok.filter((p) => p.pos === pos), 1);
  take(ok.filter((p) => groupOf(p.pos) === 'IF'), FIRST_SQUAD.IF - 4);
  for (const pos of ['LF', 'CF', 'RF'] as Position[]) take(ok.filter((p) => p.pos === pos), 1);
  take(ok.filter((p) => groupOf(p.pos) === 'OF'), FIRST_SQUAD.OF - 3);
  for (const p of all) {
    if (p.called && p.called >= s.date) continue; // 대표팀에 간 선수는 1군 등록을 유지한다
    const next = chosen.has(p.id) ? '1군' : '2군';
    if (next === p.squad) continue;
    p.squad = next;
    if (p.agencyId !== 'me') continue;
    if (next === '1군') {
      addTrust(p, 1);
      if (announce) addNews(s, '선수', `${p.name}, 1군 승격`, `${josa(teamName(teamId), '이/가')} ${josa(p.name, '을/를')} 1군 엔트리에 등록했다.`, { playerId: p.id, teamId });
    } else if (announce && !p.injury) {
      addTrust(p, -1);
      addNews(s, '선수', `${p.name}, 2군행`, `${josa(teamName(teamId), '이/가')} ${josa(p.name, '을/를')} 1군 엔트리에서 말소했다.`, { playerId: p.id, teamId });
    }
  }
}

export function injure(s: GameState, p: Player) {
  if (p.injury) return;
  const { name, days } = rollInjury(s, p);
  p.injury = { name, until: addDays(s.date, days) };
  p.injuries.unshift({ name, from: s.date, days });
  hurtNudge(s, p, days);
  if (p.injuries.length > 12) p.injuries.length = 12;
  if (p.agencyId === 'me' || (p.ovr >= 76 && (p.status !== '해외' || p.nationality === '대한민국'))) {
    addNews(s, '부상', `${p.name}, ${josa(name, '으로/로')} 이탈`, `${teamName(clubAt(p))} 소속 ${p.pos}. 예상 결장 기간은 ${days}일이다.`, { playerId: p.id, teamId: p.teamId ?? undefined });
  }
}
export function recover(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (!p.injury || p.injury.until > s.date) continue;
    const care = p.injuries[0]?.care, long = (p.injuries[0]?.days ?? 0) >= 150;
    if (long) {
      const r = p.ratings as unknown as Record<string, number>;
      const k = isPitcher(p) ? 'velocity' : 'speed';
      const was = p.ovr;
      r[k] = clamp(r[k] - range(s, 1, 4) * (care === 'rest' ? 0.5 : care === 'rush' ? 1.4 : 1), 20, 99);
      refreshOvr(s, p);
      // 큰 부상으로 잃은 만큼은 한 해의 성장 폭으로 메워지지 않는다
      if (p.yr) p.yr.v += p.ovr - was;
    }
    p.injury = null;
    // 오래 쉬고 돌아오면 감각을 되찾는 데 몇 주가 걸린다
    if ((p.injuries[0]?.days ?? 0) >= 30) p.form = Math.min(p.form, -3);
    if (care === 'rush' && chance(s, 0.25)) {
      const days = Math.round(range(s, 20, 45)), name = `${p.injuries[0].name.replace(/ 재발$/, '')} 재발`;
      p.injury = { name, until: addDays(s.date, days) }; p.injuries.unshift({ name, from: s.date, days, care: 'rest' });
      if (p.injuries.length > 12) p.injuries.length = 12;
      if (p.agencyId === 'me') addNews(s, '부상', `${p.name}, 서두른 복귀 끝에 부상 재발`, `예상 결장 기간은 ${days}일이다.`, { playerId: p.id });
      continue;
    }
    if (p.agencyId === 'me') addNews(s, '부상', `${p.name}, 부상 회복`, '훈련과 경기 출전이 가능한 상태로 돌아왔다.', { playerId: p.id });
  }
}

/* ---------- 하루 경기 ---------- */
export function playDay(s: GameState) {
  const today = s.schedule.filter((g) => g.d === s.date && !g.done);
  const open = s.date >= openingDay(s) && s.date <= closingDay(s);
  if (open) for (const p of Object.values(s.players)) if (p.status === '프로' && p.squad === '1군') p.regDays++;
  if (today.length) {
    const pros = Object.values(s.players).filter((p) => p.status === '프로');
    const hurt = new Set<string>(), mid = leagueMid(s, pros);
    for (const g of today) {
      const r = playGame(s, g, pros, 'cur', mid);
      for (const p of r.injured) { injure(s, p); if (p.teamId) hurt.add(p.teamId); }
      const h = s.teams[g.h], a = s.teams[g.a];
      h.rs += r.hs; h.ra += r.as; a.rs += r.as; a.ra += r.hs;
      const res = (t: typeof h, d: number) => {
        if (d > 0) { t.w++; t.streak = t.streak > 0 ? t.streak + 1 : 1; } else if (d < 0) { t.l++; t.streak = t.streak < 0 ? t.streak - 1 : -1; } else t.t++;
      };
      res(h, r.hs - r.as); res(a, r.as - r.hs);
    }
    hurt.forEach((t) => setSquad(s, t, true));
  }
  if (open && weekday(s.date) !== 1) minorDay(s);
  if (open) playFutures(s, openingDay(s));
}

/** 2군 투수의 승패와 세이브. 정해진 값으로 계산해 다른 결과(부상, 성장)의 난수에는 영향을 주지 않는다 */
function decide(s: GameState, p: Player, l: PitLine, er: number) {
  const x = hash01(`${s.id}2군${p.id}${s.date}`);
  if (p.pos === 'SP') { const win = er <= 1 ? 0.5 : er <= 3 ? 0.32 : 0.08, loss = er <= 1 ? 0.12 : er <= 3 ? 0.32 : 0.65; if (x < win) l.w++; else if (x < win + loss) l.l++; }
  else if (!er) { if (x < 0.14) l.sv++; else if (x < 0.4) l.hld++; else if (x < 0.46) l.w++; } else if (x < 0.22) l.l++;
}
/** 퓨처스리그의 환경과 상대 수준 */
const FUT = at(ENV.FUT, 52);
function minorDay(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.squad !== '2군' || (!canPlay(s, p) && !(p.duty?.sm && p.duty.until && !p.injury))) continue;
    if (p.pos === 'SP') {
      if (!p.lastPitch || diffDays(p.lastPitch, s.date) >= 6) { const l = (p.minorPit ??= emptyPit()), er = l.er; quickPit(s, p.ratings as PitRatings, p.form, 15, 1, 1, FUT, l, swingOf(p, s.year)); decide(s, p, l, l.er - er); p.lastPitch = s.date; }
    } else if (p.pos === 'RP') {
      if (chance(s, 0.28)) { const l = (p.minorPit ??= emptyPit()), er = l.er; quickPit(s, p.ratings as PitRatings, p.form, 3, 1, 0, FUT, l, swingOf(p, s.year)); decide(s, p, l, l.er - er); }
    } else if (chance(s, 0.55)) quickBat(s, p.ratings as BatRatings, p.form, 4, 1, FUT, (p.minorBat ??= emptyBat()), swingOf(p, s.year));
  }
}

export function weeklyForm(s: GameState) {
  for (const p of Object.values(s.players)) if (p.status === '프로') p.form = Math.round(clamp(p.form * 0.7 + gauss(s, 0, 1.3), -5, 5) * 10) / 10;
}

/* ---------- 성장과 노쇠화 ---------- */
export function refreshOvr(s: GameState, p: Player) {
  p.ovr = Math.round(calcOvr(p.pos, p.ratings));
  if (p.pot < p.ovr || ageOf(s, p) >= 31) p.pot = p.ovr;
}
/** 한 해(2~10월)에 바뀌는 OVR의 최소와 최대: [이 나이까지, 최소, 최대] */
export const GROW: [number, number, number][] = [[21, 2, 5], [24, 1, 4], [27, 0, 3], [30, -1, 2], [33, -2, 1], [99, -4, 0]];
/** 크게 성장하는 해. 30세까지 해마다 선수의 3% */
export const LEAP = { odds: 0.03, age: 30, lo: 6, hi: 7, top: 88 };
/** 잠재력에 따른 성장 폭의 차이: [최소에 더할 값, 최대에 더할 값] */
export const FAST = { pot: 78, gap: 10, add: [1, 2] as const, big: 16, top: [2, 2] as const, pace: 1.25 }, SLOW = { gap: 4, add: [-1, -1] as const };
export function growRange(p: Player, year: number): { lo: number; hi: number } {
  const age = year - p.birthYear;
  if (age <= LEAP.age && p.ovr <= LEAP.top && hash01(`${p.id}${p.name}${year}leap`) < LEAP.odds) return { lo: LEAP.lo, hi: LEAP.hi };
  const [, lo, hi] = GROW.find(([a]) => age <= a)!, gap = p.pot - p.ovr;
  if (age > 30) return { lo, hi };
  // 잠재력이 높고 많이 남은 선수는 더 빠르게, 잠재력에 거의 닿은 선수는 더 느리게 자란다. 한 해 5를 넘지 않는다
  const [a, b] = p.pot >= FAST.pot && gap >= FAST.gap ? (gap >= FAST.big ? FAST.top : FAST.add) : gap <= SLOW.gap ? SLOW.add : [0, 0];
  return { lo: lo + a, hi: Math.min(5, hi + b) };
}
/** 28세부터는 자라는 힘보다 떨어지는 힘이 커진다. 해마다 몸 상태가 달라 반등하는 해도 있다(한 해에 바뀌는 OVR) */
function ageing(p: Player, year: number, age: number) {
  if (age < 28) return 0;
  const luck = (hash01(`${p.id}${p.name}${year}body`) + hash01(`${p.id}${p.name}${year}care`) - 1) * 2.4;
  const drop = age <= 30 ? 0.7 : age <= 33 ? 0.1 + (age - 30) * 0.3 : 1.5 + (age - 33) * 0.35;
  return luck - drop * (p.growth === '조숙' ? 1.25 : p.growth === '대기만성' ? 0.75 : 1);
}
const idle = (p: Player) => !!p.duty?.until && !p.duty.sm;
/** 한 해의 성장을 정한 폭 안에 맞춘다. OVR은 능력치의 가중 평균이라 모든 능력치를 같은 만큼 옮긴다 */
function yearlyRange(s: GameState, p: Player, r: Record<string, number>, age: number, month: number) {
  // 현역으로 복무하는 해에는 훈련을 할 수 없어 거의 자라지 않는다. 상무에서는 2군과 같이 자란다
  if (p.yr?.y !== s.year) p.yr = { y: s.year, v: p.ovr, ...(idle(p) ? { lo: -2, hi: 1 } : growRange(p, s.year)) };
  // 이전 버전에서 시작한 해는 그때의 폭으로 마친다
  const lo = p.yr.lo ?? (age <= 30 ? 1 : -99), hi = p.yr.hi ?? 5;
  const move = (to: number, up: boolean) => {
    // 20이나 99에 걸린 능력치가 있으면 한 번에 닿지 않으므로 되풀이한다
    for (let i = 0; i < 6; i++) {
      const gap = to - calcOvr(p.pos, p.ratings);
      if (up ? gap <= 0.005 : gap >= -0.005) return;
      for (const k of Object.keys(r)) if (k !== 'speed') r[k] = Math.round(clamp(r[k] + gap, 20, 99) * 100) / 100;
    }
  };
  move(p.yr.v + hi, false);
  move(Math.min(97, p.yr.v + (lo > 0 ? (lo * (month - 1)) / 9 : lo)), true);
}
/** 훈련은 구단이 맡는다. 나이, 잠재력, 출전 기회, 부상, 성적에 따라 매달 능력치가 변한다. */
export function monthlyGrowth(s: GameState) {
  const month = Number(s.date.slice(5, 7));
  for (const p of Object.values(s.players)) {
    if (p.status === '은퇴') continue;
    const age = ageOf(s, p);
    const perf = perfOvr(p);
    // 성적이 능력치보다 좋으면 1보다 크다. 표본이 적으면 1에 가깝다
    const play = perf ? clamp(1 + (perf.v - p.ovr) * 0.015 * perf.w, 0.85, 1.2) : 1;
    let delta = 0;
    if (age <= 30) {
      const g = p.growth === '조숙' ? (age <= 22 ? 1.3 : 0.6) : p.growth === '대기만성' ? (age <= 22 ? 0.6 : 1.35) : 1;
      // 어린 선수는 2군에서도 자라지만, 24세부터는 1군 경험이 필요하다
      const chanceF = p.status !== '프로' ? 1 : p.squad === '1군' ? 1.1 : age <= 23 ? 1 : 0.8;
      delta = Math.max(0, p.pot - p.ovr) * 0.024 * (p.pot >= FAST.pot && p.pot - p.ovr >= FAST.gap ? FAST.pace : 1) * p.dev * g * (p.injury ? 0.3 : 1) * (idle(p) ? 0.1 : 1) * chanceF * play * (p.personality === '성실' ? 1.1 : 1) * (1 + ((s.teams[p.teamId!]?.grow ?? 50) - 50) * 0.004) * range(s, 0.3, 1.7);
    }
    if (age >= 28) { const a = ageing(p, s.year, age) / 9; delta += (a < 0 ? a * (p.injury ? 1.2 : 1) * (2 - play) : a * play) * range(s, 0, 2); }
    const r = p.ratings as unknown as Record<string, number>;
    for (const k of Object.keys(r)) {
      const phys = k === 'speed' || k === 'velocity' || k === 'stamina';
      // 주력은 타고난 것이라 훈련으로 거의 늘지 않는다. 그만큼 다른 능력이 더 자라 OVR의 성장 폭은 같다
      const d = delta * (delta < 0 ? (phys ? 1.5 : 0.85) : k === 'speed' ? 0.15 : 'speed' in r ? 1.08 : 1);
      r[k] = Math.round(clamp(r[k] + d + gauss(s, 0, 0.12), 20, 99) * 100) / 100;
    }
    yearlyRange(s, p, r, age, month);
    const before = p.ovr;
    refreshOvr(s, p);
    if (p.agencyId === 'me' && p.ovr >= before + 2) addNews(s, '선수', `${p.name}, 눈에 띄는 성장`, `능력치가 ${before}에서 ${p.ovr}(으)로 올랐다.`, { playerId: p.id });
  }
}

/** 성장의 전환점. 해마다 22~28세의 일부는 뒤늦게 눈을 뜨고 일부는 정체된다. 성적이 좋으면 눈을 뜰 확률이 높다. */
export function turnPoint(s: GameState, p: Player) {
  const age = ageOf(s, p);
  if (age < 22 || age > 28 || p.status === '은퇴') return;
  const perf = perfOvr(p), up = 0.04 + (perf ? clamp((perf.v - p.ovr) * 0.004, -0.02, 0.04) * perf.w : 0);
  if (chance(s, up)) { p.dev = Math.min(1.8, Math.round((p.dev + 0.5) * 100) / 100); p.pot = Math.min(95, p.pot + Math.round(range(s, 2, 6))); }
  else if (chance(s, 0.06)) p.dev = Math.max(0.2, Math.round(p.dev * 55) / 100);
}
/** 새해의 잠재력 변화. 23세 이하는 부진해도 1년에 1까지만 떨어진다. */
export function shiftPotential(s: GameState, p: Player) {
  const age = ageOf(s, p);
  if (age > 25 || p.status === '은퇴') return;
  const perf = perfOvr(p);
  const d = gauss(s, -0.35, 1.4) + (perf ? clamp((perf.v - p.ovr) * 0.12, -1, 1.5) * perf.w : 0);
  p.pot = Math.round(clamp(p.pot + clamp(d, age <= 23 ? -1 : -2, 3), p.ovr, 97));
}

/* ---------- 순위와 포스트시즌 ---------- */
export const pct = (t: { w: number; l: number }) => (t.w + t.l ? t.w / (t.w + t.l) : 0);
export function standings(s: GameState) {
  const list = Object.values(s.teams).sort((a, b) => pct(b) - pct(a) || b.rs - b.ra - (a.rs - a.ra) || (a.id < b.id ? -1 : 1));
  const top = list[0];
  return list.map((t, i) => ({ ...t, rank: i + 1, pct: pct(t), gb: (top.w - t.w + (t.l - top.l)) / 2 }));
}

const ROUND = [
  { name: '와일드카드 결정전', needHi: 1, needLo: 2 },
  { name: '준플레이오프', needHi: 3, needLo: 3 },
  { name: '플레이오프', needHi: 3, needLo: 3 },
  { name: '챔피언십 시리즈', needHi: 4, needLo: 4 },
];
export function startPostseason(s: GameState) {
  endFutures(s);
  const seeds = standings(s).slice(0, 5).map((t) => t.id);
  s.post = { seeds, series: [], next: addDays(s.date, 3) };
  addSeries(s, 0, seeds[3], seeds[4]);
  addNews(s, '리그', `정규시즌 종료, ${teamName(seeds[0])} 1위`, `포스트시즌 진출 팀은 ${seeds.map(teamShort).join(', ')}이다. 와일드카드 결정전은 ${fmtShort(s.post.next)}에 시작한다.`, { teamId: seeds[0] });
}
function addSeries(s: GameState, round: number, hi: string, lo: string) {
  s.post!.series.push({ round, ...ROUND[round], hi, lo, hiW: 0, loW: 0, games: [] });
}
/** 포스트시즌 하루 진행. 챔피언이 결정되면 true */
export function playPost(s: GameState): boolean {
  const ps = s.post;
  if (!ps || ps.champion || s.date < ps.next) return false;
  const sr: PostSeries = ps.series[ps.series.length - 1];
  const n = sr.games.length;
  // 상위 시드 홈: 1·2차전과 5·7차전
  const hiHome = sr.round === 0 || n < 2 || n >= 4 && n !== 5;
  const g: GameResult = { d: s.date, h: hiHome ? sr.hi : sr.lo, a: hiHome ? sr.lo : sr.hi, hs: 0, as: 0, done: false };
  const r = playGame(s, g, Object.values(s.players).filter((p) => p.status === '프로'), 'ps');
  for (const p of r.injured) { injure(s, p); if (p.teamId) setSquad(s, p.teamId, true); }
  sr.games.push(g);
  if (r.hs === r.as) { if (sr.round === 0) sr.hiW++; } else if ((r.hs > r.as) === hiHome) sr.hiW++; else sr.loW++;
  ps.next = addDays(s.date, n === 1 || n === 3 ? 2 : 1);
  if (sr.hiW < sr.needHi && sr.loW < sr.needLo) return false;
  sr.winner = sr.hiW >= sr.needHi ? sr.hi : sr.lo;
  const loser = sr.winner === sr.hi ? sr.lo : sr.hi;
  if (sr.round === 3) {
    ps.champion = sr.winner;
    addNews(s, '리그', `${teamName(sr.winner)}, ${s.year}시즌 우승`, `${josa(teamName(loser), '을/를')} 시리즈 전적 ${Math.max(sr.hiW, sr.loW)}승 ${Math.min(sr.hiW, sr.loW)}패로 꺾고 정상에 올랐다.`, { teamId: sr.winner });
    return true;
  }
  addNews(s, '리그', `${teamName(sr.winner)}, ${sr.name} 통과`, `${josa(teamName(loser), '을/를')} 꺾고 ${ROUND[sr.round + 1].name}에 진출했다.`, { teamId: sr.winner });
  addSeries(s, sr.round + 1, ps.seeds[2 - sr.round], sr.winner);
  ps.next = addDays(s.date, 3);
  return false;
}
