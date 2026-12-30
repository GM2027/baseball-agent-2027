/** 해외 진출: 구단 평가, 포스팅, 해외 시즌, 복귀 */
import { queueScene } from './data/visuals';
import type { BatRatings, ClubOffer, GameState, PitRatings, Player } from './types';
import { LEAGUES, OVERSEAS_CLUBS, leagueOf, type LeagueId } from './data/overseas';
import { teamName } from './data/teams';
import { farmWhen, clubAt, FARM } from './data/farm';
import { farmCut, farmOffer, farmPrize, graduating } from './minors';
import {
  addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, clients, gauss, isPitcher, josa, nextId, range, teamSkill, tidy, weekday, won,
} from './util';
import { leagueSalary, valueOvr } from './value';
import { emptyBat, emptyPit, lineText } from './stats';
import { abroadAt, at as stage, quickBat, quickPit, swingOf } from './sim';
import { ENV } from './data/env';
import { feeOf, post } from './finance';
import { effect, power } from './founding';
import { hasNeed } from './needs';
import { createNegotiation, FIRST_OFFER, firstShare, npcOverseas } from './negotiation';
import type { Result } from './recruiting';
import { recordAward } from './legacy';
import { settleWorld } from './world';
import { ABROAD_FROM, abroadShut, canMove, MIN_INTEREST, overseasInterest, richness, scouting } from './interest';
import { isNative } from './foreign';
import { awayWish, landLine, landOrder } from './taste';
import { pioneer } from './trip';
import { served } from './intl';
import { payIncentives, playMet } from './options';
import { exitCase } from './cases';
import { addClubRel, clubRel } from './relations';
import { tagPay } from './desk';
import { endTrip, homeLine } from './trip';

const no = (msg: string): Result => ({ ok: false, msg });
export const POSTING_SEASONS = 7;
export const POSTING_DAYS = 30;

export function overseasOffer(s: GameState, p: Player, clubId: string, power: number): ClubOffer | null {
  const interest = overseasInterest(s, p, clubId);
  const L = leagueOf(clubId)!;
  if (abroadShut(s, p) || !canMove(p, L)) return null;
  // 1군 자리가 없으면 하부리그 자리를 살핀다
  if (interest < MIN_INTEREST) return farmOffer(s, p, clubId);
  const ceiling = Math.max(L.min, leagueSalary(s, p, L) * (0.8 + interest / 260) * range(s, 0.93, 1.09) * richness(clubId)) * power * (p.agencyId === 'me' ? (1 + (clubRel(s, clubId) - 50) * 0.0007) * tagPay(s, clubId, '해외') : 1);
  const maxYears = ageOf(s, p) >= 32 ? Math.min(2, L.years) : L.years;
  const years = Math.max(1, maxYears - (chance(s, 0.4) ? 1 : 0));
  const total = ceiling * (p.agencyId === 'me' ? firstShare(s, 'abroad', interest) : range(s, ...FIRST_OFFER)) * years;
  const salary = Math.max(L.min, tidy((total * (L.opts.includes('bonus') ? 0.88 : 1)) / years));
  return {
    teamId: clubId, interest, salary, years, bonus: Math.max(0, tidy(total - salary * years)), incentive: 0, ceiling: Math.round(Math.max(ceiling, salary * 1.04)), maxYears,
    final: false, agreed: false, expires: addDays(s.date, Math.round(range(s, 20, 40))),
  };
}

/** 리그별 현지 평가 */
export function outlook(s: GameState, p: Player): { league: LeagueId; name: string; label: string; clubs: number }[] {
  if (abroadShut(s, p)) return [];
  return (Object.keys(LEAGUES) as LeagueId[]).filter((league) => canMove(p, LEAGUES[league])).map((league) => {
    const list = OVERSEAS_CLUBS.filter((c) => c.league === league && scouting(p, c.id)).map((c) => overseasInterest(s, p, c.id));
    const clubs = list.filter((v) => v >= MIN_INTEREST).length;
    return { league, name: LEAGUES[league].name, clubs, label: clubs >= list.length * 0.7 ? '높음' : clubs ? '보통' : '없음' };
  });
}

/** 병역을 마치지 않은 선수가 해외로 떠날 수 없는 나이. 병역 제도의 마감과 같다 */
const MIL_LAST = 28;
/** 포스팅을 신청할 수 없는 이유 */
export function postingBlock(s: GameState, p: Player): string | null {
  const md = s.date.slice(5);
  if (p.status !== '프로' || p.nationality !== '대한민국') return '국내 구단 소속 선수만 가능';
  if (abroadShut(s, p)) return ABROAD_FROM;
  if (p.duty?.until) return '군 복무 중';
  if (ageOf(s, p) >= MIL_LAST && !served(s, p)) return '병역을 마친 뒤 가능';
  if (p.service < POSTING_SEASONS) return `1군 ${POSTING_SEASONS - p.service}시즌 더 필요`;
  if (md < '11-10' || md > '12-15') return '11월 10일~12월 15일에 가능';
  if (!p.contract || p.contract.startYear > s.year || p.nextContract) return '다음 시즌 계약을 이미 체결함';
  if (s.done[`posting:${p.id}:${s.year}`]) return '올해 이미 신청함';
  return s.agency.ap < 2 ? '활동력 부족' : null;
}
export function postingChance(s: GameState, p: Player): number {
  if (p.contract?.post && p.contract.teamId === p.teamId) return 1; // 계약서에 해외 진출을 허용하기로 적었다
  const left = Math.max(0, (p.contract?.endYear ?? s.year) - s.year);
  return clamp(0.72 - left * 0.14 + s.agency.reputation / 300 + effect.club(s) / 2 + teamSkill(s) / 500 + (p.favorUntil && p.favorUntil >= s.date ? 0.1 : 0) + (clubRel(s, p.teamId) - 50) / 250, 0.15, 0.92);
}
/** to는 공시를 낼 리그. 정하지 않으면 미국과 일본 모두 알아본다 */
export function requestPosting(s: GameState, pid: string, to?: 'AMB' | 'JPL'): Result {
  const p = s.players[pid];
  if (p?.agencyId !== 'me') return no('소속 선수가 아닙니다.');
  const b = postingBlock(s, p);
  if (b) return no(b);
  s.agency.ap -= 2;
  s.done[`posting:${p.id}:${s.year}`] = true;
  if (p.rel?.promise?.kind === 'abroad') { delete p.rel.promise; addTrust(p, 3); }
  addClubRel(s, p.teamId, -2, `${p.name} 포스팅 요청`);
  const club = teamName(p.teamId);
  if (!chance(s, postingChance(s, p))) {
    addTrust(p, 1);
    addNews(s, '계약', `${club}, ${p.name} 포스팅 불허`, '구단은 다음 시즌 전력 구상에 꼭 필요한 선수라고 밝혔다.', { playerId: p.id, ev: 'negotiation_failed' });
    return no(`${josa(club, '이/가')} 포스팅을 허락하지 않았습니다. 내년에 다시 신청할 수 있습니다.`);
  }
  // 원소속구단과 진행하던 연봉 협상은 포스팅 기간 동안 멈춘다
  s.negotiations.forEach((n) => { if (n.playerId === pid && n.status === '진행') n.status = '종료'; });
  if (to) p.posted = { y: s.year, to };
  const n = createNegotiation(s, p, '해외', s.year + 1, to);
  if (to) addTrust(p, landOrder(s, p).filter((k) => k !== 'KR')[0] === (to === 'AMB' ? 'US' : 'JP') ? 1 : -1);
  addTrust(p, hasNeed(s, p, 'abroad') ? 7 : 4);
  addNews(s, '계약', `${p.name}, 해외 진출 포스팅 공시`, `${josa(club, '이/가')} 해외 진출을 허락했다. ${to ? `${LEAGUES[to].name}(${LEAGUES[to].country}) 모든 구단에 공시됐다. ` : ''}협상 기한은 ${n.deadline}이다.`, { playerId: p.id, ev: 'international_meeting' });
  return { ok: true, msg: `포스팅이 승인됐습니다. ${POSTING_DAYS}일 동안 해외 구단과 협상할 수 있습니다. 첫 제안 ${n.offers.length}건${n.offers.some((o) => o.farm) ? '(하부리그 계약 포함)' : ''}. 선수는 ${landLine(s, p)}.` };
}

/* ---------- 고교·대학 선수의 해외 직행: 6월 1일부터 드래프트 전날까지 ---------- */
export const DIRECT_OPEN = '06-01', DIRECT_END = '09-12';
export function directBlock(s: GameState, p: Player): string | null {
  const md = s.date.slice(5);
  if (p.agencyId !== 'me' || !graduating(p)) return '고교 3학년과 대학 4학년만 가능';
  if (abroadShut(s, p)) return ABROAD_FROM;
  return md < DIRECT_OPEN ? '6월 1일부터' : md > DIRECT_END ? '드래프트 전날까지만 가능' : s.done[`direct:${p.id}:${s.year}`] ? '올해 이미 알아봄' : s.agency.ap < 2 ? '활동력 부족' : null;
}
/** 해외 구단에 졸업반 선수를 소개하고 협상을 연다. 활동력 2. 계약은 사용자가 승인해야 체결된다 */
export function openDirect(s: GameState, pid: string): Result {
  const p = s.players[pid], b = p ? directBlock(s, p) : '선수를 찾을 수 없습니다.';
  if (b) return no(b);
  s.agency.ap -= 2; s.done[`direct:${p.id}:${s.year}`] = true;
  const n = createNegotiation(s, p, '해외', s.year + 1);
  return { ok: true, msg: n.offers.length ? `해외 구단 ${n.offers.length}곳이 제안했습니다. 9월 12일까지 협상할 수 있고, 계약하지 않으면 드래프트에 나갑니다.` : '아직 제안한 해외 구단이 없습니다. 9월 12일까지 제안을 기다리며, 계약하지 않으면 드래프트에 나갑니다.' };
}
/** 6월 1일: 졸업을 앞둔 소속 선수에게 해외 직행 길을 안내한다 */
export function directNotice(s: GameState) {
  for (const p of clients(s).filter((x) => graduating(x) && !abroadShut(s, x))) s.inbox.unshift({
    id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: `${s.year}-${DIRECT_END}`, playerId: p.id, title: `${p.name}, 해외 직행 협상 가능`,
    body: `선수는 ${landLine(s, p)}. 국내 드래프트 대신 미국과 일본의 하부리그 구단과 바로 계약할 수 있습니다. 9월 12일까지 선수 화면의 계약 관리에서 알아보세요. 계약하지 않으면 드래프트에 그대로 나갑니다.`,
    options: [{ id: 'open', label: '선수 화면 열기', primary: true }, { id: 'ok', label: '확인' }],
  });
}
/** 8월 20일: 다른 졸업반 선수 가운데 드물게 해외로 바로 가는 선수가 나온다 */
export function directOthers(s: GameState) {
  for (const p of Object.values(s.players)) if (p.agencyId !== 'me' && p.nationality === '대한민국' && graduating(p) && chance(s, 0.12 * awayWish(s, p) ** 2)) npcOverseas(s, p, '해외');
}

/** 11월 10일: 포스팅이 가능한 소속 선수 안내 */
export function postingNotice(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.agencyId !== 'me' || p.status !== '프로' || p.service < POSTING_SEASONS || !p.contract || p.contract.startYear > s.year || p.nextContract) continue;
    const o = outlook(s, p).filter((x) => x.clubs);
    if (!o.length) continue;
    s.inbox.unshift({
      id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: `${s.year}-12-15`, playerId: p.id, title: `${p.name}, 해외 진출 가능`,
      body: `${o.map((x) => `${x.name} 구단의 관심 ${x.label}`).join(', ')}. 12월 15일까지 선수 화면의 관리 탭에서 포스팅을 신청할 수 있습니다.`,
      options: [{ id: 'open', label: '선수 화면 열기', primary: true }, { id: 'ok', label: '확인' }],
    });
  }
}

/** 정상급 NPC 선수의 해외 진출 */
export function npcExodus(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.agencyId === 'me' || p.nationality !== '대한민국' || ageOf(s, p) > 32 || p.duty?.until) continue;
    // 영입 기준에 가까운 선수만 도전한다. 실제 계약은 구단의 관심도와 제안 확률이 정한다
    const v = valueOvr(p), bar = LEAGUES.JPL.bar;
    const fa = p.status === '무소속' && p.faMarket && v >= bar - 3 && chance(s, 0.4 * awayWish(s, p));
    const posted = p.status === '프로' && p.service >= POSTING_SEASONS && !p.nextContract && !!p.contract && p.contract.startYear <= s.year && v >= bar - 1 && chance(s, 0.25 * awayWish(s, p));
    // 자리를 잃은 선수도 해외에서 새 기회를 찾는다
    const again = p.status === '무소속' && !p.faMarket && !!p.career.length && v >= bar - 5 && chance(s, 0.3);
    // 지명받지 못했거나 방출된 젊은 선수는 하부리그에 도전한다
    const young = p.status === '무소속' && !p.faMarket && ageOf(s, p) <= 26 && (pioneer(p) ? chance(s, 0.75) : ageOf(s, p) <= 23 && chance(s, 0.12));
    // 1군에서 밀려난 선수는 대만에서 새로 시작하기도 한다
    const tw = p.status === '무소속' && !p.faMarket && p.service >= 1 && v >= LEAGUES.TWL.bar - 4 && v < bar - 5 && chance(s, 0.35);
    if (fa || posted || again || young || tw) npcOverseas(s, p, posted ? '해외' : fa ? 'FA' : '입단');
  }
}

/* ---------- 적응 ---------- */
const MIND: Record<Player['personality'], number> = { 낙천: 12, 성실: 8, 야심: 6, 신중: 0, 다혈질: -4, 의리: -8 };
/** 새 리그에서의 출발점. 해외 경험이 있거나 성격이 맞으면 빨리 적응한다. 같은 리그에서는 이어진다 */
export function startAdapt(p: Player, league: string) {
  if (p.adapt?.at === league) return;
  p.adapt = { at: league, v: isNative(p) ? 90 : clamp(36 + MIND[p.personality] + (p.career.some((c) => c.overseas) ? 18 : 0), 20, 80) };
}
export const adaptText = (v: number) => (v >= 75 ? '완전히 적응' : v >= 55 ? '순조로움' : v >= 40 ? '적응 중' : '낯선 환경');
/** 적응이 경기력에 주는 영향. 60이면 0 */
const settled = (p: Player) => (((p.adapt?.v ?? 60) - 60) / 40) * 2;
/** 매월 1일 */
export function monthlyAdapt(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.status !== '해외' || !p.adapt || isNative(p) || !playing(s, p)) continue;
    const was = p.adapt.v;
    p.adapt.v = Math.round(clamp(was + range(s, 2, 6) + (p.agencyId === 'me' ? power(s) / 40 + (s.partners?.some((x) => x.league === leagueOf(p.overseas)?.id) ? 1.5 : 0) : 0) - (p.injury ? 2 : 0), 0, 100) * 10) / 10;
    if (p.agencyId === 'me' && was < 75 && p.adapt.v >= 75) addNews(s, '선수', `${p.name}, 현지 적응 완료`, `${teamName(p.overseas)} 생활이 편해지면서 경기력도 안정을 찾고 있다.`, { playerId: p.id, ev: 'overseas_arrival' });
  }
}

/** 7월 15일: 기대에 크게 못 미친 선수의 중도 방출. 남은 보장 연봉의 절반을 한 번만 정산한다 */
export function midseasonCut(s: GameState, toFree: (s: GameState, p: Player) => void) {
  for (const p of Object.values(s.players)) {
    if (!playing(s, p) || isNative(p)) continue;
    if (p.minor) { if (farmCut(s, p)) dropFarm(s, p, toFree); continue; }
    const L = leagueOf(p.overseas)!, gap = L.level - valueOvr(p);
    if (gap < 4 || !chance(s, clamp(gap * 0.05, 0.2, 0.55))) continue;
    const c = p.contract!, club = teamName(p.overseas), rest = Math.round((c.salary * 0.4 + c.salary * (c.endYear - s.year)) / 2);
    if (p.osBat || p.osPit) p.career.push({ year: s.year, ovr: p.ovr, teamId: null, overseas: p.overseas, regDays: 0, salary: c.salary, awards: [], ...(p.osBat ? { osBat: p.osBat } : {}), ...(p.osPit ? { osPit: p.osPit } : {}) });
    const line = p.osBat || p.osPit ? `${lineText(p.osBat, p.osPit)}. ` : '';
    delete p.osBat; delete p.osPit;
    if (p.agencyId === 'me' && p.agent) { post(s, `cut:${p.id}:${s.year}`, '연봉 수수료', feeOf(rest, p.agent.fee), `${p.name} 방출 정산금 ${won(rest)}`, p.id); addTrust(p, -3); exitCase(s, p, c.teamId, rest); }
    if (p.agencyId === 'me') queueScene(s, 'release', p.id, { team: c.teamId });
    freeAgain(s, p, toFree);
    addNews(s, '계약', `${club}, ${p.name} 방출`, `${line}남은 보장 연봉의 절반을 받고 팀을 떠난다. ${homeLine(s, p)}`, { playerId: p.id, ev: 'player_release' });
  }
}
/** 하부리그 방출. 마이너 계약은 남은 연봉을 보장하지 않는다 */
function dropFarm(s: GameState, p: Player, toFree: (s: GameState, p: Player) => void) {
  const out = clubAt(p), club = teamName(out), line = p.minorBat || p.minorPit ? `${lineText(p.minorBat, p.minorPit)}. ` : '', mine = p.agencyId === 'me', body = `${line}하부리그 계약이라 남은 연봉은 받지 못한다. `;
  p.career.push(seasonOf(s, p, []));
  clearLines(p); freeAgain(s, p, toFree);
  if (mine) { addTrust(p, -2); queueScene(s, 'release', p.id, { team: out }); }
  addNews(s, '계약', `${club}, ${p.name} 방출`, body + homeLine(s, p), { playerId: p.id, ev: 'player_release' });
}
const seasonOf = (s: GameState, p: Player, awards: string[]): Player['career'][number] => ({
  year: s.year, ovr: p.ovr, teamId: null, overseas: p.overseas, regDays: 0, salary: p.contract!.salary, awards, ...(p.minor?.at ? { farm: p.minor.at } : {}),
  ...(p.osBat ? { osBat: p.osBat } : {}), ...(p.osPit ? { osPit: p.osPit } : {}), ...(p.minorBat ? { minorBat: p.minorBat } : {}), ...(p.minorPit ? { minorPit: p.minorPit } : {}),
});
const clearLines = (p: Player) => { delete p.osBat; delete p.osPit; delete p.minorBat; delete p.minorPit; };
export function freeAgain(s: GameState, p: Player, toFree: (s: GameState, p: Player) => void) {
  endTrip(s, p);
  if (p.homeTeam) p.formerTeam = p.homeTeam;
  // 하부리그에서 끝난 선수는 FA가 아니라 무소속으로 새 팀을 찾는다. FA로 나갔던 선수는 어디서 뛰었든 FA 신분을 지키고, 국내 프로에 입단한 적이 없으면 FA가 될 수 없다
  const k = p.trip?.back ? undefined : p.trip?.k;
  if (k === 'fa' || (!p.minor?.at && k !== 'direct' && k !== 'undrafted')) p.faMarket = true;
  delete p.overseas; delete p.homeTeam; delete p.aid;
  toFree(s, p);
}

/* ---------- 해외 시즌 ---------- */
const playing = (s: GameState, p: Player) => p.status === '해외' && !!p.contract && p.contract.startYear <= s.year && p.contract.endYear >= s.year;

/** 4~9월 매주 월요일에 지난 한 주의 성적을 더한다 */
export function overseasWeek(s: GameState, hurt: (p: Player) => void) {
  const md = s.date.slice(5);
  if (weekday(s.date) !== 1 || md < '04-05' || md > '09-30') return;
  for (const p of Object.values(s.players)) {
    if (!playing(s, p)) continue;
    p.form = Math.round(clamp(p.form * 0.7 + gauss(s, 0, 1.3), -5, 5) * 10) / 10;
    if (p.injury) continue;
    const at = p.minor?.at;
    if (at && (md > farmWhen(at).close || md < farmWhen(at).open)) continue;
    const L = leagueOf(p.overseas)!, { level } = at ? FARM[at] : L, env = at ? stage(ENV[at], level) : abroadAt(L), w = swingOf(p, s.year), form = p.form + settled(p);
    // 한 주의 경기 수. 1군은 미국 162경기, 일본 143경기, 대만 120경기를 26주에 나누어 치른다
    const week = at ? 6 : L.id === 'AMB' ? 6.2 : L.id === 'JPL' ? 5.5 : L.id === 'TWL' ? 4.6 : 5, days = Math.floor(week) + (chance(s, week % 1) ? 1 : 0);
    // 하부리그는 육성이 목적이라 뒤처진 선수도 꾸준히 내보낸다
    const share = clamp((at ? 0.65 : 0.5) + (p.ovr - level) * 0.07, at ? 0.4 : 0.15, 1), pit = () => (at ? (p.minorPit ??= emptyPit()) : (p.osPit ??= emptyPit())), bat = () => (at ? (p.minorBat ??= emptyBat()) : (p.osBat ??= emptyBat()));
    if (p.pos === 'SP') {
      const starts = chance(s, share) ? (chance(s, 0.2) ? 2 : 1) : 0;
      for (let i = 0; i < starts; i++) {
        const l = pit(), before = l.er;
        quickPit(s, p.ratings as PitRatings, form, Math.round(range(s, 13, 20)), 1, 1, env, l, w);
        const er = l.er - before;
        if (chance(s, er <= 1 ? 0.6 : er <= 3 ? 0.35 : 0.08)) l.w++; else if (chance(s, er <= 1 ? 0.12 : er <= 3 ? 0.4 : 0.75)) l.l++;
      }
    } else if (isPitcher(p)) {
      for (let i = 0; i < 3; i++) if (chance(s, share)) {
        const l = pit(), before = l.er;
        quickPit(s, p.ratings as PitRatings, form, 3, 1, 0, env, l, w);
        if (l.er === before) { if (chance(s, p.ovr >= level + 5 ? 0.45 : 0.08)) l.sv++; else if (chance(s, 0.3)) l.hld++; } else if (chance(s, 0.13)) l.l++;
      }
    } else for (let i = 0; i < days; i++) if (chance(s, share)) quickBat(s, p.ratings as BatRatings, form, chance(s, 0.35) ? 5 : 4, 1, env, bat(), w);
    if (chance(s, 0.011)) hurt(p);
  }
}

/** 시즌 결산 때 해외 성적을 커리어에 보관한다 (settleSeason에서 연 1회 호출) */
export function settleOverseas(s: GameState) {
  const abroad = Object.values(s.players).filter((p) => playing(s, p)), wins = settleWorld(s, abroad.filter((p) => !p.minor?.at));
  // 대만 리그의 수상은 한 소식으로 묶어 알리고 기록에 남긴다
  const tw = abroad.flatMap((p) => (wins.get(p.id) ?? []).filter((a) => a.startsWith('대만 리그')).map((a): [string, string, string, string] => [a.replace('대만 리그 ', ''), p.id, p.name, p.overseas!])), old = s.osLog?.find((x) => x.y === s.year);
  if (tw.length) { if (old) old.tw = tw; addNews(s, '리그', `${s.year} ${LEAGUES.TWL.name} 시상식, MVP ${tw.find((x) => x[0] === 'MVP')?.[2] ?? '없음'}`, `${tw.map(([a, , n, c]) => `${a} ${n}(${teamName(c)})`).join(', ')}.`); }
  for (const p of abroad) {
    const awards = wins.get(p.id) ?? [];
    for (const a of awards) {
      p.awards.push(`${s.year} ${a}`);
      recordAward(s, p, a);
      if (p.agencyId === 'me') { addReputation(s, a.endsWith('MVP') ? 6 : 2); addTrust(p, 2); }
      if (p.agencyId === 'me' || !isNative(p)) addNews(s, '선수', `${p.name}, ${a} 수상`, `${teamName(p.overseas)}에서 이룬 성과다.`, { playerId: p.id });
    }
    const at = p.minor?.at, club = teamName(clubAt(p)), prize = farmPrize(p);
    if (prize) { awards.push(prize); p.awards.push(`${s.year} ${prize}`); if (p.agencyId === 'me') { addReputation(s, 1); addTrust(p, 2); } addNews(s, '선수', `${p.name}, ${prize} 선정`, `${lineText(p.minorBat, p.minorPit)}. ${club}에서 좋은 시즌을 보냈다.`, { playerId: p.id }); }
    const met = playMet(p, p.osBat, p.osPit, true);
    if (p.agencyId === 'me') {
      payIncentives(s, p, p.osBat, p.osPit, true);
      addNews(s, '선수', `${p.name}, ${club}에서 시즌 마감`, p.osBat || p.osPit || p.minorBat || p.minorPit ? `${p.osBat || p.osPit ? lineText(p.osBat, p.osPit) : lineText(p.minorBat, p.minorPit)}.` : '부상과 경쟁으로 경기에 나서지 못했다.', { playerId: p.id });
      if (met) { addTrust(p, 2); addReputation(s, 1); }
    }
    p.career.push(seasonOf(s, p, awards));
    p.fame = Math.round(clamp(p.fame + (met ? 5 : at ? 0 : -2), 1, 100));
    clearLines(p);
  }
}

/** 해외 계약이 끝난 선수는 새 팀을 찾는다. 국내 구단과 언제 계약할 수 있는지는 진출 유형에 따라 다르다 */
export function returnHome(s: GameState, toFree: (s: GameState, p: Player) => void) {
  for (const p of Object.values(s.players)) {
    if (p.status !== '해외' || isNative(p) || !p.contract || p.contract.endYear > s.year) continue;
    const club = teamName(clubAt(p)), at = p.minor?.at;
    freeAgain(s, p, toFree);
    addNews(s, '계약', `${p.name}, ${josa(club, '과/와')} 계약 만료`, `${at ? (at === 'JDL' ? '무소속 신분으로 새 팀을 찾는다. ' : '마이너 FA 신분으로 새 팀을 찾는다. ') : '새 팀을 찾는다. '}${homeLine(s, p)}`, { playerId: p.id });
  }
}
