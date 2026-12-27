/**
 * 에디터의 수정 엔진. 초기 데이터베이스와 진행 중인 커리어가 같은 함수를 쓴다.
 * 화면은 수정(Edit)을 차례로 쌓고 사본에만 적용한다. 되돌리기는 원본에서 남은 수정을 다시 적용하는 것이다.
 * 값이 잘못되면 예외를 던지고, 부른 쪽은 그 사본을 버린다.
 */
import type { AgencySpecialty, AgencyStyle, GameState, LeagueRules, Player, Position, RivalAgency } from './types';
import { FEE_MAX, FEE_MIN, HQ, MIN_SALARY, OFFICES } from './data/config';
import { hasBranch, seated, seatOf, seatRoom } from './branch';
import { INDIE, INDIE_IDS, indieId } from './data/indie';
import { isOpen, LEAGUES, leagueOf, OVERSEAS } from './data/overseas';
import { FUT_CLUB, FUT_CLUBS, HOME, RULES, RULES_BASE, setClubs, TEAM, TEAMS, teamName } from './data/teams';
import { keepTeam } from './clubs';
import { toFree } from './draft';
import { assignFaces } from './faces';
import { emptyFeats } from './feats';
import { post } from './finance';
import { newBase } from './gala';
import { closeYouth } from './gems';
import { GRADES, numberOf, onRetire, recordClient } from './legacy';
import { refreshValue } from './market';
import { declareFa, endCareer } from './offseason';
import { abroadClub, FARM_CLUBS, FARM_NAME } from './data/farm';
import { startAdapt } from './overseas';
import { endTrip, openTrip, tripOf } from './trip';
import { contract, makePlayer } from './playerGen';
import { leave, type Result } from './recruiting';
import { ensureRelations } from './relations';
import { fillRivals, rivalFee } from './rivals';
import { clearPatch, dropPlayer, patchInto, type PatchPlayer, type PatchTeam, type RosterPatch } from './rosterPatch';
import { GAME_COUNTS, makeSchedule, openingDay } from './season';
import { addDays, ageOf, clamp, clubOf, diffDays, isPitcher, nextId, onDuty, tidy, won } from './util';
import { calcOvr, faLeft, faNeed, leagueSalary, marketSalary, marketValue, ratingKeys } from './value';

export type Duty = '없음' | '복무 중' | '군필';
export interface PlayerSet {
  name?: string; age?: number; nationality?: string; no?: number; pos?: Position; hand?: string; /** 빈 문자열이면 사진을 지운다 */ photo?: string;
  ovr?: number; pot?: number; ratings?: Record<string, number>; fame?: number; value?: number; service?: number; faLeft?: number;
  salary?: number; startYear?: number; endYear?: number; bonus?: number; incentive?: number; squad?: '1군' | '2군'; fee?: number;
  injury?: { name: string; days: number } | null; duty?: Duty;
}
/** 여러 명을 한꺼번에 바꿀 때 지금 값에 더하거나 곱한다 */
export interface Shift { ovr?: number; pot?: number; fame?: number; salaryPct?: number; endYear?: number }
export interface AgencySet { name?: string; agent?: string; logo?: string; cash?: number; reputation?: number; office?: number; grade?: number }
export interface RivalSet { name?: string; logo?: string; region?: string; cash?: number; reputation?: number; negotiation?: number; scouting?: number; specialty?: AgencySpecialty; style?: AgencyStyle }
export interface ClubSet extends Omit<PatchTeam, 'id'> { cap?: number; fame?: number; grow?: number }
export type Edit =
  | { t: 'player'; ids: string[]; set: PlayerSet } | { t: 'shift'; ids: string[]; by: Shift }
  | { t: 'new'; id: string; name: string; age: number; pos: Position; to: string; ovr: number; pot?: number }
  | { t: 'move'; ids: string[]; to: string; salary?: number; endYear?: number } | { t: 'fa' | 'retire' | 'del'; ids: string[] }
  | { t: 'agent'; ids: string[]; to: string; fee?: number; years?: number }
  | { t: 'club'; id: string; set: ClubSet } | { t: 'league'; id: string; set: { name?: string; logo?: string } }
  | { t: 'rules'; set: Partial<LeagueRules> } | { t: 'cap'; pct: number }
  | { t: 'agency'; set: AgencySet } | { t: 'rival'; id: string; set: RivalSet } | { t: 'rivalNew'; id: string; set: RivalSet & { name: string } }
  | { t: 'patch'; patch: RosterPatch; file: string; fresh?: boolean; create?: boolean }
  | { t: 'restore'; state: GameState };
export interface Step { e: Edit; label: string }

/** 소속이 없는 상태를 가리키는 이동 대상 */
export const FREE = 'free';
/** 옮길 수 있는 곳의 이름 */
export const placeName = (id: string) => (id === FREE ? '무소속' : INDIE_IDS.includes(id) ? INDIE[INDIE_IDS.indexOf(id)] : teamName(id));
/** 지금 소속을 이동 대상 코드로 나타낸다. 학생이면 빈 문자열 */
export const placeOf = (p: Player) => clubOf(p) ?? (p.status === '무소속' ? indieId(p.indie) ?? FREE : '');
export const dutyOf = (s: { date: string }, p: Player): Duty => (onDuty(s, p) ? '복무 중' : p.duty?.done ? '군필' : '없음');
const DUTY_DAYS = 548;

const fail = (m: string): never => { throw new Error(m); };
function num(v: number | undefined, lo: number, hi: number, label: string) {
  if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi)) fail(`${label}: ${lo.toLocaleString()}~${hi.toLocaleString()} 사이로 적어 주세요.`);
}
const word = (v: string, max: number, label: string) => { const t = v.trim().replace(/\s+/g, ' '); return t && t.length <= max ? t : fail(`${label}: 1~${max}자로 적어 주세요.`); };
const image = (v: string, label: string) => { if (v && !/^(data:image\/(png|jpeg|webp);base64,|https:\/\/|m\d+$|l\d+$|[\w-]{1,24}$)/.test(v)) fail(`${label}: png, jpg, webp 이미지를 넣어 주세요.`); };
const one = (s: GameState, id: string) => s.players[id] ?? fail('선수를 찾을 수 없습니다.');
const alive = (s: GameState, id: string) => { const p = one(s, id); return p.status === '은퇴' ? fail(`${p.name}: 은퇴한 선수는 수정할 수 없습니다.`) : p; };

/** 능력치를 같은 만큼 옮겨 정한 OVR에 맞춘다 */
function aimOvr(p: Player, to: number) {
  const r = p.ratings as unknown as Record<string, number>;
  for (let i = 0; i < 24; i++) {
    const gap = to - calcOvr(p.pos, p.ratings);
    if (Math.abs(gap) < 0.02) break;
    for (const k of Object.keys(r)) r[k] = Math.round(clamp(r[k] + gap, 20, 99) * 100) / 100;
  }
}
function settleOvr(p: Player, was: number, pot = p.pot) {
  p.ovr = Math.round(calcOvr(p.pos, p.ratings));
  // 편집으로 바뀐 만큼은 성장으로 보이지 않게 한다
  if (p.lastOvr !== undefined) p.lastOvr += p.ovr - was;
  delete p.yr;
  p.pot = clamp(pot, p.ovr, 99); delete p.probe;
}

function setPlayer(s: GameState, p: Player, x: PlayerSet) {
  num(x.age, 15, 50, '나이'); num(x.no, 0, 99, '등번호'); num(x.ovr, 20, 99, 'OVR'); num(x.pot, 20, 99, 'POT'); num(x.fame, 0, 100, '인지도'); num(x.service, 0, 25, '1군 시즌');
  num(x.value, 1, 99999999, '시장 가치'); num(x.bonus, 0, 9999999, '계약금'); num(x.incentive, 0, 9999999, '인센티브'); num(x.fee, FEE_MIN, FEE_MAX, '수수료율');
  if (x.name !== undefined) { p.name = word(x.name, 30, '이름'); const q = s.legacy.people.find((y) => y.id === p.id); if (q) q.name = p.name; }
  if (x.age !== undefined) p.birthYear = s.year - x.age;
  if (x.no !== undefined) p.no = Math.round(x.no);
  if (x.hand !== undefined) p.hand = word(x.hand, 20, '투타');
  if (x.photo !== undefined) { image(x.photo, '사진'); if (x.photo) p.photo = x.photo; else delete p.photo; }
  if (x.nationality !== undefined && x.nationality !== p.nationality) {
    const now = word(x.nationality, 20, '국적'), home = (n: string) => n === '대한민국';
    if (home(now) !== home(p.nationality)) {
      if (p.agencyId === 'me') fail(`${p.name}: 우리 소속 선수는 국내와 해외 국적을 서로 바꿀 수 없습니다.`);
      p.agencyId = home(now) ? null : 'overseas'; p.agent = null; delete p.faceId; delete p.rivalBid;
    }
    p.nationality = now;
  }
  const was = p.ovr, pot = p.pot;
  if (x.pos !== undefined && x.pos !== p.pos) {
    const swap = isPitcher(p) !== isPitcher({ pos: x.pos });
    p.pos = x.pos;
    // 투수와 야수는 능력치 항목이 다르므로 지금 OVR을 그대로 옮긴다
    if (swap) p.ratings = Object.fromEntries((isPitcher(p) ? ['velocity', 'control', 'breaking', 'stamina', 'mental'] : ['contact', 'power', 'eye', 'speed', 'defense']).map((k) => [k, was])) as never;
    if (swap) { delete p.bat; delete p.pit; delete p.minorBat; delete p.minorPit; }
    settleOvr(p, was, pot);
  }
  if (x.ratings) {
    const r = p.ratings as unknown as Record<string, number>, keys = ratingKeys(p);
    for (const [k, v] of Object.entries(x.ratings)) { const at = keys.find(([n]) => n === k); if (!at) fail(`${p.name}: ${p.pos} 포지션에 없는 능력치입니다.`); num(v, 20, 99, at![1]); r[k] = v; }
  }
  if (x.ovr !== undefined) aimOvr(p, x.ovr);
  if (x.ratings || x.ovr !== undefined) settleOvr(p, p.ovr, Math.max(pot, p.pot));
  if (x.pot !== undefined) { p.pot = clamp(Math.round(x.pot), p.ovr, 99); delete p.probe; }
  if (x.fame !== undefined) p.fame = Math.round(x.fame);
  if (x.service !== undefined) { p.service = Math.round(x.service); p.faService = Math.min(p.service, faNeed(p)); delete p.faDays; }
  if (x.faLeft !== undefined) { num(x.faLeft, 0, faNeed(p), 'FA까지 남은 시즌'); p.faService = faNeed(p) - Math.round(x.faLeft); delete p.faDays; }
  if ([x.salary, x.startYear, x.endYear, x.bonus, x.incentive].some((v) => v !== undefined)) {
    const c = p.contract ?? fail(`${p.name}: 구단 계약이 없습니다. 먼저 소속 구단을 정해 주세요.`), min = leagueOf(c.teamId)?.min ?? MIN_SALARY;
    num(x.salary, min, 9999999, '연봉(만원)');
    if (x.salary !== undefined) c.salary = Math.round(x.salary);
    if (x.bonus !== undefined) c.bonus = Math.round(x.bonus);
    if (x.incentive !== undefined) c.incentive = Math.round(x.incentive);
    if (x.startYear !== undefined) { num(x.startYear, s.year - 15, s.year + 1, '계약 시작 연도'); c.startYear = x.startYear; }
    if (x.endYear !== undefined) { num(x.endYear, s.year, s.year + 10, '계약 종료 연도'); if (p.nextContract && x.endYear >= p.nextContract.startYear) fail(`${p.name}: ${p.nextContract.startYear}년에 시작하는 다음 계약이 있습니다.`); c.endYear = x.endYear; }
    if (c.startYear > c.endYear) fail('계약 시작 연도가 종료 연도보다 늦습니다.');
  }
  if (x.squad !== undefined) { if (p.status !== '프로') fail(`${p.name}: 국내 구단 선수만 1군과 2군을 바꿀 수 있습니다.`); if (x.squad === '1군' && p.contract?.trainee) fail(`${p.name}: 육성선수는 1군에 등록할 수 없습니다.`); p.squad = x.squad; }
  if (x.fee !== undefined) { if (!p.agent) fail(`${p.name}: 에이전트 계약이 없습니다.`); p.agent!.fee = Math.round(x.fee * 10) / 10; }
  if (x.injury === null) p.injury = null;
  else if (x.injury) { const name = word(x.injury.name, 20, '부상 이름'), days = Math.round(x.injury.days); num(days, 1, 500, '결장 일수'); p.injury = { name, until: addDays(s.date, days) }; p.injuries = [{ name, from: s.date, days }, ...p.injuries].slice(0, 12); }
  if (x.duty !== undefined && x.duty !== dutyOf(s, p)) {
    if (x.duty === '복무 중' && (p.status !== '프로' || p.nationality !== '대한민국')) fail(`${p.name}: 국내 구단의 한국 선수만 군 복무를 시작할 수 있습니다.`);
    delete p.mil;
    if (x.duty === '없음') delete p.duty; else p.duty = x.duty === '군필' ? { done: true } : { until: addDays(s.date, DUTY_DAYS) };
    if (x.duty === '복무 중') p.squad = '2군';
  }
  refreshValue(s, p);
  if (x.value !== undefined) { if (p.status === '아마추어') fail(`${p.name}: 프로에 오기 전에는 시장 가치를 정할 수 없습니다.`); const v = Math.round(x.value); if (p.mv?.length) p.mv.at(-1)!.v = v; else p.mv = [{ y: s.year, k: 0, v }]; }
}

/** 진행 중인 협상과 구단 관련 결재를 접는다 */
function stop(s: GameState, p: Player) {
  for (const n of s.negotiations) if (n.playerId === p.id && n.status === '진행') n.status = '종료';
  s.inbox = s.inbox.filter((i) => i.playerId !== p.id || i.type === 'agentExpiry' || i.type === 'sponsor');
}
/** 시즌 중에 팀을 떠나면 그때까지의 기록을 남긴다 */
function closeLine(s: GameState, p: Player) {
  const os = p.status === '해외' && (p.osBat || p.osPit || p.minorBat || p.minorPit), home = p.bat || p.pit || p.minorBat || p.minorPit;
  if (os || home) p.career.push({
    year: s.year, ovr: p.ovr, teamId: os ? null : p.teamId, ...(os ? { overseas: p.overseas, ...(p.minor?.at && { farm: p.minor.at }) } : {}), regDays: p.regDays, salary: p.contract?.salary ?? 0, awards: [],
    ...(p.bat && { bat: p.bat }), ...(p.pit && { pit: p.pit }), ...(p.minorBat && { minorBat: p.minorBat }), ...(p.minorPit && { minorPit: p.minorPit }), ...(p.osBat && { osBat: p.osBat }), ...(p.osPit && { osPit: p.osPit }),
  });
  for (const k of ['bat', 'pit', 'minorBat', 'minorPit', 'osBat', 'osPit'] as const) delete p[k];
  p.regDays = 0;
}
/** 소속을 옮긴다. 국내 구단끼리는 계약을 이어 가고, 나머지는 새 계약을 만든다 */
function move(s: GameState, p: Player, to: string, salary?: number, endYear?: number) {
  const L = leagueOf(to), home = !!TEAM[to], indie = INDIE_IDS.indexOf(to);
  if (!home && to !== FREE && indie < 0 && !(L && isOpen(L.id))) fail('옮길 수 없는 곳입니다.');
  if (placeOf(p) === to) return;
  stop(s, p);
  if (p.status === '프로' && home) { keepTeam(s, p); p.teamId = to; p.squad = '2군'; if (p.contract) p.contract.teamId = to; if (p.nextContract) p.nextContract.teamId = to; }
  else {
    const old = p.teamId ?? p.homeTeam, trip = tripOf(s, p);
    if (L) openTrip(s, p); else if (home && trip) { p.trip = trip; trip.back = s.date; } else if (!home) endTrip(s, p);
    if (p.status === '아마추어' || p.status === '무소속') closeYouth(s, p);
    closeLine(s, p);
    if (home || L) {
      keepTeam(s, p);
      const y = s.year, abroad = !!L, pay = L ? Math.max(L.min, tidy(leagueSalary(s, p, L))) : Math.max(MIN_SALARY, tidy(marketSalary(s, p) * (p.service >= 8 ? 1 : 0.4)));
      p.contract = contract(to, abroad ? '해외' : p.nationality === '대한민국' ? '입단' : '외국인', pay, y, y, s.date);
      p.nextContract = null; p.squad = '2군';
      if (L) { startAdapt(p, L.id); p.status = '해외'; p.overseas = to; p.teamId = null; if (old) p.homeTeam = old; } else { p.status = '프로'; p.teamId = to; delete p.overseas; delete p.homeTeam; }
    } else { toFree(s, p); delete p.overseas; delete p.homeTeam; }
    for (const k of ['faMarket', 'formerTeam', 'school', 'early', 'indie', 'retry', 'job', 'reco', 'watch', 'favorUntil', 'convertAt', 'releaseAt', 'minor'] as const) delete p[k];
    if (home || L) delete p.releasedYear;
    if (indie >= 0) p.indie = INDIE[indie];
  }
  if (p.contract && (salary !== undefined || endYear !== undefined)) setPlayer(s, p, { salary, endYear });
  refreshValue(s, p);
}
/** 에이전시를 바꾼다. to는 'me', 경쟁 에이전시 id, 또는 none */
function setAgent(s: GameState, p: Player, to: string, fee?: number, years = 2) {
  if ((p.agencyId ?? 'none') === to) return;
  if (p.nationality !== '대한민국') fail(`${p.name}: 한국 선수만 에이전시를 바꿀 수 있습니다.`);
  num(fee, FEE_MIN, FEE_MAX, '수수료율'); num(years, 1, 5, '에이전트 계약 기간');
  if (p.agencyId === 'me') { leave(s, p, '에디터 수정'); if (s.legacy.base) s.legacy.base.lost--; delete p.recruitCooldown; }
  delete p.rivalBid; delete p.promised; delete p.refused; delete p.recruitCooldown;
  p.agencyId = null; p.agent = null;
  if (to === 'none') return;
  const r = s.rivals.find((x) => x.id === to);
  if (to !== 'me' && !r) fail('에이전시를 찾을 수 없습니다.');
  if (to === 'me' && seatOf(s, p) !== 'home') { if (seatRoom(s, seatOf(s, p)) <= 0) fail('해외 지사의 정원이 찼습니다.'); } else if (to === 'me' && seatRoom(s, 'home') <= 0) fail(`사무실 정원이 찼습니다. ${OFFICES[s.agency.office].name}에서는 ${OFFICES[s.agency.office].clients}명까지 맡을 수 있습니다.`);
  p.agencyId = to; p.joined = s.date; p.trust = 50;
  p.agent = { since: s.date, end: addDays(s.date, 365 * years), fee: fee ?? (r ? rivalFee(s, r, p) : 5) };
  if (to === 'me') { recordClient(s, p); ensureRelations(s); }
}

const uniqueAgency = (s: GameState, name: string, id: string) => { if ([[`me`, s.agency.name], ...s.rivals.map((r) => [r.id, r.name]), ...s.world.agencies.map((a) => [a.id, a.name])].some(([k, n]) => k !== id && n === name)) fail(`이미 있는 에이전시 이름입니다: ${name}`); };
function setRival(s: GameState, id: string, x: RivalSet) {
  num(x.reputation, 0, 100, '명성');
  const r = s.rivals.find((y) => y.id === id), w = s.world.agencies.find((y) => y.id === id), a = r ?? w ?? fail('에이전시를 찾을 수 없습니다.');
  if (x.name !== undefined) { const name = word(x.name, 20, '이름'); uniqueAgency(s, name, id); a.name = name; }
  if (x.reputation !== undefined) a.reputation = Math.round(x.reputation * 10) / 10;
  if (!r) return;
  num(x.cash, 0, 99999999, '보유 자금'); num(x.negotiation, 0, 100, '협상력'); num(x.scouting, 0, 100, '발굴 능력');
  if (x.logo !== undefined) { image(x.logo, '로고'); if (x.logo) r.logo = x.logo; else { delete (r as { logo?: string }).logo; fillRivals(s); } }
  for (const k of ['region', 'cash', 'negotiation', 'scouting', 'specialty', 'style'] as const) if (x[k] !== undefined) Object.assign(r, { [k]: x[k] });
}
function setAgency(s: GameState, x: AgencySet) {
  const a = s.agency;
  num(x.cash, 0, 99999999, '보유 자금'); num(x.reputation, 0, 100, '명성'); num(x.office, 0, OFFICES.length - 1, '사무실'); num(x.grade, 0, GRADES.length - 1, '성장 단계');
  if (x.name !== undefined) { const name = word(x.name, 20, '이름'); uniqueAgency(s, name, 'me'); a.name = name; }
  if (x.agent !== undefined) s.agent.name = word(x.agent, 12, '에이전트 이름');
  if (x.logo !== undefined) { image(x.logo, '로고'); a.logo = x.logo || 'm1'; }
  // 자금은 장부에 남겨 잔액과 기록이 어긋나지 않게 한다
  if (x.cash !== undefined) post(s, `edit:${nextId(s, 'e')}`, '에디터 조정', Math.round(x.cash) - a.cash, '에디터 자금 조정');
  if (x.reputation !== undefined) a.reputation = Math.round(x.reputation * 10) / 10;
  if (x.office !== undefined) { const o = OFFICES[x.office], n = seated(s, 'home').length; if (x.office < HQ && hasBranch(s)) fail('해외 지사를 먼저 철수해야 사무실을 줄일 수 있습니다.'); if (n > o.clients) fail(`${o.name}의 정원은 ${o.clients}명입니다. 지금 ${n}명을 맡고 있습니다.`); a.office = x.office; s.done[`office-lv${x.office}`] = true; }
  if (x.grade !== undefined) { s.legacy.grade = x.grade; s.legacy.top = Math.max(s.legacy.top, x.grade); }
}
function setRules(s: GameState, x: Partial<LeagueRules>) {
  if (x.games !== undefined && !GAME_COUNTS.includes(x.games)) fail(`경기 수는 ${GAME_COUNTS.join(', ')}경기 가운데 고를 수 있습니다.`);
  num(x.foreign, 0, 6, '외국인 선수'); num(x.rounds, 5, 11, '드래프트 라운드'); num(x.faHigh, 1, 12, '고졸 FA'); num(x.faCollege, 1, 12, '대졸 FA'); num(x.faAgain, 1, 8, 'FA 재자격');
  const now: LeagueRules = { ...RULES_BASE, ...s.rules, ...x }, diff = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== RULES_BASE[k as keyof LeagueRules]));
  if (Object.keys(diff).length) s.rules = diff; else delete s.rules;
  setClubs(s);
  // 개막 전이면 올해 일정부터, 시즌 중이면 내년 일정부터 바뀐 경기 수를 쓴다
  if (x.games !== undefined && s.date < openingDay(s) && !s.schedule.some((g) => g.done)) s.schedule = makeSchedule(s, s.year);
}

const POSITIONS: Position[] = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
/** 수정 하나를 s에 적용한다. s는 버려도 되는 사본이어야 한다 */
export function applyEdit(s: GameState, e: Edit) {
  switch (e.t) {
    case 'player': for (const id of e.ids) setPlayer(s, alive(s, id), e.set); break;
    case 'shift': for (const id of e.ids) {
      const p = alive(s, id), b = e.by, c = p.contract, up = (v: number, d: number, lo: number, hi: number) => clamp(Math.round(v + d), lo, hi);
      num(b.ovr, -50, 50, 'OVR 변화'); num(b.pot, -50, 50, 'POT 변화'); num(b.fame, -100, 100, '인지도 변화'); num(b.salaryPct, -90, 500, '연봉 변화(%)');
      setPlayer(s, p, { ...(b.ovr ? { ovr: up(p.ovr, b.ovr, 20, 99) } : {}), ...(b.pot ? { pot: up(p.pot, b.pot, 20, 99) } : {}), ...(b.fame ? { fame: up(p.fame, b.fame, 0, 100) } : {}), ...(c && b.salaryPct ? { salary: Math.max(leagueOf(c.teamId)?.min ?? MIN_SALARY, tidy(c.salary * (1 + b.salaryPct / 100))) } : {}), ...(c && b.endYear ? { endYear: b.endYear } : {}) });
    } break;
    case 'new': {
      num(e.age, 15, 50, '나이'); num(e.ovr, 28, 92, 'OVR'); num(e.pot, 20, 99, 'POT');
      if (!POSITIONS.includes(e.pos)) fail('포지션을 골라 주세요.');
      if (s.players[e.id]) fail('이미 있는 선수입니다.');
      const p = makePlayer(s, new Set(), { pos: e.pos, age: e.age, ovr: e.ovr, pot: e.pot });
      Object.assign(p, { id: e.id, name: word(e.name, 30, '이름'), custom: true, status: '무소속', lastOvr: p.ovr });
      s.players[p.id] = p;
      move(s, p, e.to); assignFaces(s);
      break;
    }
    case 'move': for (const id of e.ids) move(s, alive(s, id), e.to, e.salary, e.endYear); break;
    case 'fa': for (const id of e.ids) { const p = alive(s, id); if (p.status !== '프로' || p.nationality !== '대한민국') fail(`${p.name}: 국내 구단의 한국 선수만 FA로 바꿀 수 있습니다.`); stop(s, p); closeLine(s, p); declareFa(s, p); } break;
    case 'retire': for (const id of e.ids) { const p = alive(s, id), mine = p.agencyId === 'me'; stop(s, p); closeLine(s, p); onRetire(s, p, mine); if (mine) leave(s, p, '은퇴'); endCareer(p); for (const k of ['overseas', 'minor', 'school', 'homeTeam', 'watch', 'duty'] as const) delete p[k]; } break;
    case 'del': for (const id of e.ids) dropPlayer(s, one(s, id)); break;
    case 'agent': for (const id of e.ids) setAgent(s, alive(s, id), e.to, e.fee, e.years); break;
    case 'club': {
      const { cap, fame, grow, ...x } = e.set, t = s.teams[e.id];
      num(cap, 100000, 99999999, '구단 예산'); num(fame, 0, 100, '명성'); num(grow, 0, 100, '육성 능력');
      if (Object.keys(x).length) patchInto(s, { type: 'baseball-agent-roster', players: [], [TEAM[e.id] || FUT_CLUB[e.id] ? 'teams' : abroadClub(e.id) ? 'overseas' : 'indie']: [{ id: e.id, ...x }] });
      if (t) { if (cap !== undefined) t.cap = Math.round(cap); if (fame !== undefined) t.fame = fame; if (grow !== undefined) t.grow = grow; }
      break;
    }
    case 'league': patchInto(s, { type: 'baseball-agent-roster', players: [], leagues: [{ id: e.id, ...e.set }] }); break;
    case 'rules': setRules(s, e.set); break;
    case 'cap': num(e.pct, -50, 100, '샐러리캡 변화(%)'); for (const t of Object.values(s.teams)) t.cap = Math.round((t.cap * (1 + e.pct / 100)) / 1000) * 1000; break;
    case 'agency': setAgency(s, e.set); break;
    case 'rival': setRival(s, e.id, e.set); break;
    case 'rivalNew': {
      if (s.rivals.length >= 60) fail('경쟁 에이전시는 60곳까지 만들 수 있습니다.');
      s.rivals.push({ id: e.id, name: '', reputation: 25, prevReputation: 25, cash: 10000, specialty: '종합', negotiation: 45, style: '안정적', feats: emptyFeats(), base: newBase(emptyFeats()), founded: s.year } as unknown as RivalAgency);
      setRival(s, e.id, e.set); s.rivals.at(-1)!.prevReputation = s.rivals.at(-1)!.reputation; fillRivals(s);
      break;
    }
    case 'restore': { const slot = s.slot; for (const k of Object.keys(s)) delete (s as unknown as Record<string, unknown>)[k]; Object.assign(s, structuredClone(e.state), { slot }); break; }
    case 'patch': if (e.fresh) clearPatch(s); patchInto(s, e.patch, { create: e.create }); break;
  }
  setClubs(s);
}
/** 원본에 수정을 차례로 적용한 사본 */
export function replay(base: GameState, list: Step[]): GameState { const s = structuredClone(base); setClubs(s); for (const x of list) applyEdit(s, x.e); return s; }

/** 이 항목에 한 수정을 모두 뺀다. 여럿을 함께 바꾼 수정에서는 이 항목만 빠진다 */
export function dropEdits(list: Step[], id: string): Step[] {
  return list.flatMap((x): Step[] => {
    const e = x.e;
    if ('ids' in e) { const ids = e.ids.filter((y) => y !== id); return ids.length ? [ids.length === e.ids.length ? x : { ...x, e: { ...e, ids } }] : []; }
    if (e.t === 'patch') return [{ ...x, e: { ...e, patch: { ...e.patch, players: (e.patch.players ?? []).filter((p: PatchPlayer) => p.id !== id) } } }];
    return ('id' in e && e.id === id) || (e.t === 'agency' && id === 'me') ? [] : [x];
  });
}

/* ---------- 변경 전후 비교 ---------- */
type Facts = Record<string, string | number>;
export function playerFacts(s: GameState, p: Player): Facts {
  const c = p.contract, r = p.ratings as unknown as Record<string, number>;
  return {
    이름: p.name, 나이: ageOf(s, p), 국적: p.nationality, 등번호: numberOf(p), 포지션: p.pos, 투타: p.hand, 상태: p.faMarket ? 'FA' : p.status, 소속: p.school?.name ?? placeName(placeOf(p) || FREE), ...(p.status === '프로' ? { 엔트리: p.squad } : {}),
    OVR: p.ovr, POT: p.pot, ...Object.fromEntries(ratingKeys(p).map(([k, l]) => [l, Math.round(r[k])])), 연봉: c ? won(c.salary) : '없음', '계약 기간': c ? `${c.startYear}~${c.endYear}` : '없음', 계약금: won(c?.bonus ?? 0), 인센티브: won(c?.incentive ?? 0),
    인지도: p.fame, '시장 가치': won(marketValue(s, p)), '1군 시즌': p.service, 'FA 자격': faLeft(p) ? `${faLeft(p)}시즌 남음` : '취득', '군 복무': dutyOf(s, p), 부상: p.injury ? `${p.injury.name} ${diffDays(s.date, p.injury.until)}일` : '없음',
    에이전시: agencyOf(s, p.agencyId), '에이전트 수수료': p.agent ? `${p.agent.fee}%` : '없음', 사진: p.photo ? `직접 등록 ${p.photo.length}` : '기본',
  };
}
export const agencyOf = (s: GameState, id: string | null) => (id === 'me' ? s.agency.name : id === 'overseas' ? '해외 에이전시' : s.rivals.find((r) => r.id === id)?.name ?? '없음');
const mark = (v?: string) => (v?.startsWith('data:') ? `직접 등록 ${v.length}` : '기본');
export interface Change { id: string; kind: '선수' | '구단' | '리그' | '에이전시'; name: string; rows: [string, string | number, string | number][]; note?: string }
export function compare(a: GameState, b: GameState): Change[] {
  const out: Change[] = [];
  const put = (id: string, kind: Change['kind'], name: string, x: Facts, y: Facts) => {
    const rows = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]).map((k): Change['rows'][number] => [k, String(x[k] ?? '없음').replace(/^(직접 등록) \d+$/, '$1'), String(y[k] ?? '없음').replace(/^(직접 등록) \d+$/, '$1')]);
    if (rows.length) out.push({ id, kind, name, rows });
  };
  for (const [id, q] of Object.entries(b.players)) { const p = a.players[id]; if (p) put(id, '선수', p.name, playerFacts(a, p), playerFacts(b, q)); else out.push({ id, kind: '선수', name: q.name, rows: [], note: `새로 추가, ${placeName(placeOf(q) || FREE)} ${q.pos} OVR ${q.ovr}` }); }
  for (const [id, p] of Object.entries(a.players)) if (!b.players[id]) out.push({ id, kind: '선수', name: p.name, rows: [], note: '로스터에서 제거' });
  const clubs = (s: GameState) => {
    setClubs(s);
    return Object.fromEntries([...TEAMS.map((t) => [t.id, { 이름: t.name, '짧은 이름': t.short, 연고지: t.city, 구장: t.stadium, 색상: t.color, 로고: mark(s.clubLogos?.[t.id]), '구단 예산': won(s.teams[t.id].cap), 명성: s.teams[t.id].fame ?? 50, '육성 능력': s.teams[t.id].grow ?? 50 }]),
      ...[...FUT_CLUBS, ...Object.values(OVERSEAS).filter((c) => isOpen(c.league)), ...FARM_CLUBS].map((c) => [c.id, { 이름: c.name, '짧은 이름': c.short, 색상: c.color, 로고: mark(s.clubLogos?.[c.id]) }]), ...INDIE_IDS.map((id, i) => [id, { 이름: INDIE[i], 로고: mark(s.clubLogos?.[id]) }])]) as Record<string, Facts>;
  };
  const leagues = (s: GameState): Record<string, Facts> => { setClubs(s); return Object.fromEntries(leagueList().map(([id, name]) => [id, { 이름: name, 로고: mark(s.clubLogos?.[id]), ...(id === 'KPB' ? { '경기 수': RULES.games, '외국인 선수': RULES.foreign, '드래프트 라운드': RULES.rounds, '고졸 FA': RULES.faHigh, '대졸 FA': RULES.faCollege, 'FA 재자격': RULES.faAgain } : {}) }])); };
  const cx = clubs(a), lx = leagues(a), cy = clubs(b), ly = leagues(b);
  for (const id in cy) put(id, '구단', String(cx[id].이름), cx[id], cy[id]);
  for (const id in ly) put(id, '리그', String(lx[id].이름), lx[id], ly[id]);
  const mine = (s: GameState): Facts => ({ 이름: s.agency.name, 에이전트: s.agent.name, 로고: s.agency.logo?.startsWith('data:') ? mark(s.agency.logo) : s.agency.logo ?? '', '보유 자금': won(s.agency.cash), 명성: s.agency.reputation, 사무실: OFFICES[s.agency.office].name, '성장 단계': GRADES[s.legacy.grade].name });
  put('me', '에이전시', a.agency.name, mine(a), mine(b));
  const rival = (r: RivalAgency): Facts => ({ 이름: r.name, 로고: r.logo?.startsWith('data:') ? mark(r.logo) : r.logo ?? '', 본사: r.region, '보유 자금': won(r.cash), 명성: r.reputation, 협상력: r.negotiation, '발굴 능력': r.scouting, '전문 분야': r.specialty, 성향: r.style });
  for (const r of b.rivals) { const o = a.rivals.find((x) => x.id === r.id); if (o) put(r.id, '에이전시', o.name, rival(o), rival(r)); else out.push({ id: r.id, kind: '에이전시', name: r.name, rows: [], note: '새로 추가' }); }
  for (const w of b.world.agencies) { const o = a.world.agencies.find((x) => x.id === w.id); if (o) put(w.id, '에이전시', o.name, { 이름: o.name, 명성: o.reputation }, { 이름: w.name, 명성: w.reputation }); }
  return out;
}
/** 편집할 수 있는 리그 [코드, 지금 이름] */
export const leagueList = (): [string, string][] => [['KPB', HOME.KPB], ['FUT', HOME.FUT], ...Object.values(LEAGUES).filter((L) => isOpen(L.id)).map((L): [string, string] => [L.id, L.name]), ['APDL', FARM_NAME.APDL], ['JDL', FARM_NAME.JDL], ['TDL', FARM_NAME.TDL]];

/* ---------- 저장 ---------- */
const NEED: [string, (p: Player) => boolean, number][] = [['선발투수', (p) => p.pos === 'SP', 5], ['구원투수', (p) => p.pos === 'RP', 6], ['포수', (p) => p.pos === 'C', 2], ['내야수', (p) => ['1B', '2B', '3B', 'SS'].includes(p.pos), 6], ['외야수', (p) => ['LF', 'CF', 'RF'].includes(p.pos), 4]];
/** 저장하면 경기를 치를 수 없는 문제 */
export function problems(s: GameState): string[] {
  return TEAMS.flatMap((t) => { const l = Object.values(s.players).filter((p) => p.status === '프로' && p.teamId === t.id); return NEED.flatMap(([name, is, n]) => { const c = l.filter(is).length; return c < n ? [`${t.name}: ${name} ${c}명 (${n}명 이상 필요)`] : []; }); });
}
/** 수정 내역을 남기고 저장할 상태를 만든다 */
export function finish(s: GameState, list: Step[], at: string): GameState {
  const g = structuredClone(s);
  assignFaces(g); ensureRelations(g);
  g.edits = [{ at, d: g.date, list: list.map((x) => x.label).slice(0, 60) }, ...(g.edits ?? [])].slice(0, 20);
  return g;
}

/** 선수 한 명을 바로 고친다 */
export function editPlayer(s: GameState, id: string, e: PlayerSet): Result {
  const p = s.players[id];
  if (!p || p.status === '은퇴') return { ok: false, msg: '편집할 수 없는 선수입니다.' };
  const t = structuredClone(p);
  try { setPlayer(s, p, e); } catch (err) { s.players[id] = Object.assign(p, t); return { ok: false, msg: (err as Error).message }; }
  return { ok: true, msg: `${p.name} 선수를 편집했습니다.` };
}
