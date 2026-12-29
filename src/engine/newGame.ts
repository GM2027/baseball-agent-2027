import type { AgentOrigin, Difficulty, GameState, Player } from './types';
import { ORIGINS, REGIONS } from './founding';
import { applyRosterPatch, type RosterPatch } from './rosterPatch';
import { assignFaces } from './faces';
import { SAVE_VERSION } from './types';
import { MIN_SALARY, OFFICES, START_CASH, START_DATE, START_YEAR } from './data/config';
import { setClubs, TEAMS } from './data/teams';
import { hash01, addDays, addNews, ageOf, chance, gauss, int, pick, range, won } from './util';
import { INDIE } from './gems';
import { faYears, marketSalary, targetSalary } from './value';
import { contract, makeHistory, makeTeamRoster } from './playerGen';
import { addAmateurs, addForeigners } from './offseason';
import { fillRivals, makeRivals, matchRival } from './rivals';
import { rivalSign } from './recruiting';
import { makeSchedule, setSquad } from './season';
import { payroll } from './negotiation';
import { maxAp } from './advance';
import { ensureLegacy } from './legacy';
import { ensureBase } from './gala';
import { ensureTally } from './report';
import { ensureMarket } from './market';
import { ensureDuty } from './duty';
import { ensureFa } from './fa';
import { ensureScouts } from './clubScouts';
import { ensureNatives } from './foreign';
import { ensureRank } from './ranking';

export interface NewGameOptions { agentName: string; agentAge: number; agencyName: string; difficulty: Difficulty; slot: number; seed?: number;
  origin?: AgentOrigin; logo?: string; color?: string; region?: string;
  /** 시작할 때 적용할 로스터 패치 */
  roster?: RosterPatch;
  /** 에디터로 만든 초기 데이터베이스. 없으면 선수를 새로 만든다 */
  base?: GameState;
}
/** 에디터가 여는 기본 데이터베이스. 언제 열어도 같다 */
export const baseData = () => newGame({ agentName: '에디터', agentAge: 32, agencyName: '내 에이전시', difficulty: 'normal', slot: 0, seed: 2027 });

/** 저장해 둔 데이터베이스의 선수, 구단, 에이전시로 새 커리어를 연다. 원본은 바꾸지 않는다 */
function fromBase(o: NewGameOptions, fresh: GameState, seed: number): GameState {
  const { players: _p, teams: _t, rivals: _r, schedule: _s, ...rest } = fresh;
  let s: GameState = { ...structuredClone(o.base!), ...rest };
  delete (s as { legacy?: unknown }).legacy; delete s.tally; delete s.edits; delete s.mail;
  if (o.roster) s = applyRosterPatch(s, o.roster, { create: true }).state;
  for (const r of s.rivals) if (r.logo === s.agency.logo) delete (r as { logo?: string }).logo;
  fillRivals(s);
  setClubs(s);
  s.schedule = makeSchedule(s, START_YEAR);
  if (o.roster) TEAMS.forEach((t) => setSquad(s, t.id, false));
  assignFaces(s);
  ensureLegacy(s, `${seed}`); ensureBase(s); ensureTally(s); ensureNatives(s); ensureMarket(s); ensureFa(s); ensureScouts(s); ensureDuty(s);
  for (const p of Object.values(s.players)) p.lastOvr = p.ovr;
  s.agency.ap = maxAp(s);
  openingNews(s);
  return s;
}
function openingNews(s: GameState) {
  const pros = Object.values(s.players).filter((p) => p.status === '프로' && ageOf(s, p) > 0).length;
  addNews(s, '에이전시', `${s.agency.name} 개업`, `${s.agent.name} 에이전트가 ${s.agency.region ? s.agency.region + ' ' : ''}${OFFICES[s.agency.office].name}에서 첫발을 내디뎠다. 자본금은 ${won(START_CASH)}, 소속 선수는 아직 없다.`, { mine: true });
  addNews(s, '리그', `${START_YEAR}시즌 연봉 협상 막바지`, `등록 선수 ${pros}명 가운데 상당수가 아직 도장을 찍지 않았다. 마감은 1월 31일이다.`);
}

export function validateNewGame(o: NewGameOptions): string | null {
  if (!o.agentName.trim() || o.agentName.trim().length > 12) return '에이전트 이름은 1~12자로 입력하세요.';
  if (!Number.isInteger(o.agentAge) || o.agentAge < 20 || o.agentAge > 70) return '나이는 20~70세로 입력하세요.';
  if (!o.agencyName.trim() || o.agencyName.trim().length > 20) return '에이전시 이름은 1~20자로 입력하세요.';
  const bad = (v: unknown, list: readonly unknown[]) => v !== undefined && !list.includes(v);
  if (bad(o.origin, Object.keys(ORIGINS)) || bad(o.region, REGIONS.map((r) => r.id))) return '창립 설정을 다시 선택하세요.';
  if (o.color !== undefined && !/^#[0-9a-f]{6}$/i.test(o.color)) return '대표 색상을 다시 선택하세요.';
  return null;
}

/** 모든 선수가 드래프트로 입단하지는 않는다. 구단마다 둘은 지금 육성선수이고, 정식 선수 일부도 육성선수 출신이다. 난수를 쓰지 않는다 */
function entries(s: GameState, teamId: string, seed: number) {
  const h = (p: Player) => hash01(`${seed}${p.id}entry`), list = Object.values(s.players).filter((p) => p.teamId === teamId && p.draft).sort((a, b) => h(a) - h(b));
  const dev = list.filter((p) => p.ovr < 52 && !p.service && ageOf(s, p) <= 24 && p.pos !== 'C' && p.pos !== 'SS' && p.contract!.endYear >= START_YEAR).slice(0, 2);
  for (const p of [...dev, ...list.filter((x) => !dev.includes(x) && h(x) > 0.94)]) { p.entry = { year: p.draft!.year, teamId, by: '' }; delete p.draft; }
  for (const p of dev) p.contract = { ...contract(teamId, '육성', MIN_SALARY, START_YEAR, START_YEAR, `${START_YEAR - 1}-12-15`), trainee: true };
}
export function newGame(o: NewGameOptions): GameState {
  const err = validateNewGame(o);
  if (err) throw new Error(err);
  setClubs();
  const now = new Date().toISOString();
  const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
  let s = {
    version: SAVE_VERSION, id: `g${o.seed === undefined ? Date.now().toString(36) : 's'}${seed.toString(36)}`, slot: o.slot, createdAt: now, savedAt: now, rng: seed | 0, seq: 0,
    startDate: START_DATE, date: START_DATE, year: START_YEAR, difficulty: o.difficulty,
    agent: {
      name: o.agentName.trim(), age: o.agentAge,
      ...(o.origin ? { origin: o.origin } : {}),
    },
    agency: { name: o.agencyName.trim(), cash: START_CASH, reputation: 0, office: 0, ap: 0, overdue: 0, deferCount: 0,
      ...(o.logo ? { logo: o.logo } : {}), ...(o.color ? { color: o.color } : {}), ...(o.region ? { region: o.region } : {}),
    },
    players: {}, teams: {}, rivals: [], schedule: [], post: null, negotiations: [], inbox: [], ads: [], news: [], ledger: [], missions: [], finds: [], cups: [], history: [], honors: [], reports: [], done: {},
  } as unknown as GameState;
  if (o.base) return fromBase(o, s, seed);
  s.rivals = makeRivals(s);
  fillRivals(s);
  const used = new Set<string>();
  s.wage = 'new';
  for (const t of TEAMS) {
    s.teams[t.id] = { id: t.id, w: 0, l: 0, t: 0, rs: 0, ra: 0, streak: 0, cap: 0 };
    for (const p of makeTeamRoster(s, used, t.id, gauss(s, 0, 1.5))) {
      // 개막 전 겨울이므로 일부 선수는 아직 2027시즌 연봉 협상 중이다
      if (p.hadFa) {
        const len = faYears(s, p);
        const began = START_YEAR - int(s, 0, Math.max(0, len - 1));
        p.contract = contract(t.id, 'FA', marketSalary(s, p) * range(s, 0.72, 0.92), began, began + len - 1, `${began - 1}-12-10`, Math.round((marketSalary(s, p) * len * 0.3) / 1000) * 1000);
      } else {
        const open = chance(s, 0.4);
        const sal = Math.max(MIN_SALARY, targetSalary(s, p) * range(s, open ? 0.75 : 0.92, 1.08));
        const y = open ? START_YEAR - 1 : START_YEAR;
        // 연봉 계약은 1년이 기본이고, 1군에서 자리를 잡은 선수 몇 명만 비FA 다년계약을 맺고 있다
        const h = hash01(`${seed}${p.id}len`), age = ageOf(s, p), more = open || age > 32 || p.service < 4 || p.ovr < 66 || h > 0.15 ? 0 : h < 0.07 ? 3 : 2, from = y - (more && h < 0.1 ? 1 : 0);
        p.contract = contract(t.id, more ? '다년' : '연봉', sal, from, y + more, `${from - 1}-12-15`);
      }
      makeHistory(s, p, START_YEAR);
      s.players[p.id] = p;
    }
    entries(s, t.id, seed);
  }
  addForeigners(s);
  addAmateurs(s, 90, '고교', 3);
  addAmateurs(s, 90, '고교', 2);
  for (let g = 1; g <= 4; g++) addAmateurs(s, 14, '대학', g);
  // 지난가을 방출된 무소속 선수
  for (const p of makeTeamRoster(s, used, 'SD', -6)) {
    if (!chance(s, 0.7) || p.ovr > 64) continue;
    makeHistory(s, p, START_YEAR);
    p.status = '무소속'; p.teamId = null; p.contract = null; p.hadFa = false; p.releasedYear = START_YEAR - 1;
    if (ageOf(s, p) <= 32) p.indie = pick(s, INDIE);
    s.players[p.id] = p;
  }
  for (const p of Object.values(s.players)) {
    if (p.agencyId) continue;
    const odds = p.status === '아마추어' ? (p.pot >= 76 ? 0.55 : 0.14) : p.ovr >= 70 ? 0.96 : p.ovr >= 60 ? 0.75 : 0.42;
    if (!chance(s, odds)) continue;
    const r = matchRival(s, p);
    if (r) { rivalSign(s, p, r.id); p.agent!.since = addDays(START_DATE, -int(s, 30, 700)); p.agent!.end = addDays(START_DATE, int(s, 20, 900)); }
  }
  if (o.roster) s = applyRosterPatch(s, o.roster, { create: true }).state;
  setClubs(s);
  const avgPay = TEAMS.reduce((n, t) => n + payroll(s, t.id), 0) / TEAMS.length;
  for (const t of TEAMS) s.teams[t.id].cap = Math.round((Math.max(avgPay, payroll(s, t.id)) * range(s, 1.55, 1.8)) / 1000) * 1000;
  s.schedule = makeSchedule(s, START_YEAR);
  TEAMS.forEach((t) => setSquad(s, t.id, false));
  // 연봉 미계약 선수도 전년도 소속(1군/2군)은 유지한다
  for (const p of Object.values(s.players)) if (p.status === '프로' && p.contract!.endYear < START_YEAR) p.squad = p.ovr >= 59 ? '1군' : '2군';
  assignFaces(s);
  ensureLegacy(s, `${seed}`);
  ensureBase(s); ensureTally(s);
  ensureNatives(s);
  ensureMarket(s); ensureFa(s); ensureScouts(s); ensureDuty(s);
  // 새 게임은 지난해 말 능력치에서 시작한다. 시작 전의 추정 성장을 첫 시즌 성장에 더해 보이지 않게 한다
  for (const p of Object.values(s.players)) p.lastOvr = p.ovr;
  s.agency.ap = maxAp(s);
  openingNews(s);
  ensureRank(s);
  s.regBank = true; s.ringBook = true;
  return s;
}
