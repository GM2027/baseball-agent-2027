import type { AgentOrigin, Difficulty, GameState, Philosophy } from './types';
import { budgetError, CAPITALS, neutralSkills, OFFICE_REP, ORIGINS, PHILOSOPHY, REGIONS, START_CLIENTS, START_REPS } from './founding';
import { post } from './finance';
import { applyRosterPatch, type RosterPatch } from './rosterPatch';
import { assignFaces } from './faces';
import { SAVE_VERSION } from './types';
import { MIN_SALARY, OFFICES, START_CASH, START_DATE, START_YEAR } from './data/config';
import { TEAMS } from './data/teams';
import { addDays, addNews, addYears, ageOf, chance, gauss, int, range, shuffle, won } from './util';
import { agencyDemand, faYears, marketSalary, targetSalary } from './value';
import { contract, makeHistory, makeTeamRoster } from './playerGen';
import { addAmateurs, addForeigners } from './offseason';
import { makeRivals, matchRival } from './rivals';
import { rivalSign } from './recruiting';
import { makeSchedule, setSquad } from './season';
import { payroll } from './negotiation';
import { refreshCandidates } from './management';
import { maxAp } from './advance';

export interface NewGameOptions { agentName: string; agentAge: number; agencyName: string; difficulty: Difficulty; slot: number; seed?: number;
  /* 창립 설정. 생략하면 기본값(소형 사무실, 자본금 5,000만 원, 무명)으로 시작한다 */
  origin?: AgentOrigin; hometown?: string; agentFace?: string; agentPhoto?: string;
  logo?: string; color?: string; region?: string; office?: number; philosophy?: Philosophy;
  capital?: number; startClients?: number; startRep?: number;
  /** 시작할 때 적용할 로스터 패치 */
  roster?: RosterPatch;
}

export function validateNewGame(o: NewGameOptions): string | null {
  if (!o.agentName.trim() || o.agentName.trim().length > 12) return '에이전트 이름은 1~12자로 입력하세요.';
  if (!Number.isInteger(o.agentAge) || o.agentAge < 20 || o.agentAge > 70) return '나이는 20~70세로 입력하세요.';
  if (!o.agencyName.trim() || o.agencyName.trim().length > 20) return '에이전시 이름은 1~20자로 입력하세요.';
  const bad = (v: unknown, list: readonly unknown[]) => v !== undefined && !list.includes(v);
  if (bad(o.origin, Object.keys(ORIGINS)) || bad(o.philosophy, Object.keys(PHILOSOPHY)) || bad(o.region, REGIONS.map((r) => r.id))) return '창립 설정을 다시 선택하세요.';
  if (bad(o.office, OFFICES.map((_, i) => i)) || bad(o.capital, CAPITALS) || bad(o.startClients, START_CLIENTS) || bad(o.startRep, START_REPS)) return '커리어 설정을 다시 선택하세요.';
  if (o.color !== undefined && !/^#[0-9a-f]{6}$/i.test(o.color)) return '대표 색상을 다시 선택하세요.';
  return budgetError(o);
}

export function newGame(o: NewGameOptions): GameState {
  const err = validateNewGame(o);
  if (err) throw new Error(err);
  const now = new Date().toISOString();
  const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
  let s: GameState = {
    version: SAVE_VERSION, id: `g${Date.now().toString(36)}${seed.toString(36)}`, slot: o.slot, createdAt: now, savedAt: now, rng: seed | 0, seq: 0,
    startDate: START_DATE, date: START_DATE, year: START_YEAR, difficulty: o.difficulty,
    agent: {
      name: o.agentName.trim(), age: o.agentAge, skills: o.origin ? { ...ORIGINS[o.origin].skills } : neutralSkills(),
      ...(o.origin ? { origin: o.origin } : {}), ...(o.hometown ? { region: o.hometown } : {}), ...(o.agentFace ? { faceId: o.agentFace } : {}), ...(o.agentPhoto ? { photo: o.agentPhoto } : {}),
    },
    agency: { name: o.agencyName.trim(), cash: o.capital ?? START_CASH, reputation: (o.startRep ?? 0) + OFFICE_REP[o.office ?? 0], office: o.office ?? 0, staff: [], candidates: [], ap: 0, overdue: 0, deferCount: 0,
      ...(o.logo ? { logo: o.logo } : {}), ...(o.color ? { color: o.color } : {}), ...(o.region ? { region: o.region } : {}), ...(o.philosophy ? { philosophy: o.philosophy } : {}), ...(o.origin ? { goalAsk: true } : {}),
    },
    players: {}, teams: {}, rivals: [], schedule: [], post: null, negotiations: [], inbox: [], news: [], ledger: [], missions: [], history: [], done: {},
  };
  s.rivals = makeRivals(s);
  const used = new Set<string>();
  for (const t of TEAMS) {
    s.teams[t.id] = { id: t.id, w: 0, l: 0, t: 0, rs: 0, ra: 0, streak: 0, cap: 0 };
    for (const p of makeTeamRoster(s, used, t.id, gauss(s, 0, 1.5))) {
      // 개막 전 겨울이므로 일부 선수는 아직 2027시즌 연봉 협상 중이다
      if (p.hadFa) {
        const len = faYears(s, p);
        const began = START_YEAR - int(s, 0, Math.max(0, len - 1));
        p.contract = contract(t.id, 'FA', marketSalary(s, p) * range(s, 0.62, 0.8), began, began + len - 1, `${began - 1}-12-10`, Math.round((marketSalary(s, p) * len * 0.3) / 1000) * 1000);
      } else {
        const open = chance(s, 0.4);
        const sal = Math.max(MIN_SALARY, targetSalary(s, p) * range(s, open ? 0.65 : 0.85, 1.05));
        const y = open ? START_YEAR - 1 : START_YEAR;
        p.contract = contract(t.id, '연봉', sal, y, y, `${y - 1}-12-15`);
      }
      makeHistory(s, p, START_YEAR);
      s.players[p.id] = p;
    }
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
  // 창립 때부터 함께하는 선수: 지금 명성으로 맡을 만한 국내 프로 선수 가운데 뽑는다
  if (o.startClients) {
    const fit = Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && ageOf(s, p) <= 32 && agencyDemand(p) <= s.agency.reputation + 24);
    for (const p of shuffle(s, fit).sort((a, b) => agencyDemand(b) - agencyDemand(a)).slice(0, Math.max(o.startClients, Math.round(fit.length * 0.4))).sort((a, b) => (a.id < b.id ? -1 : 1)).filter((_, i, l) => i % Math.max(1, Math.floor(l.length / o.startClients!)) === 0).slice(0, o.startClients)) {
      p.agencyId = 'me'; p.agent = { since: START_DATE, end: addYears(START_DATE, 2), fee: 5 }; p.trust = 58; p.scout = 100;
    }
  }
  if (OFFICES[s.agency.office].price) post(s, 'found:office', '사무실 확장', -OFFICES[s.agency.office].price, `${OFFICES[s.agency.office].name} 창립 시설비`);
  const avgPay = TEAMS.reduce((n, t) => n + payroll(s, t.id), 0) / TEAMS.length;
  for (const t of TEAMS) s.teams[t.id].cap = Math.round((Math.max(avgPay, payroll(s, t.id)) * range(s, 1.12, 1.35)) / 1000) * 1000;
  s.schedule = makeSchedule(s, START_YEAR);
  TEAMS.forEach((t) => setSquad(s, t.id, false));
  // 연봉 미계약 선수도 전년도 소속(1군/2군)은 유지한다
  for (const p of Object.values(s.players)) if (p.status === '프로' && p.contract!.endYear < START_YEAR) p.squad = p.ovr >= 59 ? '1군' : '2군';
  assignFaces(s);
  refreshCandidates(s);
  s.agency.ap = maxAp(s);
  const pros = Object.values(s.players).filter((p) => p.status === '프로' && ageOf(s, p) > 0).length;
  addNews(s, '에이전시', `${s.agency.name} 개업`, `${s.agent.name} 에이전트가 ${s.agency.region ? s.agency.region + ' ' : ''}${OFFICES[s.agency.office].name}에서 첫발을 내디뎠다. 자본금은 ${won(o.capital ?? START_CASH)}, 소속 선수는 ${o.startClients ? `${o.startClients}명이다` : '아직 없다'}.`, { mine: true });
  addNews(s, '리그', `${START_YEAR}시즌 연봉 협상 막바지`, `등록 선수 ${pros}명 가운데 상당수가 아직 도장을 찍지 않았다. 마감은 1월 31일이다.`);
  return s;
}
