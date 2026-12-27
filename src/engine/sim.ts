/**
 * 타석 단위 경기 시뮬레이션. 모든 기록은 여기서 한 번만 누적된다.
 * 타석 결과는 리그 환경(data/env.ts)을 바탕으로, 리그 평균과 견준 타자와 투수의 항목별 능력 차이로 정한다.
 */
import type { BatLine, BatRatings, GameResult, GameState, PitLine, PitRatings, Player, Position } from './types';
import { onDuty, chance, clamp, diffDays, hash01, isPitcher, rnd, range } from './util';
import { emptyBat, emptyPit, ip } from './stats';
import { ENV, type Env } from './data/env';
import type { LeagueId } from './data/overseas';

/** 밸런스 설정값: 투구 수 한계, 하루에 풀리는 피로, 능력치 10이 성적에 주는 무게 */
export const SIM = { spLimit: 84, spRecover: 24, rpRecover: 11, rpBusy: 17, closerBusy: 20, swing: 1.8 };

/** 리그 평균 능력. 성적은 언제나 함께 뛰는 선수들과 견준 결과다 */
export interface Mid { con: number; pow: number; eye: number; spd: number; def: number; velo: number; brk: number; ctl: number }
export const midAt = (v: number): Mid => ({ con: v, pow: v, eye: v, spd: 57 + (v - 60) * 0.25, def: v, velo: v, brk: v, ctl: v });

/**
 * 시즌마다 달라지는 몸 상태와 감각. 능력치와 성적이 늘 같이 가지 않는 까닭이다.
 * 드물게 크게 터지거나 가라앉는 해가 있고, 한창 자라는 나이와 노장에게 더 흔하다. 선수와 연도로 정해지는 값이라 능력치와 잠재력을 바꾸지 않는다.
 */
export interface Swing { con: number; pow: number; eye: number; velo: number; brk: number; ctl: number }
const NONE: Swing = { con: 0, pow: 0, eye: 0, velo: 0, brk: 0, ctl: 0 };
const memo = new Map<string, Swing>();
export function swingOf(p: { id: string; name: string; birthYear: number }, year: number): Swing {
  const key = `${p.id}${p.name}${year}`, old = memo.get(key);
  if (old) return old;
  const n = (k: string) => Math.sqrt(-2 * Math.log(Math.max(1e-9, hash01(key + k + '1')))) * Math.cos(2 * Math.PI * hash01(key + k + '2'));
  const age = year - p.birthYear, edge = age <= 26 || age >= 34 ? 0.045 : 0.028, u = hash01(key + 'tail');
  const all = n('all') * SIM.swing + (u < edge ? 6 : u > 1 - edge * 0.85 ? -6 : 0), part = (k: string, w: number) => clamp(all * w + n(k) * 1.4, -15, 15);
  const v: Swing = { con: part('con', 1), pow: part('pow', 0.9), eye: part('eye', 0.6), velo: part('velo', 0.5), brk: part('brk', 1), ctl: part('ctl', 0.9) };
  if (memo.size > 6000) memo.clear();
  memo.set(key, v);
  return v;
}

/** 리그 평균과 견준 타자와 투수. 1이 능력치 10점 차이 */
interface BatSide { con: number; pow: number; eye: number; spd: number }
interface PitSide { velo: number; brk: number; ctl: number }
const batSide = (b: BatRatings, form: number, w: Swing, m: Mid): BatSide => ({ con: (b.contact + form * 0.6 + w.con - m.con) / 10, pow: (b.power + form * 0.6 + w.pow - m.pow) / 10, eye: (b.eye + form * 0.4 + w.eye - m.eye) / 10, spd: (b.speed - m.spd) / 10 });
const pitSide = (r: PitRatings, form: number, w: Swing, m: Mid): PitSide => ({ velo: (r.velocity + form * 0.4 + w.velo - m.velo) / 10, brk: (r.breaking + form * 0.6 + w.brk - m.brk) / 10, ctl: (r.control * 0.8 + r.mental * 0.2 + form * 0.6 + w.ctl - m.ctl) / 10 });

export interface PaOdds { bb: number; hbp: number; so: number; hr: number; h1: number; h2: number; h3: number }
/** tired는 지친 정도. 0이면 멀쩡하고 1이면 능력치 10점만큼 나빠진다. def는 상대 수비 */
export function paOdds(b: BatSide, q: PitSide, tired: number, def: number, e: Env): PaOdds {
  const k = q.velo * 0.55 + q.brk * 0.45 - tired, hard = q.brk * 0.55 + q.velo * 0.45 - tired, ctl = q.ctl - tired;
  const so = clamp(e.so * Math.exp(-0.2 * b.con + 0.15 * b.pow - 0.03 * b.eye + 0.21 * k), 0.04, 0.45);
  const bb = clamp(e.bb * Math.exp(0.22 * b.eye + 0.07 * b.pow - 0.24 * ctl), 0.015, 0.24);
  const hbp = clamp(e.hbp * Math.exp(-0.15 * ctl), 0.002, 0.05);
  const hr = clamp(e.hr * Math.exp(0.37 * b.pow + 0.04 * b.con - 0.15 * hard - 0.07 * ctl), 0.0008, 0.095);
  const play = Math.max(0.2, 1 - so - bb - hbp - hr);
  const hits = play * clamp(e.hip + 0.013 * b.con + 0.003 * b.pow + 0.005 * b.spd - 0.008 * hard - 0.003 * ctl - 0.007 * def, 0.2, 0.42);
  const s3 = clamp(e.s3 * Math.exp(0.45 * b.spd), 0.002, 0.09), s2 = clamp(e.s2 * (1 + 0.13 * b.pow + 0.03 * b.spd), 0.08, 0.34);
  return { so, bb, hbp, hr, h2: hits * s2, h3: hits * s3, h1: hits * (1 - s2 - s3) };
}
/** 1루에 있을 때 뛸 확률과 성공률 */
const stealTry = (spd: number, e: Env) => clamp(0.068 * (e.sb / 0.63) * Math.exp((spd - 62) / 9.5), 0.001, 0.3);
const stealOk = (spd: number) => clamp(0.68 + (spd - 62) * 0.007, 0.42, 0.88);

/** 1군 선수들의 평균 능력. 주전에 큰 무게를 둔다 */
export function leagueMid(s: GameState, roster: Player[]): Mid {
  const by = new Map<string, Player[]>(), sum: Mid = { con: 0, pow: 0, eye: 0, spd: 0, def: 0, velo: 0, brk: 0, ctl: 0 };
  for (const p of roster) if (p.squad === '1군' && p.teamId && canPlay(s, p)) { const l = by.get(p.teamId); if (l) l.push(p); else by.set(p.teamId, [p]); }
  let bw = 0, pw = 0;
  for (const l of by.values()) {
    l.sort((a, b) => b.ovr - a.ovr); let n = 0, sp = 0;
    for (const p of l) {
      if (isPitcher(p)) { const r = p.ratings as PitRatings, w = p.pos === 'SP' ? (sp++ < 5 ? 1 : 0.2) : 0.45; pw += w; sum.velo += r.velocity * w; sum.brk += r.breaking * w; sum.ctl += (r.control * 0.8 + r.mental * 0.2) * w; }
      else { const r = p.ratings as BatRatings, w = n++ < 9 ? 1 : 0.2; bw += w; sum.con += r.contact * w; sum.pow += r.power * w; sum.eye += r.eye * w; sum.spd += r.speed * w; sum.def += r.defense * w; }
    }
  }
  if (!bw || !pw) return midAt(63);
  for (const k of ['con', 'pow', 'eye', 'spd', 'def'] as const) sum[k] /= bw;
  for (const k of ['velo', 'brk', 'ctl'] as const) sum[k] /= pw;
  return sum;
}
/** 올해 국내 1군의 환경. 공인구와 날씨에 따라 해마다 조금 다르다 */
export function homeEnv(s: { id: string; year: number }): Env {
  // 게임 번호의 앞 아홉 자리는 만든 시각이라 빼고 시드만 쓴다. 같은 시드는 같은 결과가 나온다
  const id = s.id.slice(9), u = (k: string) => hash01(`${id}${s.year}${k}`) + hash01(`${id}${s.year}${k}b`) - 1, e = ENV.KBO;
  // 실력 차이가 큰 대결이 섞이면 평균이 조금 올라가므로 그만큼 낮춰 실제 평균에 맞춘다
  return { ...e, hr: e.hr * 0.945 * (1 + u('ball') * 0.2), hip: e.hip + 0.005 + u('air') * 0.01, so: e.so * 0.975 * (1 + u('zone') * 0.07), bb: e.bb * 0.93 * (1 - u('zone') * 0.09) };
}

/* ---------- 라인업 ---------- */
const FIELD: Position[] = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B'];
const GROUP: Record<string, Position[]> = { C: ['C'], IF: ['1B', '2B', '3B', 'SS'], OF: ['LF', 'CF', 'RF'] };
export const groupOf = (pos: Position) => (GROUP.C.includes(pos) ? 'C' : GROUP.IF.includes(pos) ? 'IF' : GROUP.OF.includes(pos) ? 'OF' : pos);

export const canPlay = (s: { date: string; year: number }, p: Player) =>
  p.status === '프로' && !p.injury && !(p.called && p.called >= s.date) && !(p.duty && onDuty(s, p)) && !!p.contract && p.contract.startYear <= s.year && p.contract.endYear >= s.year;

/** 올해 1군 성적이 기용에 주는 영향. 표본이 쌓일수록 커지고 3을 넘지 않는다 */
export function hotCold(p: Player): number {
  if (isPitcher(p)) { const l = p.pit; return l && l.outs >= 45 ? clamp((ENV.KBO.era - (l.er * 27) / l.outs) * 0.9, -3, 3) * clamp(l.outs / 180, 0.3, 1) : 0; }
  const b = p.bat; if (!b || b.pa < 60 || !b.ab) return 0;
  return clamp(((b.h + b.bb + (b.hbp ?? 0)) / b.pa + (b.h + b.d + 2 * b.t + 3 * b.hr) / b.ab - 0.75) * 14, -3, 3) * clamp(b.pa / 250, 0.3, 1);
}
/** 기용 평가: 능력 + 컨디션 + 올해 성적 + 구단 면담으로 얻은 가산 */
export const usage = (s: { date: string }, p: Player) => p.ovr + p.form + hotCold(p) + ((p.favorUntil && p.favorUntil >= s.date) || sureStart(s, p) ? 5 : 0);
/** 계약서에 주전 보장이 있는 시즌인지 */
const sureStart = (s: { date: string }, p: Player) => { const c = p.contract, y = Number(s.date.slice(0, 4)); return !!c?.start && c.startYear <= y && c.start >= y && c.teamId === p.teamId; };
/** 어깨에 남은 피로. 던진 공에서 쉰 날만큼 빠진다 */
/** 어제까지 며칠을 이어서 던졌는지. 사흘을 이어 던진 불펜 투수는 다음 날 쉰다 */
const rowOf = (s: { date: string }, p: Player) => (p.arm && diffDays(p.arm.d, s.date) === 1 ? p.arm.n ?? 1 : 0);
export const armOf = (s: { date: string }, p: Player) => (p.arm ? Math.max(0, p.arm.v - Math.max(0, diffDays(p.arm.d, s.date)) * (p.pos === 'SP' ? SIM.spRecover : SIM.rpRecover)) : 0);

function posFit(p: Player, pos: Position) {
  if (p.pos === pos) return 0;
  if (groupOf(p.pos) === groupOf(pos)) return pos === 'SS' || pos === 'CF' ? -7 : -4;
  return pos === 'C' ? -40 : -16;
}

interface Slot { p: Player; pos: Position | 'DH' }
function buildLineup(s: GameState, bats: Player[]): Slot[] {
  // 휴식: 백업과 차이가 작은 주전일수록 자주 쉰다. 포수는 더 자주 쉰다
  const tire = new Map(bats.map((p) => [p.id, rnd(s) ** 2 * (p.pos === 'C' ? 34 : 26)]));
  const score = new Map(bats.map((p) => [p.id, usage(s, p) - tire.get(p.id)!]));
  const left = new Set(bats);
  const out: Slot[] = [];
  for (const pos of FIELD) {
    let best: Player | null = null, bv = -1e9;
    for (const p of left) {
      const v = score.get(p.id)! + posFit(p, pos);
      if (v > bv) { bv = v; best = p; }
    }
    if (best) { left.delete(best); out.push({ p: best, pos }); }
  }
  const hitScore = (p: Player) => { const r = p.ratings as BatRatings; return r.contact + r.power + r.eye * 0.8; };
  const dh = [...left].sort((a, b) => hitScore(b) - tire.get(b.id)! * 2.8 - hitScore(a) + tire.get(a.id)! * 2.8)[0];
  if (dh) out.push({ p: dh, pos: 'DH' });
  const sorted = out.sort((a, b) => hitScore(b.p) - hitScore(a.p));
  // 가장 좋은 타자를 3-4-2번에 배치
  const order = [3, 2, 4, 1, 0, 5, 6, 7, 8];
  const line: Slot[] = [];
  sorted.forEach((x, i) => { line[order[i] ?? i] = x; });
  return line.filter(Boolean);
}

/** 불펜 투수. rank 0이 마무리, busy는 연투로 쉬어야 하는 날 */
interface Arm { p: Player; rank: number; busy: number }
interface Side {
  id: string; line: Slot[]; idx: number; def: number; runs: number;
  pit: Player; pen: Arm[]; used: PStint[]; cur: PStint; bats: Map<string, BatSide>;
}
/** np는 이 경기에서 던진 공, max는 한계 투구 수, side는 오늘의 구위, tired는 등판 전부터 남은 피로 */
interface PStint { p: Player; outs: number; runs: number; line: PitLine; saveSit: boolean; leadIn: number; start: boolean; np: number; max: number; side: PitSide; tired: number }

const REST_MIN = 5;
function pickStarter(s: GameState, arms: Player[]): Player {
  const sp = arms.filter((p) => p.pos === 'SP').sort((a, b) => usage(s, b) - usage(s, a)).slice(0, 5);
  const rest = (p: Player) => (p.lastPitch ? diffDays(p.lastPitch, s.date) : 99);
  const ready = sp.filter((p) => rest(p) >= REST_MIN);
  const pool = ready.length ? ready : arms.filter((p) => rest(p) >= 2);
  const list = pool.length ? pool : arms;
  return list.reduce((a, b) => (Math.min(rest(b), 7) * 6 + b.ovr > Math.min(rest(a), 7) * 6 + a.ovr ? b : a));
}

function stint(s: GameState, m: Mid, p: Player, start: boolean, lead: number): PStint {
  const r = p.ratings as PitRatings;
  return { p, outs: 0, runs: 0, line: emptyPit(), saveSit: !start && lead > 0 && lead <= 3, leadIn: lead, start, np: 0, max: start ? SIM.spLimit + (r.stamina - 60) * 0.3 + p.form : 24 + (r.stamina - 45) * 0.3, side: pitSide(r, p.form, swingOf(p, s.year), m), tired: armOf(s, p) * 0.012 };
}
function makeSide(s: GameState, teamId: string, roster: Player[], m: Mid): Side | null {
  // 육성선수는 정식 선수가 되기 전까지 1군 경기에 나설 수 없다
  const mine = roster.filter((p) => p.teamId === teamId && canPlay(s, p) && !p.contract?.trainee);
  let bats = mine.filter((p) => p.squad === '1군' && !isPitcher(p));
  let arms = mine.filter((p) => p.squad === '1군' && isPitcher(p));
  if (bats.length < 9) bats = mine.filter((p) => !isPitcher(p));
  if (arms.length < 4) arms = mine.filter(isPitcher);
  if (bats.length < 9 || arms.length < 2) return null;
  const line = buildLineup(s, bats);
  const starter = pickStarter(s, arms);
  // 불펜은 실력 순서가 곧 역할이다: 마무리, 셋업맨, 필승조, 추격조. 맡아 온 역할은 쉽게 바뀌지 않는다
  const tm = s.teams[teamId], played = tm ? tm.w + tm.l + tm.t : 0, trust = (p: Player) => p.ovr + (p.closer === teamId ? 6 : 0) + hotCold(p) + Math.min(4, (p.pit?.sv ?? 0) * 0.4) + Math.min(2, (p.pit?.hld ?? 0) * 0.15);
  const pen = arms.filter((p) => p !== starter && p.pos === 'RP').sort((a, b) => trust(b) - trust(a)).map((p, i) => ({ p, rank: i, busy: (rowOf(s, p) >= 3 ? 60 : 0) + (armOf(s, p) > (i ? SIM.rpBusy : SIM.closerBusy) ? 12 + armOf(s, p) : (p.pit?.g ?? 0) > 8 && p.pit!.g > played * 0.5 ? 20 : 0) }));
  arms.filter((p) => p !== starter && p.pos === 'SP' && (!p.lastPitch || diffDays(p.lastPitch, s.date) >= 4)).forEach((p) => pen.push({ p, rank: 9, busy: 0 }));
  const def = line.filter((x) => x.pos !== 'DH').reduce((n, x) => n + (x.p.ratings as BatRatings).defense, 0) / 8;
  const cur = stint(s, m, starter, true, 0);
  return { id: teamId, line, idx: 0, def: (def - m.def) / 10, runs: 0, pit: starter, pen, used: [cur], cur, bats: new Map(line.map((x) => [x.p.id, batSide(x.p.ratings as BatRatings, x.p.form, swingOf(x.p, s.year), m)])) };
}

function changePitcher(s: GameState, m: Mid, side: Side, lead: number, inning: number) {
  const pen = side.pen; if (!pen.length) return;
  // 이기고 있거나 비긴 접전은 뒤로 갈수록 믿는 투수를, 벌어진 경기는 추격조를 올린다
  const want = inning >= 9 && lead > 0 && lead <= 3 ? 0 : lead >= 0 && lead <= 3 ? (inning >= 8 ? 1 : inning === 7 ? 2 : 3) : lead === -1 || lead === 4 ? 3 : lead < -4 || lead > 6 ? 7 : 5;
  const cost = (a: Arm) => Math.abs(a.rank - want) + a.busy + (a.rank === 0 && want ? 7 : 0) + (a.rank === 9 ? 12 : 0);
  let i = 0; for (let k = 1; k < pen.length; k++) if (cost(pen[k]) < cost(pen[i])) i = k;
  const { p } = pen.splice(i, 1)[0];
  side.cur = stint(s, m, p, false, lead);
  side.pit = p;
  side.used.push(side.cur);
}

type Key = 'cur' | 'ps';
interface Runner { p: Player; by: PStint; unearned: boolean }

const INJURIES: [string, number, number, number][] = [
  // 이름, 최소일, 최대일, 비중
  ['가벼운 근육통', 7, 14, 34], ['햄스트링 부상', 14, 45, 20], ['허리 통증', 10, 30, 14], ['발목 염좌', 14, 40, 12],
  ['어깨 염증', 21, 70, 9], ['팔꿈치 통증', 21, 80, 7], ['손가락 골절', 35, 70, 3], ['십자인대 손상', 150, 240, 0.7], ['팔꿈치 인대 수술', 240, 360, 0.8],
];
export function rollInjury(s: GameState, p: Player): { name: string; days: number } {
  const total = INJURIES.reduce((n, x) => n + x[3], 0);
  let r = rnd(s) * total;
  const hit = INJURIES.find((x) => (r -= x[3]) <= 0) ?? INJURIES[0];
  if (!isPitcher(p) && hit[0] === '팔꿈치 인대 수술') return { name: '햄스트링 부상', days: 30 };
  return { name: hit[0], days: Math.round(range(s, hit[1], hit[2])) };
}

export interface GameOutcome { hs: number; as: number; injured: Player[] }

export function playGame(s: GameState, g: GameResult, roster: Player[], key: Key, mid?: Mid): GameOutcome {
  const m = mid ?? leagueMid(s, roster), e = homeEnv(s);
  const home = makeSide(s, g.h, roster, m);
  const away = makeSide(s, g.a, roster, m);
  if (!home || !away) {
    // 엔트리 미달은 정상 진행에서는 발생하지 않는다. 몰수패 대신 규정상 9:0으로 처리한다.
    g.hs = home ? 9 : 0; g.as = home ? 0 : 9; g.done = true;
    return { hs: g.hs, as: g.as, injured: [] };
  }
  const batLines = new Map<string, BatLine>();
  const lineOf = (p: Player) => { let l = batLines.get(p.id); if (!l) { l = emptyBat(); batLines.set(p.id, l); } return l; };
  for (const side of [home, away]) for (const x of side.line) lineOf(x.p).g = 1;

  let winner: PStint | null = null, loser: PStint | null = null;

  const half = (bat: Side, fld: Side, inning: number, walkoff: boolean) => {
    let outs = 0, slips = 0;
    const bases: (Runner | null)[] = [null, null, null];
    // 이닝 시작 전 투수 교체
    const lead0 = fld.runs - bat.runs;
    const c = fld.cur;
    if (c.start) {
      // 다음 이닝을 마칠 만큼 남았는지 본다. 잘 던지고 있으면 조금 더 맡긴다
      if (c.np + 13 > c.max + (c.runs <= 1 ? 5 : 0) || c.runs >= 5) changePitcher(s, m, fld, lead0, inning);
    } else if (c.outs >= (lead0 < -3 || lead0 > 5 ? 6 : 3) || c.np > (lead0 < -3 || lead0 > 5 ? 26 : 15) || (inning >= 9 && c.outs > 0)) changePitcher(s, m, fld, lead0, inning);

    const score = (r: Runner, batter: Player, rbi: boolean) => {
      const before = bat.runs - fld.runs;
      bat.runs++;
      lineOf(r.p).r++;
      if (rbi) lineOf(batter).rbi++;
      r.by.line.r++; r.by.runs++;
      if (!r.unearned && outs + slips < 3) r.by.line.er++;
      if (before === 0) { winner = bat.cur; loser = r.by; }
      else if (before === -1) { winner = null; loser = null; }
    };
    const over = () => walkoff && bat.runs > fld.runs;

    while (outs < 3 && !over()) {
      const cur = fld.cur;
      const slot = bat.line[bat.idx % bat.line.length];
      const p = slot.p;
      const bl = lineOf(p);
      const pl = cur.line;

      // 도루
      if (bases[0] && !bases[1] && outs < 3) {
        const r = bases[0];
        const sp = (r.p.ratings as BatRatings).speed;
        if (chance(s, stealTry(sp, e))) {
          if (chance(s, stealOk(sp))) { lineOf(r.p).sb++; bases[1] = r; bases[0] = null; }
          else { lineOf(r.p).cs++; bases[0] = null; outs++; cur.outs++; pl.outs++; if (outs >= 3) break; }
        }
      }

      // 폭투와 포일: 주자가 한 베이스씩 나아간다. 타점은 없다
      if ((bases[0] || bases[1] || bases[2]) && chance(s, 0.013)) {
        if (bases[2]) score(bases[2], p, false);
        bases[2] = bases[1]; bases[1] = bases[0]; bases[0] = null;
        if (over()) break;
      }

      // 한계의 70%를 넘기면 공이 무뎌지고, 선발은 같은 타자를 세 번째 만날 때 불리하다
      const tired = cur.tired + Math.max(0, cur.np - cur.max * 0.7) * 0.02 + (cur.start && pl.bf >= 18 ? 0.18 : 0);
      const o = paOdds(bat.bats.get(p.id)!, cur.side, tired, fld.def, e);
      bat.idx++;
      bl.pa++; pl.bf++;
      const me: Runner = { p, by: cur, unearned: false };
      let x = rnd(s);

      cur.np += 3 + (pl.bf % 3 ? 0 : 1);
      const walk = x < o.bb;
      if ((x -= o.bb + o.hbp) < 0) {
        if (walk) { bl.bb++; pl.bb++; cur.np += 2; } else { bl.hbp!++; pl.hbp!++; }
        if (bases[0]) {
          if (bases[1]) { if (bases[2]) score(bases[2], p, true); bases[2] = bases[1]; }
          bases[1] = bases[0];
        }
        bases[0] = me;
      } else if ((x -= o.so) < 0) {
        bl.ab++; bl.so++; pl.so++; outs++; cur.outs++; pl.outs++; cur.np += 2;
      } else if ((x -= o.hr) < 0) {
        bl.ab++; bl.h++; bl.hr++; pl.h++; pl.hr++;
        for (let i = 2; i >= 0; i--) { const r = bases[i]; if (r) score(r, p, true); bases[i] = null; }
        score(me, p, true);
      } else if ((x -= o.h3) < 0) {
        bl.ab++; bl.h++; bl.t++; pl.h++;
        for (let i = 2; i >= 0; i--) { const r = bases[i]; if (r && !over()) score(r, p, true); bases[i] = null; }
        bases[2] = me;
      } else if ((x -= o.h2) < 0) {
        bl.ab++; bl.h++; bl.d++; pl.h++;
        if (bases[2]) { score(bases[2], p, true); bases[2] = null; }
        if (bases[1] && !over()) { score(bases[1], p, true); bases[1] = null; }
        if (bases[0]) { if (!over() && chance(s, 0.46)) score(bases[0], p, true); else bases[2] = bases[0]; bases[0] = null; }
        bases[1] = me;
      } else if ((x -= o.h1) < 0) {
        bl.ab++; bl.h++; pl.h++;
        if (bases[2]) { score(bases[2], p, true); bases[2] = null; }
        if (bases[1]) { if (!over() && chance(s, 0.64)) score(bases[1], p, true); else bases[2] = bases[1]; bases[1] = null; }
        if (bases[0]) { if (!bases[2] && chance(s, 0.3)) bases[2] = bases[0]; else bases[1] = bases[0]; }
        bases[0] = me;
      } else if (chance(s, clamp(0.032 - fld.def * 0.008, 0.01, 0.06))) {
        // 실책 출루: 자책점에서 제외
        bl.ab++;
        me.unearned = true; slips++;
        if (bases[2]) { const r = bases[2]; r.unearned = true; score(r, p, false); }
        bases[2] = bases[1]; bases[1] = bases[0]; bases[0] = me;
      } else {
        outs++; cur.outs++; pl.outs++;
        if (outs < 3 && bases[2] && chance(s, 0.32)) {
          // 희생플라이는 타수에서 제외
          score(bases[2], p, true); bases[2] = null;
        } else {
          bl.ab++;
          if (outs < 3 && bases[0] && chance(s, 0.22)) { outs++; cur.outs++; pl.outs++; bases[0] = null; }
          else if (outs < 3 && bases[1] && !bases[2] && chance(s, 0.3)) { bases[2] = bases[1]; bases[1] = null; }
        }
      }
      // 이닝 중 교체
      const lead = fld.runs - bat.runs;
      if (outs < 3 && !over() && fld.pen.length && (cur.runs >= (cur.start ? 6 : 3) || cur.np > cur.max + (cur.start ? 14 : 8))) changePitcher(s, m, fld, lead, inning);
    }
  };

  for (let inn = 1; inn <= 11; inn++) {
    half(away, home, inn, false);
    if (inn >= 9 && home.runs > away.runs) break;
    half(home, away, inn, inn >= 9);
    if (inn >= 9 && home.runs !== away.runs) break;
  }

  /* 승·패·세이브·홀드 */
  const homeWin = home.runs > away.runs;
  if (home.runs !== away.runs) {
    const win = homeWin ? home : away;
    let w = winner as PStint | null;
    if (!w || (w.start && w.outs < 15)) {
      const rel = win.used.filter((x) => !x.start);
      w = rel.length ? rel.reduce((a, b) => (b.outs - b.runs * 2 > a.outs - a.runs * 2 ? b : a)) : win.used[0];
    }
    w.line.w = 1;
    const lose = homeWin ? away : home;
    (loser as PStint | null ?? lose.used[0]).line.l = 1;
    const last = win.used[win.used.length - 1];
    if (last !== w && !last.start && (last.saveSit || last.outs >= 9)) last.line.sv = 1;
    win.used.forEach((x) => { if (x !== w && x !== last && !x.start && x.saveSit && x.runs < x.leadIn && x.outs > 0) x.line.hld = 1; });
  }

  /* 누적 */
  const injured: Player[] = [];
  const addTo = <T extends BatLine | PitLine>(t: T, l: T) => { for (const k of Object.keys(l) as (keyof T)[]) (t[k] as number) = ((t[k] as number | undefined) ?? 0) + (l[k] as number); };
  for (const side of [home, away]) {
    for (const x of side.line) {
      const l = lineOf(x.p);
      if (key === 'cur') addTo((x.p.bat ??= emptyBat()), l); else addTo((x.p.psBat ??= emptyBat()), l);
      note(s, x.p, g, side === home ? g.a : g.h, `${l.ab}타수 ${l.h}안타${l.hr ? ` ${l.hr}홈런` : ''}${l.rbi ? ` ${l.rbi}타점` : ''}${l.bb ? ` ${l.bb}볼넷` : ''}`);
      if (chance(s, 0.0026)) injured.push(x.p);
    }
    for (const x of side.used) {
      x.line.g = 1; if (x.start) x.line.gs = 1;
      if (key === 'cur') addTo((x.p.pit ??= emptyPit()), x.line); else addTo((x.p.psPit ??= emptyPit()), x.line);
      // 구원 등판은 몸을 푸는 것도 셈한다. 공이 적어도 사흘 이어 던지면 쉬게 된다
      x.p.arm = { d: s.date, v: Math.round(armOf(s, x.p) + (x.start ? x.np : Math.max(17, x.np + 5))), n: rowOf(s, x.p) + 1 };
      x.p.lastPitch = s.date;
      const dec = x.line.w ? ' 승리' : x.line.l ? ' 패전' : x.line.sv ? ' 세이브' : x.line.hld ? ' 홀드' : '';
      note(s, x.p, g, side === home ? g.a : g.h, `${ip(x.line.outs)}이닝 ${x.line.r}실점 ${x.line.so}탈삼진${dec}`);
      if (chance(s, (x.start ? 0.0085 : 0.0038) * (1 + x.tired + Math.max(0, x.np - x.max) * 0.03))) injured.push(x.p);
    }
  }
  g.hs = home.runs; g.as = away.runs; g.done = true;
  return { hs: g.hs, as: g.as, injured };
}

function note(s: GameState, p: Player, g: GameResult, opp: string, text: string) {
  if (p.agencyId !== 'me') return;
  p.recent = [`${g.d}|${opp}|${text}`, ...(p.recent ?? [])].slice(0, 10);
}

/* ---------- 간이 기록 (2군, 해외, 학교 경기와 과거 시즌) ---------- */
export type At = Env & { mid: Mid };
/** 리그 환경과 상대 전력 수준 */
export const at = (e: Env, level: number): At => ({ ...e, mid: midAt(level) });
/** 해외 1군. 꾸준히 나오는 주전은 리그 평균보다 조금 나으므로 기준을 그만큼 높인다 */
export const abroadAt = (L: { id: LeagueId; level: number }): At => at(ENV[L.id], L.level + 3);
/** 평균적인 투수를 상대로 타석을 치른다. 주자는 평균적인 빈도로 나가 있고, 타점은 타구와 주자에서 나온다 */
export function quickBat(s: { rng: number }, r: BatRatings, form: number, pa: number, games: number, e: At, line: BatLine, w: Swing = NONE) {
  const o = paOdds(batSide(r, form, w, e.mid), { velo: 0, brk: 0, ctl: 0 }, 0, 0, e), live = 1 - e.so;
  line.g += games; line.hbp ??= 0;
  for (let i = 0; i < pa; i++) {
    line.pa++;
    const on1 = chance(s, 0.32), on2 = chance(s, 0.2), on3 = chance(s, 0.105), n = Number(on1) + Number(on2) + Number(on3);
    let x = rnd(s), home = 0;
    if ((x -= o.bb) < 0) { line.bb++; if (n === 3) line.rbi++; home = 0.27; }
    else if ((x -= o.hbp) < 0) { line.hbp++; if (n === 3) line.rbi++; home = 0.27; }
    else if ((x -= o.so) < 0) { line.ab++; line.so++; }
    else if ((x -= o.hr) < 0) { line.ab++; line.h++; line.hr++; line.r++; line.rbi += n + 1; }
    else if ((x -= o.h3) < 0) { line.ab++; line.h++; line.t++; line.rbi += n; home = 0.6; }
    else if ((x -= o.h2) < 0) { line.ab++; line.h++; line.d++; line.rbi += Number(on3) + Number(on2) + (on1 && chance(s, 0.46) ? 1 : 0); home = 0.43; }
    else if ((x -= o.h1) < 0) { line.ab++; line.h++; line.rbi += Number(on3) + (on2 && chance(s, 0.64) ? 1 : 0); home = 0.27; }
    else if (on3 && chance(s, 0.32 * live)) line.rbi++;
    else line.ab++;
    if (!home) continue;
    if (home === 0.27 && !on2 && chance(s, stealTry(r.speed, e))) { if (chance(s, stealOk(r.speed))) { line.sb++; home = 0.43; } else { line.cs++; continue; } }
    if (chance(s, home + (r.speed - 57) * 0.003)) line.r++;
  }
}
/** 평균적인 타선을 상대로 이닝을 던진다. 점수는 주자와 아웃카운트를 따라 난다 */
export function quickPit(s: { rng: number }, r: PitRatings, form: number, outs: number, games: number, starts: number, e: At, line: PitLine, w: Swing = NONE) {
  const o = paOdds({ con: 0, pow: 0, eye: 0, spd: 0 }, pitSide(r, form, w, e.mid), 0, 0, e);
  line.g += games; line.gs += starts; line.hbp ??= 0;
  let out = 0, slips = 0, b: (0 | 1 | 2)[] = [0, 0, 0];
  const run = (i: number) => { const v = b[i]; if (!v) return; line.r++; if (v === 1 && out + slips < 3) line.er++; b[i] = 0; };
  for (let got = 0; got < outs;) {
    line.bf++;
    if ((b[0] || b[1] || b[2]) && chance(s, 0.013)) { run(2); b = [0, b[0], b[1]]; }
    let x = rnd(s);
    const walk = x < o.bb;
    if ((x -= o.bb + o.hbp) < 0) { if (walk) line.bb++; else line.hbp++; if (b[0]) { if (b[1]) { run(2); b[2] = b[1]; } b[1] = b[0]; } b[0] = 1; }
    else if ((x -= o.so) < 0) { line.so++; out++; got++; }
    else if ((x -= o.hr) < 0) { line.h++; line.hr++; run(2); run(1); run(0); line.r++; if (out + slips < 3) line.er++; }
    else if ((x -= o.h3) < 0) { line.h++; run(2); run(1); run(0); b[2] = 1; }
    else if ((x -= o.h2) < 0) { line.h++; run(2); run(1); if (b[0]) { if (chance(s, 0.46)) run(0); else b[2] = b[0]; } b[0] = 0; b[1] = 1; }
    else if ((x -= o.h1) < 0) { line.h++; run(2); if (b[1]) { if (chance(s, 0.64)) run(1); else { b[2] = b[1]; b[1] = 0; } } if (b[0]) { if (!b[2] && chance(s, 0.3)) b[2] = b[0]; else b[1] = b[0]; } b[0] = 1; }
    else if (chance(s, 0.032)) { slips++; if (b[2]) { b[2] = 2; run(2); } b[2] = b[1]; b[1] = b[0]; b[0] = 2; }
    else {
      out++; got++;
      if (out < 3 && b[2] && chance(s, 0.32)) run(2);
      else if (out < 3 && got < outs && b[0] && chance(s, 0.22)) { out++; got++; b[0] = 0; }
      else if (out < 3 && b[1] && !b[2] && chance(s, 0.3)) { b[2] = b[1]; b[1] = 0; }
    }
    if (out >= 3) { out = 0; slips = 0; b = [0, 0, 0]; }
  }
  line.outs += outs;
}
