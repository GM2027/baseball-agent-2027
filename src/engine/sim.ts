/** 타석 단위 경기 시뮬레이션. 모든 기록은 여기서 한 번만 누적된다. */
import type { BatLine, BatRatings, GameResult, GameState, PitLine, PitRatings, Player, Position } from './types';
import { onDuty, chance, clamp, diffDays, isPitcher, pick, rnd, range } from './util';
import { emptyBat, emptyPit, ip } from './stats';

const AVG = 63;
const n10 = (v: number) => (v - AVG) / 10;

interface PaOdds { bb: number; so: number; hr: number; h1: number; h2: number; h3: number }
export function paOdds(b: BatRatings, bf: number, pr: PitRatings, tired: number, def: number): PaOdds {
  const con = n10(b.contact + bf), pow = n10(b.power + bf), eye = n10(b.eye + bf), spd = n10(b.speed);
  const stuff = n10((pr.velocity + pr.breaking) / 2) - tired;
  const ctl = n10(pr.control * 0.75 + pr.mental * 0.25) - tired;
  const so = clamp(0.186 * Math.exp(-0.17 * con + 0.19 * stuff), 0.05, 0.42);
  const bb = clamp(0.093 * Math.exp(0.17 * eye - 0.2 * ctl), 0.025, 0.22);
  const hr = clamp(0.0225 * Math.exp(0.38 * pow - 0.15 * stuff - 0.07 * ctl), 0.002, 0.09);
  const inPlay = Math.max(0.2, 1 - so - bb - hr);
  const babip = clamp(0.312 + 0.016 * con + 0.005 * spd - 0.012 * stuff - 0.009 * n10(def), 0.22, 0.4);
  const hits = inPlay * babip;
  const s3 = clamp(0.018 + 0.011 * spd, 0.003, 0.05);
  const s2 = clamp(0.205 + 0.022 * pow, 0.12, 0.3);
  return { so, bb, hr, h2: hits * s2, h3: hits * s3, h1: hits * (1 - s2 - s3) };
}

/* ---------- 라인업 ---------- */
const FIELD: Position[] = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B'];
const GROUP: Record<string, Position[]> = { C: ['C'], IF: ['1B', '2B', '3B', 'SS'], OF: ['LF', 'CF', 'RF'] };
export const groupOf = (pos: Position) => (GROUP.C.includes(pos) ? 'C' : GROUP.IF.includes(pos) ? 'IF' : GROUP.OF.includes(pos) ? 'OF' : pos);

export const canPlay = (s: { date: string; year: number }, p: Player) =>
  p.status === '프로' && !p.injury && !(p.duty && onDuty(s, p)) && !!p.contract && p.contract.startYear <= s.year && p.contract.endYear >= s.year;

/** 기용 평가: 능력 + 컨디션 + 구단 면담으로 얻은 가산 */
export const usage = (s: { date: string }, p: Player) => p.ovr + p.form + (p.favorUntil && p.favorUntil >= s.date ? 5 : 0);

function posFit(p: Player, pos: Position) {
  if (p.pos === pos) return 0;
  if (groupOf(p.pos) === groupOf(pos)) return pos === 'SS' || pos === 'CF' ? -7 : -4;
  return pos === 'C' ? -40 : -16;
}

interface Slot { p: Player; pos: Position | 'DH' }
function buildLineup(s: GameState, bats: Player[]): Slot[] {
  const score = new Map(bats.map((p) => [p.id, usage(s, p) - (chance(s, 0.1) ? 14 : 0)]));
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
  const dh = [...left].sort((a, b) => hitScore(b) - hitScore(a))[0];
  if (dh) out.push({ p: dh, pos: 'DH' });
  const sorted = out.sort((a, b) => hitScore(b.p) - hitScore(a.p));
  // 가장 좋은 타자를 3-4-2번에 배치
  const order = [3, 2, 4, 1, 0, 5, 6, 7, 8];
  const line: Slot[] = [];
  sorted.forEach((x, i) => { line[order[i] ?? i] = x; });
  return line.filter(Boolean);
}

interface Side {
  id: string; line: Slot[]; idx: number; def: number; runs: number;
  pit: Player; pen: Player[]; used: PStint[]; cur: PStint;
}
interface PStint { p: Player; outs: number; runs: number; line: PitLine; saveSit: boolean; leadIn: number; start: boolean }

const REST_MIN = 4;
function pickStarter(s: GameState, arms: Player[]): Player {
  const sp = arms.filter((p) => p.pos === 'SP').sort((a, b) => usage(s, b) - usage(s, a)).slice(0, 5);
  const rest = (p: Player) => (p.lastPitch ? diffDays(p.lastPitch, s.date) : 99);
  const ready = sp.filter((p) => rest(p) >= REST_MIN);
  const pool = ready.length ? ready : arms.filter((p) => rest(p) >= 2);
  const list = pool.length ? pool : arms;
  return list.reduce((a, b) => (Math.min(rest(b), 7) * 6 + b.ovr > Math.min(rest(a), 7) * 6 + a.ovr ? b : a));
}

function makeSide(s: GameState, teamId: string, roster: Player[]): Side | null {
  const mine = roster.filter((p) => p.teamId === teamId && canPlay(s, p));
  let bats = mine.filter((p) => p.squad === '1군' && !isPitcher(p));
  let arms = mine.filter((p) => p.squad === '1군' && isPitcher(p));
  if (bats.length < 9) bats = mine.filter((p) => !isPitcher(p));
  if (arms.length < 4) arms = mine.filter(isPitcher);
  if (bats.length < 9 || arms.length < 2) return null;
  const line = buildLineup(s, bats);
  const starter = pickStarter(s, arms);
  const yesterday = (p: Player) => (p.lastPitch ? diffDays(p.lastPitch, s.date) : 9);
  const pen = arms.filter((p) => p !== starter && p.pos === 'RP').sort((a, b) => b.ovr - (yesterday(b) <= 1 ? 6 : 0) - (a.ovr - (yesterday(a) <= 1 ? 6 : 0)));
  const extra = arms.filter((p) => p !== starter && p.pos === 'SP' && yesterday(p) >= 4);
  const def = line.filter((x) => x.pos !== 'DH').reduce((n, x) => n + (x.p.ratings as BatRatings).defense, 0) / 8;
  const cur: PStint = { p: starter, outs: 0, runs: 0, line: emptyPit(), saveSit: false, leadIn: 0, start: true };
  return { id: teamId, line, idx: 0, def, runs: 0, pit: starter, pen: [...pen, ...extra], used: [cur], cur };
}

function changePitcher(side: Side, lead: number, inning: number) {
  if (!side.pen.length) return;
  // 접전 리드·동점에서는 상위 불펜, 크게 벌어지면 하위 불펜
  const tight = lead >= 0 && lead <= 3;
  const pen = side.pen;
  let i = 0;
  if (tight && inning >= 9 && lead > 0) i = 0;
  else if (tight) i = Math.min(pen.length - 1, pen.length > 3 ? 1 + (inning >= 8 ? 0 : 1) : 0);
  else i = pen.length - 1;
  const p = pen.splice(i, 1)[0];
  side.cur = { p, outs: 0, runs: 0, line: emptyPit(), saveSit: lead > 0 && lead <= 3, leadIn: lead, start: false };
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

export function playGame(s: GameState, g: GameResult, roster: Player[], key: Key): GameOutcome {
  const home = makeSide(s, g.h, roster);
  const away = makeSide(s, g.a, roster);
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
    let outs = 0;
    const bases: (Runner | null)[] = [null, null, null];
    // 이닝 시작 전 투수 교체
    const lead0 = fld.runs - bat.runs;
    const c = fld.cur;
    if (c.start) {
      const st = (c.p.ratings as PitRatings).stamina;
      const limit = 15 + (st - 50) * 0.13 + c.p.form * 0.3;
      if (c.outs >= limit || c.runs >= 5 || (c.outs >= 15 && inning >= 8)) changePitcher(fld, lead0, inning);
    } else if (c.outs >= 3 || (inning >= 9 && c.outs > 0 && fld.pen.length)) changePitcher(fld, lead0, inning);

    const score = (r: Runner, batter: Player, rbi: boolean) => {
      const before = bat.runs - fld.runs;
      bat.runs++;
      lineOf(r.p).r++;
      if (rbi) lineOf(batter).rbi++;
      r.by.line.r++; r.by.runs++;
      if (!r.unearned) r.by.line.er++;
      if (before === 0) { winner = bat.cur; loser = r.by; }
      else if (before === -1) { winner = null; loser = null; }
    };
    const over = () => walkoff && bat.runs > fld.runs;

    while (outs < 3 && !over()) {
      const cur = fld.cur;
      const slot = bat.line[bat.idx % bat.line.length];
      const p = slot.p;
      const br = p.ratings as BatRatings;
      const bl = lineOf(p);
      const pl = cur.line;

      // 도루
      if (bases[0] && !bases[1] && outs < 3) {
        const r = bases[0];
        const sp = (r.p.ratings as BatRatings).speed;
        if (chance(s, clamp((sp - 52) * 0.0042, 0.004, 0.17))) {
          if (chance(s, clamp(0.6 + (sp - 60) * 0.008, 0.45, 0.88))) { lineOf(r.p).sb++; bases[1] = r; bases[0] = null; }
          else { lineOf(r.p).cs++; bases[0] = null; outs++; cur.outs++; pl.outs++; if (outs >= 3) break; }
        }
      }

      const st = (cur.p.ratings as PitRatings).stamina;
      const tired = Math.max(0, cur.outs - (cur.start ? 12 + (st - 50) * 0.12 : 4)) * 0.07;
      const o = paOdds(br, p.form * 0.6, cur.p.ratings as PitRatings, tired - cur.p.form * 0.06, fld.def);
      bat.idx++;
      bl.pa++; pl.bf++;
      const me: Runner = { p, by: cur, unearned: false };
      let x = rnd(s);

      if ((x -= o.bb) < 0) {
        bl.bb++; pl.bb++;
        if (bases[0]) {
          if (bases[1]) { if (bases[2]) score(bases[2], p, true); bases[2] = bases[1]; }
          bases[1] = bases[0];
        }
        bases[0] = me;
      } else if ((x -= o.so) < 0) {
        bl.ab++; bl.so++; pl.so++; outs++; cur.outs++; pl.outs++;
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
        if (bases[0]) { if (!over() && chance(s, 0.42)) score(bases[0], p, true); else bases[2] = bases[0]; bases[0] = null; }
        bases[1] = me;
      } else if ((x -= o.h1) < 0) {
        bl.ab++; bl.h++; pl.h++;
        if (bases[2]) { score(bases[2], p, true); bases[2] = null; }
        if (bases[1]) { if (!over() && chance(s, 0.6)) score(bases[1], p, true); else bases[2] = bases[1]; bases[1] = null; }
        if (bases[0]) { if (!bases[2] && chance(s, 0.28)) bases[2] = bases[0]; else bases[1] = bases[0]; }
        bases[0] = me;
      } else if (chance(s, clamp(0.022 - (fld.def - AVG) * 0.0006, 0.008, 0.04))) {
        // 실책 출루: 자책점에서 제외
        bl.ab++;
        me.unearned = true;
        if (bases[2]) { const r = bases[2]; r.unearned = true; score(r, p, false); }
        bases[2] = bases[1]; bases[1] = bases[0]; bases[0] = me;
      } else {
        outs++; cur.outs++; pl.outs++;
        if (outs < 3 && bases[2] && chance(s, 0.32)) {
          // 희생플라이는 타수에서 제외
          score(bases[2], p, true); bases[2] = null;
        } else {
          bl.ab++;
          if (outs < 3 && bases[0] && chance(s, 0.17)) { outs++; cur.outs++; pl.outs++; bases[0] = null; }
          else if (outs < 3 && bases[1] && !bases[2] && chance(s, 0.3)) { bases[2] = bases[1]; bases[1] = null; }
        }
      }
      // 이닝 중 교체
      const lead = fld.runs - bat.runs;
      if (outs < 3 && !over() && fld.pen.length && (cur.runs >= (cur.start ? 6 : 3))) changePitcher(fld, lead, inning);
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
  const addTo = <T extends BatLine | PitLine>(t: T, l: T) => { for (const k of Object.keys(l) as (keyof T)[]) (t[k] as number) += l[k] as number; };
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
      x.p.lastPitch = s.date;
      const dec = x.line.w ? ' 승리' : x.line.l ? ' 패전' : x.line.sv ? ' 세이브' : x.line.hld ? ' 홀드' : '';
      note(s, x.p, g, side === home ? g.a : g.h, `${ip(x.line.outs)}이닝 ${x.line.r}실점 ${x.line.so}탈삼진${dec}`);
      if (chance(s, x.start ? 0.009 : 0.004)) injured.push(x.p);
    }
  }
  g.hs = home.runs; g.as = away.runs; g.done = true;
  return { hs: g.hs, as: g.as, injured };
}

function note(s: GameState, p: Player, g: GameResult, opp: string, text: string) {
  if (p.agencyId !== 'me') return;
  p.recent = [`${g.d}|${opp}|${text}`, ...(p.recent ?? [])].slice(0, 10);
}

/* ---------- 간이 기록 (2군 경기, 과거 시즌 생성) ---------- */
export function quickBat(s: { rng: number }, r: BatRatings, form: number, pa: number, games: number, level: number, line: BatLine) {
  const o = paOdds(r, form * 0.6, { velocity: level, control: level, breaking: level, stamina: level, mental: level }, 0, level);
  line.g += games;
  for (let i = 0; i < pa; i++) {
    line.pa++;
    let x = rnd(s);
    if ((x -= o.bb) < 0) line.bb++;
    else {
      line.ab++;
      if ((x -= o.so) < 0) line.so++;
      else if ((x -= o.hr) < 0) { line.h++; line.hr++; line.r++; line.rbi += pick(s, [1, 1, 2, 2, 3]); continue; }
      else if ((x -= o.h3) < 0) { line.h++; line.t++; }
      else if ((x -= o.h2) < 0) { line.h++; line.d++; }
      else if ((x -= o.h1) < 0) line.h++;
      else { if (chance(s, 0.06)) line.rbi++; continue; }
    }
    if (chance(s, 0.27)) line.r++;
    if (chance(s, 0.2)) line.rbi++;
    if (chance(s, clamp((r.speed - 55) * 0.004, 0, 0.12))) { if (chance(s, 0.73)) line.sb++; else line.cs++; }
  }
}
export function quickPit(s: { rng: number }, r: PitRatings, outs: number, games: number, starts: number, level: number, line: PitLine) {
  const o = paOdds({ contact: level, power: level, eye: level, speed: level, defense: level }, 0, r, 0, level);
  line.g += games; line.gs += starts;
  let got = 0, on = 0;
  while (got < outs) {
    line.bf++;
    let x = rnd(s);
    if ((x -= o.bb) < 0) { line.bb++; on++; }
    else if ((x -= o.so) < 0) { line.so++; got++; }
    else if ((x -= o.hr) < 0) { line.h++; line.hr++; line.r += on + 1; line.er += on + 1; on = 0; }
    else if ((x -= o.h3 + o.h2 + o.h1) < 0) { line.h++; if (on >= 2) { line.r++; line.er++; } else on++; }
    else { got++; if (on && chance(s, 0.17)) { line.r++; line.er++; on--; } }
    if (got % 3 === 0 && on) on = got && chance(s, 0.7) ? 0 : on;
  }
  line.outs += got;
}
