/**
 * 해외 하부리그의 계약과 이동. 선수의 소속(overseas)은 모구단으로 두고, 지금 뛰는 단계만 minor.at에 적는다. 1군이면 at이 없다.
 * 승격은 능력치와 성적으로 다투는 경쟁이라 보장되지 않는다. 숨은 성장 데이터는 하부리그 구단의 영입 판단에만 쓰고 화면에 알리지 않는다.
 */
import type { ClubOffer, GameState, Player } from './types';
import { clubAt, FARM, FARMS, farmTitle, FARM_PAY, JDL_PAY, type FarmId } from './data/farm';
import { isMajor, LEAGUES, leagueOf, OVERSEAS_CLUBS, type OpenId } from './data/overseas';
import { teamName } from './data/teams';
import { abroadShut, canRegister, NEAR, scouting } from './interest';
import { isNative } from './foreign';
import { pioneer } from './trip';
import { recordCallUp } from './legacy';
import { era, ops } from './stats';
import { ENV, envOps } from './data/env';
import { addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, hash01, isPitcher, josa, nextId, pick, range, tidy, won } from './util';
import { marketSalary } from './value';

/** 단계마다 받아 주는 나이 */
const OLDEST: Record<FarmId, number> = { AAA: 34, AA: 27, HA: 24, SA: 22, RK: 21, JDL: 29, TDL: 29 };
/** 루키 리그는 지금 기량보다 앞으로의 성장을 보고 뽑는다. 구단만 아는 기준이라 화면에 나오지 않는다 */
const RK_POT = 70;
/** 하부리그로 내려보낼 수 있는 시즌 수 */
export const OPTIONS = 3;
/** 승격에 필요한 기량은 영입 기준보다 조금 낮고, 한참 못 미치면 내려간다 */
const UP = 4, DOWN = 9;
const levels = (k: OpenId) => FARMS.filter((x) => FARM[x].of === k);
const playing = (s: GameState, p: Player) => p.status === '해외' && !!p.minor && !!p.contract && p.contract.startYear <= s.year && p.contract.endYear >= s.year;

/** 고교·대학을 졸업하는 해의 선수. 드래프트 전이라야 해외로 바로 갈 수 있다 */
export const graduating = (p: Player) => p.status === '아마추어' && !p.draft && !p.contract && p.school?.grade === (p.school?.level === '고교' ? 3 : 4);
/** 졸업반 선수를 육성선수로 데려갈 때 일본 구단이 보는 기준. 정식 2군 기준보다 낮다 */
const JDL_SCHOOL = 58;
/** 하부리그 구단이 보는 기량. 24세까지는 앞으로의 성장까지 보고 뽑는다 */
const worth = (s: GameState, p: Player) => p.ovr + (ageOf(s, p) <= 24 ? clamp((p.pot - p.ovr - 8) * 0.3, 0, 7) : 0);
/** 1군 제안을 받지 못한 무소속 선수와 졸업을 앞둔 학생 선수에게 하부리그 자리를 제안한다. 기준에 닿는 가장 높은 단계로 부른다 */
/** 포스팅으로 협상하고 있는 소속 선수. 1군 자리가 없으면 하부리그에서 시작하는 계약도 제안받는다 */
export const posted = (s: GameState, p: Player) => p.status === '프로' && p.agencyId === 'me' && (!!s.done[`posting:${p.id}:${s.year}`] || (s.date.slice(5) < '02-01' && !!s.done[`posting:${p.id}:${s.year - 1}`]));
export function farmOffer(s: GameState, p: Player, clubId: string): ClubOffer | null {
  const L = leagueOf(clubId);
  if (!L || !isMajor(L.id) || (p.status !== '무소속' && !graduating(p) && !posted(s, p)) || isNative(p) || abroadShut(s, p) || !canRegister(s, p, L) || !scouting(p, clubId)) return null;
  // 1군 기준에 가까운 선수에게는 하부리그 자리를 권하지 않는다
  if (p.ovr >= L.bar - NEAR) return null;
  const student = p.status === '아마추어', bar = (x: FarmId) => (student && x === 'JDL' ? JDL_SCHOOL : FARM[x].bar);
  // 해외로 바로 나갔던 선수는 뛰던 구단이 먼저 다시 부른다
  const again = pioneer(p) && [...p.career].reverse().find((c) => c.overseas)?.overseas === clubId ? 4 : 0;
  const age = ageOf(s, p), v = again + worth(s, p) + (hash01(`${clubId}${p.id}${s.year}farm`) - 0.5) * 5, k = levels(L.id).find((x) => v >= bar(x) && age <= OLDEST[x] + (posted(s, p) ? 5 : pioneer(p) ? 2 : 0) && (x !== 'RK' || p.pot >= RK_POT));
  if (!k) return null;
  const dev = k === 'JDL' && v < FARM.JDL.bar + 5, salary = k === 'JDL' && !dev ? JDL_PAY : FARM_PAY[k], over = v - bar(k);
  // 다른 에이전시 선수는 국내에서 훨씬 많이 받을 수 있으면 가지 않는다. 소속 선수는 제안을 보고 정한다
  if (p.agencyId !== 'me' && marketSalary(s, p) * 0.33 > salary * 2) return null;
  const years = age <= 22 ? 3 : age <= 25 ? 2 : 1, bonus = student ? tidy((k === 'RK' ? 2500 : 5000) + clamp(over, 0, 9) * (k === 'RK' ? 500 : 2200)) : tidy((age <= 22 ? 2500 : 500) + over * 350); // 졸업반은 국내 드래프트 계약금과 경쟁한다
  return {
    teamId: clubId, interest: Math.round(clamp((again ? 40 : 0) + (age <= 26 ? 42 : posted(s, p) ? 40 : 26) + over * 3 + hash01(clubId + p.pos + s.year) * 12, 0, 90)), salary, years, bonus, incentive: 0, ceiling: Math.round((salary + bonus / years) * range(s, 1.06, 1.2)), maxYears: years,
    final: false, agreed: false, expires: addDays(s.date, Math.round(range(s, 20, 40))), farm: k, up: L.min, ...(dev ? { prep: true as const } : {}), ...(k === 'AAA' || (k === 'AA' && over >= 3) ? { invite: true as const } : {}),
  };
}

/** 올해 성적이 평가를 올리거나 내리는 폭. 표본이 적으면 0 */
function run(p: Player): number {
  const b = p.minor?.at ? p.minorBat : p.osBat, l = p.minor?.at ? p.minorPit : p.osPit;
  const e = ENV[p.minor?.at ?? leagueOf(p.overseas)?.id ?? 'KBO'];
  return isPitcher(p) ? (l && l.outs >= 45 ? clamp((e.era - era(l)) * 1.4, -4, 4) : 0) : b && b.pa >= 60 ? clamp((ops(b) - envOps(e)) * 22, -4, 4) : 0;
}
const log = (s: GameState, p: Player, t: string) => { const m = p.minor!; m.log = [{ d: s.date, t }, ...(m.log ?? [])].slice(0, 12); };
function tell(s: GameState, p: Player, title: string, body: string, big = false) {
  log(s, p, title.replace(`${p.name}, `, ''));
  if (p.agencyId === 'me' || big) addNews(s, '선수', title, body, { playerId: p.id });
  if (big && p.agencyId === 'me') s.inbox.unshift({ id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, playerId: p.id, title, body, options: [{ id: 'open', label: '선수 화면 열기', primary: true }, { id: 'ok', label: '확인' }] });
}
function raise(s: GameState, p: Player, why: string) {
  const m = p.minor!, c = p.contract!, L = leagueOf(p.overseas)!, was = c.salary;
  delete m.at; m.man = true; c.salary = Math.max(c.salary, c.up ?? L.min);
  if (p.agencyId === 'me') { addTrust(p, 5); addReputation(s, 2); recordCallUp(s, p); }
  tell(s, p, `${p.name}, ${teamName(p.overseas)} 1군 승격`, `${why}${c.salary > was ? ` 계약에 정한 대로 1군에 있는 동안 연봉 ${won(c.salary)}을 받는다.` : ''}`, true);
}
/** 1군에서 내려간다. 옵션이 남지 않은 40인 명단 선수는 다른 구단이 데려갈 수 있다 */
function lower(s: GameState, p: Player) {
  const m = p.minor!, c = p.contract!, L = leagueOf(p.overseas)!, to = levels(L.id as OpenId)[0], club = teamName(p.overseas), down = (t: string, body: string) => { m.at = to; c.salary = c.low ?? c.salary; if (p.agencyId === 'me') addTrust(p, -1); tell(s, p, `${p.name}, ${t}`, body, true); };
  const used = (m.opt ??= []);
  if (L.id === 'JPL') return down(`${josa(farmTitle(to), '으로/로')} 이동`, `${josa(club, '이/가')} 2군에서 경기 감각을 되찾게 했다.`);
  if (used.includes(s.year) || used.length < OPTIONS) { if (!used.includes(s.year)) used.push(s.year); return down(`${josa(farmTitle(to), '으로/로')} 이동`, `${josa(club, '이/가')} 마이너 옵션을 사용했다. 옵션은 ${OPTIONS}시즌 가운데 ${used.length}시즌을 썼다.`); }
  if (chance(s, 0.4)) {
    const next = pick(s, OVERSEAS_CLUBS.filter((x) => x.league === L.id && x.id !== p.overseas));
    p.overseas = next.id; c.teamId = next.id;
    tell(s, p, `${p.name}, 지명할당 뒤 ${teamName(next.id)} 이적`, `마이너 옵션이 남지 않아 ${josa(club, '이/가')} 40인 명단에서 뺐고, ${josa(teamName(next.id), '이/가')} 데려갔다. 연봉과 계약 기간은 그대로다.`, true);
  } else { delete m.man; down(`지명할당 뒤 ${josa(farmTitle(to), '으로/로')}`, `데려가겠다는 구단이 없어 40인 명단에서 빠진 채 ${club}에 남는다.`); }
}
/** 5~9월 매달 1일: 능력치와 성적으로 자리를 다툰다 */
export function farmMoves(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (!playing(s, p) || p.injury) continue;
    const m = p.minor!, L = leagueOf(p.overseas)!, list = levels(L.id as OpenId), i = m.at ? list.indexOf(m.at) : -1, v = p.ovr + run(p) + range(s, -3, 3);
    if (!m.at) { if (v < L.bar - DOWN) lower(s, p); continue; }
    const at = FARM[m.at], next = i > 0 ? list[i - 1] : null, under = list[i + 1];
    if (p.contract!.prep) {
      if (v >= at.bar - 1 && chance(s, 0.5)) { delete p.contract!.prep; m.man = true; p.contract!.salary = p.contract!.low = Math.max(p.contract!.salary, JDL_PAY); if (p.agencyId === 'me') { addTrust(p, 3); addReputation(s, 0.5); } tell(s, p, `${p.name}, 정식 선수로 전환`, `${josa(teamName(p.overseas), '이/가')} 육성선수에서 지배하 선수로 등록했다. 이제 1군에 오를 수 있고 연봉은 ${won(p.contract!.salary)}이다.`, true); }
    } else if (v >= (next ? FARM[next].bar : L.bar) - UP && chance(s, next ? 0.55 : 0.4)) {
      if (!next) { raise(s, p, `${farmTitle(m.at)} 성적과 기량을 인정받았다.`); continue; }
      m.at = next; if (p.agencyId === 'me') addTrust(p, 2);
      tell(s, p, `${p.name}, ${farmTitle(next)} 승격`, `이제 ${teamName(clubAt(p))}에서 뛴다. 더 강한 상대를 만난다.`);
    } else if (under && (under !== 'RK' || ageOf(s, p) <= 22) && v < at.bar - DOWN && chance(s, 0.3)) {
      m.at = under; if (p.agencyId === 'me') addTrust(p, -1);
      tell(s, p, `${p.name}, ${josa(farmTitle(under), '으로/로')} 강등`, `${teamName(clubAt(p))}에서 다시 기회를 노린다.`);
    }
  }
}
/** 3월 25일: 스프링캠프에 초청받은 선수의 개막 1군 경쟁 */
export function springCall(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (!playing(s, p) || !p.minor!.at || !p.contract!.invite) continue;
    const L = leagueOf(p.overseas)!;
    if (!p.injury && p.ovr + range(s, -3, 3) >= L.bar - UP && chance(s, 0.5)) raise(s, p, '스프링캠프에 초청 선수로 참가해 개막 명단에 들었다.');
    else tell(s, p, `${p.name}, 스프링캠프 마치고 ${josa(farmTitle(p.minor!.at), '으로/로')}`, `${teamName(p.overseas)}의 1군 캠프에 초청받았지만 개막 명단에는 들지 못했다.`);
  }
}
/** 11월 20일: 1군에 가까운 선수를 40인 명단에 넣어 보호한다 */
export function protect(s: GameState) {
  for (const p of Object.values(s.players)) {
    const m = p.minor;
    if (!m || m.man || m.at !== 'AAA' || p.status !== '해외' || !p.contract || p.contract.endYear <= s.year || p.ovr < LEAGUES.AMB.bar - UP - 3) continue;
    m.man = true; tell(s, p, `${p.name}, 40인 명단 등록`, `${josa(teamName(p.overseas), '이/가')} 다른 구단에 빼앗기지 않도록 보호했다. 1군 승격을 보장하지는 않는다.`);
  }
}
/** 7월 15일 중도 방출 대상인지. 가장 낮은 단계에서도 밀리거나 단계에 견줘 나이가 많은 선수 */
export function farmCut(s: GameState, p: Player): boolean {
  const at = p.minor?.at;
  // 갓 입단한 어린 선수는 첫 시즌에 내보내지 않고, 육성선수는 23세까지 기다린다
  if (!at || (ageOf(s, p) <= 23 && (p.contract!.prep || p.contract!.startYear >= s.year - (pioneer(p) ? 1 : 0)))) return false;
  const last = levels(FARM[at].of).at(-1) === at, v = p.ovr + run(p);
  return (last && v < FARM[at].bar - DOWN - 2 && chance(s, 0.35)) || (ageOf(s, p) > OLDEST[at] + 1 && v < FARM[at].bar && chance(s, 0.4));
}
/** 하부리그 우수선수: 정해진 성적을 채우면 받는다 */
export function farmPrize(p: Player): string | null {
  const at = p.minor?.at, b = p.minorBat, l = p.minorPit;
  if (!at) return null;
  const part = at === 'RK' ? 0.4 : 1; // 루키 리그는 경기 수가 적다
  return (isPitcher(p) ? !!l && (p.pos === 'SP' ? l.outs >= 300 * part && era(l) <= ENV[at].era - 1.7 : l.g >= 40 * part && era(l) <= ENV[at].era - 2.4) : !!b && b.pa >= 300 * part && ops(b) >= envOps(ENV[at]) + 0.19) ? `${farmTitle(at)} 우수선수` : null;
}
/** 다음 단계로 오르거나 내려갈 가능성. 정확한 기준과 확률은 알려 주지 않는다 */
export function farmHope(s: GameState, p: Player): string {
  const m = p.minor, L = leagueOf(p.overseas); if (!m || !L || !isMajor(L.id) || !p.contract) return '';
  const list = levels(L.id), i = m.at ? list.indexOf(m.at) : -1, v = p.ovr + run(p);
  if (!m.at) return v < L.bar - DOWN + 2 ? '1군 자리가 위태롭습니다' : '1군 자리를 지키고 있습니다';
  const next = i > 0 ? FARM[list[i - 1]].bar : L.bar, name = i > 0 ? farmTitle(list[i - 1]) : '1군', d = v - (next - UP);
  return `${name} 승격 ${d >= 1 ? '가까움' : d >= -3 ? '경쟁 중' : '아직 먼 편'}${i < list.length - 1 && v < FARM[m.at].bar - DOWN + 2 ? ', 강등 위험' : ''}`;
}
/** 화면에 쓰는 지금 신분 */
export function farmStatus(p: Player): string {
  const m = p.minor, c = p.contract, jp = leagueOf(p.overseas)?.id === 'JPL';
  if (!m || !c) return '';
  return [m.at ? farmTitle(m.at) : '1군', jp ? (c.prep ? '육성선수' : '지배하 선수') : m.man ? '40인 명단' : '40인 명단 밖', ...(!jp && m.opt?.length ? [`마이너 옵션 ${m.opt.length}/${OPTIONS}시즌 사용`] : [])].join(', ');
}
