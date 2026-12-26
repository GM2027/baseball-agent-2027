import type {
  AgentPriority, BatRatings, CareerGoal, Contract, GameState, GrowthType, Personality, PitRatings, Player, Position, Ratings, SeasonRecord,
} from './types';
import { COLLEGES, HIGH_SCHOOLS, foreignName, koreanName } from './data/names';
import { TEAMS } from './data/teams';
import { MIN_SALARY } from './data/config';
import { chance, clamp, gauss, int, isPitcher, nextId, pick, range, shuffle, tidy } from './util';
import { calcOvr, estimateLast } from './value';
import { emptyBat, emptyPit } from './stats';
import { at, quickBat, quickPit } from './sim';
import { ENV } from './data/env';
import { FOREIGN, foreignPay } from './worth';

type Ctx = Pick<GameState, 'rng' | 'seq' | 'year'>;

const PERSONALITIES: Personality[] = ['성실', '야심', '의리', '다혈질', '신중', '낙천'];
const GROWTHS: GrowthType[] = ['조숙', '꾸준', '꾸준', '대기만성'];
const PRIORITIES: AgentPriority[] = ['낮은 수수료', '에이전시 명성', '세심한 관리', '짧은 계약', '장기 동행'];

export function makeRatings(s: Ctx, pos: Position, ovr: number): Ratings {
  const g = (off = 0, sd = 6) => clamp(gauss(s, ovr + off, sd), 25, 97);
  const pitcher = pos === 'SP' || pos === 'RP';
  const r: Ratings = pitcher
    ? { velocity: g(pos === 'RP' ? 2 : 0), control: g(), breaking: g(), stamina: pos === 'SP' ? g(3, 5) : clamp(gauss(s, 45, 6), 25, 62), mental: g() }
    : {
      contact: g(), power: g(pos === '1B' || pos === 'LF' ? 5 : pos === 'SS' || pos === '2B' ? -6 : 0, 8), eye: g(0, 7),
      speed: clamp(gauss(s, (pos === 'C' || pos === '1B' ? 44 : pos === 'CF' || pos === 'SS' ? 68 : 57) + (ovr - 60) * 0.25, 9), 20, 97), defense: g(pos === 'SS' || pos === 'C' ? 3 : 0),
    };
  // 목표 OVR에 맞게 보정
  const keys = (Object.keys(r) as string[]).filter((k) => !(k === 'speed' || (pos === 'RP' && k === 'stamina')));
  const rec = r as unknown as Record<string, number>;
  for (let i = 0; i < 8; i++) {
    const diff = ovr - calcOvr(pos, r);
    for (const k of keys) rec[k] = clamp(rec[k] + diff * 1.1, 20, 99);
  }
  for (const k of Object.keys(rec)) rec[k] = Math.round(rec[k] * 10) / 10;
  return r;
}

export interface MakeOpts { pos: Position; age: number; ovr: number; pot?: number; teamId?: string | null; foreign?: boolean }
export function makePlayer(s: Ctx, used: Set<string>, o: MakeOpts): Player {
  const ovr = Math.round(clamp(o.ovr, 28, 92));
  const f = o.foreign ? foreignName(s) : null;
  const gap = o.age <= 19 ? gauss(s, 21, 8) : o.age <= 22 ? gauss(s, 15, 7) : o.age <= 25 ? gauss(s, 8, 5) : o.age <= 28 ? gauss(s, 3, 2) : 0;
  const ratings = makeRatings(s, o.pos, ovr);
  const real = Math.round(calcOvr(o.pos, ratings));
  const pitcher = o.pos === 'SP' || o.pos === 'RP';
  const p: Player = {
    id: nextId(s, 'p'), name: f ? f.name : koreanName(s, used), birthYear: s.year - o.age, nationality: f ? f.nationality : '대한민국',
    status: '프로', teamId: o.teamId ?? null, squad: '2군', pos: o.pos,
    hand: pitcher ? (chance(s, 0.27) ? '좌투' : chance(s, 0.12) ? '우투 사이드암' : '우투') : chance(s, 0.38) ? (chance(s, 0.6) ? '우투좌타' : '좌투좌타') : '우투우타',
    ratings, ovr: real, pot: Math.round(clamp(o.pot ?? real + Math.max(0, gap), real, 96)),
    personality: pick(s, PERSONALITIES), growth: pick(s, GROWTHS), dev: Math.round(clamp(gauss(s, 0.9, 0.3), 0.25, 1.6) * 100) / 100,
    goal: '1군 정착', goalDone: false, priority: pick(s, PRIORITIES), favTeams: shuffle(s, TEAMS.map((t) => t.id)).slice(0, 2),
    fame: 0, college: false, contract: null, nextContract: null, service: 0, faService: 0, hadFa: false, regDays: 0,
    agencyId: null, agent: null, trust: 50, career: [], awards: [], seasonAwards: [], injury: null, injuries: [], form: 0, scout: 0, favKnown: false,
  };
  p.lastOvr = estimateLast(p, s.year);
  return p;
}

export function pickGoal(s: Ctx, p: Player): CareerGoal {
  if (p.service <= 1) return '1군 정착';
  if (p.ovr < 65) return '주전 확보';
  return pick(s, ['개인 타이틀', '우승', 'FA 대박'] as CareerGoal[]);
}

export function contract(teamId: string, type: Contract['type'], salary: number, startYear: number, endYear: number, signedOn: string, bonus = 0, incentive = 0): Contract {
  return { teamId, type, salary: Math.max(MIN_SALARY, tidy(salary)), startYear, endYear, signedOn, bonus, incentive };
}

/** 구단별 뎁스에 맞춘 초기 로스터 */
export function makeTeamRoster(s: Ctx, used: Set<string>, teamId: string, strength: number): Player[] {
  const out: Player[] = [];
  const add = (pos: Position, tops: number[]) => {
    for (const base of tops) {
      const ovr = gauss(s, base + strength, 2.6);
      const age = ovr >= 72 ? int(s, 25, 34) : ovr >= 63 ? int(s, 23, 35) : ovr >= 56 ? int(s, 21, 33) : int(s, 19, 26);
      const p = makePlayer(s, used, { pos, age, ovr, teamId });
      p.college = age >= 23 && chance(s, 0.3);
      const debut = p.college ? 23 : 19;
      p.service = clamp(Math.round((age - debut) * (ovr >= 63 ? 0.85 : ovr >= 56 ? 0.45 : 0.08)), 0, 15);
      p.faService = p.service;
      const need = p.college ? 7 : 8;
      if (p.service > need) { p.hadFa = ovr >= 66 && chance(s, 0.75); if (p.hadFa) p.faService = int(s, 0, 3); }
      p.goal = pickGoal(s, p);
      p.fame = Math.round(clamp((ovr - 55) * 2.3 + p.service * 1.2 + gauss(s, 0, 6), 1, 96));
      p.draft = { year: s.year - Math.max(1, age - debut + 1), round: clamp(int(s, 1, 10) - (ovr > 66 ? 4 : 0), 1, 10), pick: int(s, 1, 10), teamId };
      if (p.draft.year >= s.year) p.draft.year = s.year - 1;
      out.push(p);
    }
  };
  add('SP', [73, 69, 65, 61, 58, 53, 50, 47, 45, 43]);
  add('RP', [74, 69, 66, 63, 61, 58, 56, 54, 51, 49, 47, 45, 43]);
  add('C', [70, 59, 52, 45]);
  add('1B', [69, 56, 46]); add('2B', [69, 59, 49]); add('3B', [71, 58, 48]); add('SS', [70, 61, 50, 45]);
  add('LF', [70, 60, 49]); add('CF', [70, 60, 50]); add('RF', [71, 59, 47]);
  return out;
}

export function makeForeigner(s: Ctx, teamId: string, pos: Position, date: string): Player {
  const p = makePlayer(s, new Set(), { pos, age: int(s, 26, 34), ovr: gauss(s, 77, 4), foreign: true, teamId });
  p.squad = '1군';
  p.fame = int(s, 35, 60);
  p.hadFa = true;
  p.goal = '우승';
  p.agencyId = 'overseas';
  // 처음 오는 선수는 100만 달러를 넘지 못한다
  p.contract = contract(teamId, '외국인', Math.min(FOREIGN.first, foreignPay(p, true) * range(s, 0.88, 1.12)), s.year, s.year, date);
  return p;
}
/** 아시아쿼터: 일본과 호주에서 오는 선수. 구단마다 한 명. 대만 선수는 실제 대만 리그에서 데려온다(offseason) */
export function makeAsian(s: Ctx, teamId: string, date: string, japan: (r: { rng: number }) => string): Player {
  const jp = chance(s, 0.7), pos = pick(s, ['SP', 'RP', 'RP', 'SP', 'RP', 'SS'] as Position[]), p = makePlayer(s, new Set(), { pos, age: int(s, 23, 31), ovr: gauss(s, 67, 3), foreign: true, teamId });
  if (jp) p.name = japan(s);
  Object.assign(p, { nationality: jp ? '일본' : '호주', squad: '1군', fame: int(s, 15, 35), hadFa: true, goal: '1군 정착', agencyId: 'overseas' });
  p.contract = { ...contract(teamId, '외국인', 0, s.year, s.year, date), aq: true };
  p.contract.salary = Math.min(FOREIGN.asia, tidy(foreignPay(p) * range(s, 0.85, 1.1)));
  return p;
}

export function makeAmateur(s: Ctx, used: Set<string>, level: '고교' | '대학', grade: number): Player {
  const pos = pick(s, ['SP', 'SP', 'SP', 'RP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'SS', 'LF', 'CF', 'RF'] as Position[]);
  const age = level === '고교' ? 15 + grade : 18 + grade;
  const talent = gauss(s, 0, 1);
  const base = level === '고교' ? 35 + grade * 1.5 : 38 + grade * 1.8;
  const ovr = base + talent * 4.5;
  const pot = clamp(gauss(s, (level === '고교' ? 60 : 57) + talent * 6.5, 6.5), ovr + 3, 95);
  const p = makePlayer(s, used, { pos, age, ovr, pot });
  p.status = '아마추어';
  p.school = { name: pick(s, level === '고교' ? HIGH_SCHOOLS : COLLEGES), level, grade };
  p.college = level === '대학';
  // 아마추어의 인지도는 지금 보여 준 기량에서 나온다. 숨은 잠재력이 드러나지 않게 한다
  p.fame = Math.round(clamp(talent * 8, 0, 35));
  p.goal = '1군 정착';
  return p;
}

/** 게임 시작 전 시즌 기록 생성 */
export function makeHistory(s: Ctx, p: Player, startYear: number) {
  const age = startYear - p.birthYear;
  const n = Math.min(p.service, 6);
  for (let k = n; k >= 1; k--) {
    const a = age - k;
    const off = a < 27 ? (27 - a) * 1.4 * (k / (k + 1)) : 0;
    const r = Object.fromEntries(Object.entries(p.ratings).map(([key, v]) => [key, (v as number) - off])) as unknown as Ratings;
    const now = p.ovr - off;
    const load = clamp((now - 50) / 18 + gauss(s, 0, 0.12), 0.12, 1);
    const rec: SeasonRecord = {
      year: startYear - k, ...(k === 1 ? { ovr: p.lastOvr } : {}), teamId: p.teamId, regDays: Math.round(170 * load), awards: [],
      salary: Math.max(MIN_SALARY, tidy((p.contract?.salary ?? MIN_SALARY) * Math.pow(0.84, k))),
    };
    const form = gauss(s, 0, 4.5);
    if (isPitcher(p)) {
      rec.pit = emptyPit();
      const sp = p.pos === 'SP';
      const g = Math.max(4, Math.round((sp ? 28 : 60) * load));
      quickPit(s, r as PitRatings, form, Math.round(g * (sp ? 15.6 : 3)), g, sp ? g : 0, at(ENV.KBO, 65), rec.pit);
      const q = clamp(0.5 + (now - 64) * 0.012, 0.2, 0.75);
      const dec = Math.round(g * (sp ? 0.62 : 0.11));
      rec.pit.w = Math.round(dec * q); rec.pit.l = dec - rec.pit.w;
      if (!sp) { if (now >= 72) rec.pit.sv = Math.round(g * 0.42); else if (now >= 61) rec.pit.hld = Math.round(g * 0.22); }
    } else {
      rec.bat = emptyBat();
      const g = Math.max(10, Math.round(138 * load));
      quickBat(s, r as BatRatings, form, Math.round(g * (1.6 + 2.3 * load)), g, at(ENV.KBO, 65), rec.bat);
    }
    p.career.push(rec);
  }
}
