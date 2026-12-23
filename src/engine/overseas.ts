/** 해외 진출: 구단 평가, 포스팅, 해외 시즌, 복귀 */
import type { BatRatings, ClubOffer, GameState, PitRatings, Player } from './types';
import { LEAGUES, OVERSEAS_CLUBS, leagueOf, type LeagueId } from './data/overseas';
import { teamName } from './data/teams';
import {
  addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, gauss, hash01, isPitcher, josa, nextId, range, teamSkill, tidy, weekday, won,
} from './util';
import { marketSalary, valueOvr } from './value';
import { emptyBat, emptyPit, lineText } from './stats';
import { quickBat, quickPit } from './sim';
import { feeOf, post } from './finance';
import { effect } from './founding';
import { hasNeed } from './needs';
import { createNegotiation, FIRST_OFFER, npcOverseas } from './negotiation';
import type { Result } from './recruiting';
import { recordAward } from './legacy';
import { settleWorld } from './world';
import { addClubRel, clubRel } from './relations';

const no = (msg: string): Result => ({ ok: false, msg });
export const POSTING_SEASONS = 7;
export const POSTING_DAYS = 30;

export function overseasInterest(s: GameState, p: Player, clubId: string): number {
  const L = leagueOf(clubId)!;
  const age = ageOf(s, p);
  return Math.round(clamp(50 + (valueOvr(p) - L.need) * 6 - Math.max(0, age - 29) * 5 + (hash01(clubId + p.id + s.year) - 0.5) * 24, 0, 98));
}
export const MIN_INTEREST = 38;

export function overseasOffer(s: GameState, p: Player, clubId: string, power: number): ClubOffer | null {
  const interest = overseasInterest(s, p, clubId);
  if (interest < MIN_INTEREST) return null;
  const L = leagueOf(clubId)!;
  const ceiling = Math.max(L.min, marketSalary(s, p) * L.mult * (0.8 + interest / 260) * range(s, 0.93, 1.09)) * power;
  const maxYears = ageOf(s, p) >= 32 ? Math.min(2, L.years) : L.years;
  const years = Math.max(1, maxYears - (chance(s, 0.4) ? 1 : 0));
  const total = ceiling * range(s, ...FIRST_OFFER) * years;
  const salary = Math.max(L.min, tidy((total * 0.88) / years));
  return {
    teamId: clubId, interest, salary, years, bonus: Math.max(0, tidy(total - salary * years)), incentive: 0, ceiling: Math.round(Math.max(ceiling, salary * 1.04)), maxYears,
    final: false, agreed: false, expires: addDays(s.date, Math.round(range(s, 20, 40))),
  };
}

/** 리그별 현지 평가 */
export function outlook(s: GameState, p: Player): { league: LeagueId; name: string; label: string; clubs: number }[] {
  return (Object.keys(LEAGUES) as LeagueId[]).map((league) => {
    const list = OVERSEAS_CLUBS.filter((c) => c.league === league).map((c) => overseasInterest(s, p, c.id));
    const clubs = list.filter((v) => v >= MIN_INTEREST).length;
    return { league, name: LEAGUES[league].name, clubs, label: clubs >= list.length * 0.7 ? '높음' : clubs ? '보통' : '없음' };
  });
}

/** 포스팅을 신청할 수 없는 이유 */
export function postingBlock(s: GameState, p: Player): string | null {
  const md = s.date.slice(5);
  if (p.status !== '프로' || p.nationality !== '대한민국') return '국내 구단 소속 선수만 가능';
  if (p.service < POSTING_SEASONS) return `1군 ${POSTING_SEASONS - p.service}시즌 더 필요`;
  if (md < '11-10' || md > '12-15') return '11월 10일~12월 15일에 가능';
  if (!p.contract || p.contract.startYear > s.year || p.nextContract) return '다음 시즌 계약을 이미 체결함';
  if (s.done[`posting:${p.id}:${s.year}`]) return '올해 이미 신청함';
  return s.agency.ap < 2 ? '활동력 부족' : null;
}
export function postingChance(s: GameState, p: Player): number {
  const left = Math.max(0, (p.contract?.endYear ?? s.year) - s.year);
  return clamp(0.72 - left * 0.14 + s.agency.reputation / 300 + effect.club(s) / 2 + teamSkill(s) / 500 + (p.favorUntil && p.favorUntil >= s.date ? 0.1 : 0) + (clubRel(s, p.teamId) - 50) / 250, 0.15, 0.92);
}
export function requestPosting(s: GameState, pid: string): Result {
  const p = s.players[pid];
  if (p?.agencyId !== 'me') return no('소속 선수가 아닙니다.');
  const b = postingBlock(s, p);
  if (b) return no(b);
  s.agency.ap -= 2;
  s.done[`posting:${p.id}:${s.year}`] = true;
  if (p.rel?.promise?.kind === 'abroad') { delete p.rel.promise; addTrust(p, 3); }
  addClubRel(s, p.teamId, -2);
  const club = teamName(p.teamId);
  if (!chance(s, postingChance(s, p))) {
    addTrust(p, 1);
    addNews(s, '계약', `${club}, ${p.name} 포스팅 불허`, '구단은 다음 시즌 전력 구상에 꼭 필요한 선수라고 밝혔다.', { playerId: p.id });
    return no(`${josa(club, '이/가')} 포스팅을 허락하지 않았습니다. 내년에 다시 신청할 수 있습니다.`);
  }
  // 원소속구단과 진행하던 연봉 협상은 포스팅 기간 동안 멈춘다
  s.negotiations.forEach((n) => { if (n.playerId === pid && n.status === '진행') n.status = '종료'; });
  const n = createNegotiation(s, p, '해외', s.year + 1);
  addTrust(p, hasNeed(s, p, 'abroad') ? 7 : 4);
  addNews(s, '계약', `${p.name}, 해외 진출 포스팅 공시`, `${josa(club, '이/가')} 해외 진출을 허락했다. 협상 기한은 ${n.deadline}이다.`, { playerId: p.id });
  return { ok: true, msg: `포스팅이 승인됐습니다. ${POSTING_DAYS}일 동안 해외 구단과 협상할 수 있습니다. 첫 제안 ${n.offers.length}건.` };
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
    if (p.agencyId === 'me' || p.nationality !== '대한민국' || ageOf(s, p) > 32) continue;
    const v = valueOvr(p);
    const fa = p.status === '무소속' && p.faMarket && v >= 77 && chance(s, 0.22);
    const posted = p.status === '프로' && p.service >= POSTING_SEASONS && !p.nextContract && !!p.contract && p.contract.startYear <= s.year && v >= 81 && chance(s, 0.12);
    if (fa || posted) npcOverseas(s, p, posted);
  }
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
    const { level } = leagueOf(p.overseas)!;
    const share = clamp(0.5 + (p.ovr - level) * 0.07, 0.15, 1);
    if (p.pos === 'SP') {
      const starts = chance(s, share) ? (chance(s, 0.2) ? 2 : 1) : 0;
      for (let i = 0; i < starts; i++) {
        const l = (p.osPit ??= emptyPit()), before = l.er;
        quickPit(s, p.ratings as PitRatings, Math.round(range(s, 13, 20)), 1, 1, level - 4 - p.form, l);
        const er = l.er - before;
        if (chance(s, er <= 1 ? 0.6 : er <= 3 ? 0.35 : 0.08)) l.w++; else if (chance(s, er <= 1 ? 0.12 : er <= 3 ? 0.4 : 0.75)) l.l++;
      }
    } else if (isPitcher(p)) {
      for (let i = 0; i < 3; i++) if (chance(s, share)) {
        const l = (p.osPit ??= emptyPit()), before = l.er;
        quickPit(s, p.ratings as PitRatings, 3, 1, 0, level - 4 - p.form, l);
        if (l.er === before) { if (chance(s, p.ovr >= level + 5 ? 0.45 : 0.08)) l.sv++; else if (chance(s, 0.3)) l.hld++; } else if (chance(s, 0.13)) l.l++;
      }
    } else for (let i = 0; i < 6; i++) if (chance(s, share)) quickBat(s, p.ratings as BatRatings, p.form, chance(s, 0.35) ? 5 : 4, 1, level, (p.osBat ??= emptyBat()));
    if (chance(s, 0.011)) hurt(p);
  }
}

/** 시즌 결산 때 해외 성적을 커리어에 보관한다 (settleSeason에서 연 1회 호출) */
export function settleOverseas(s: GameState) {
  const abroad = Object.values(s.players).filter((p) => playing(s, p)), wins = settleWorld(s, abroad);
  for (const p of abroad) {
    const awards = wins.get(p.id) ?? [];
    for (const a of awards) {
      p.awards.push(`${s.year} ${a}`);
      recordAward(s, p, a);
      if (p.agencyId === 'me') { addReputation(s, a.endsWith('MVP') ? 6 : 2); addTrust(p, 2); }
      addNews(s, '선수', `${p.name}, ${a} 수상`, `${teamName(p.overseas)}에서 이룬 성과다.`, { playerId: p.id });
    }
    const c = p.contract!, club = teamName(p.overseas);
    const met = p.osBat ? p.osBat.pa >= 400 : p.osPit ? (p.pos === 'SP' ? p.osPit.outs >= 360 : p.osPit.g >= 45) : false;
    if (p.agencyId === 'me') {
      if (c.incentive && met && p.agent) post(s, `inc:${p.id}:${s.year}`, '인센티브 수수료', feeOf(c.incentive, p.agent.fee), `${p.name} ${s.year} 인센티브 ${won(c.incentive)} 달성`, p.id);
      addNews(s, '선수', `${p.name}, ${club}에서 시즌 마감`, p.osBat || p.osPit ? `${lineText(p.osBat, p.osPit)}.` : '부상과 경쟁으로 경기에 나서지 못했다.', { playerId: p.id });
      if (met) { addTrust(p, 2); addReputation(s, 1); }
    }
    p.career.push({
      year: s.year, ovr: p.ovr, teamId: null, overseas: p.overseas, regDays: 0, salary: c.salary, awards,
      ...(p.osBat ? { osBat: p.osBat } : {}), ...(p.osPit ? { osPit: p.osPit } : {}),
    });
    p.fame = Math.round(clamp(p.fame + (met ? 5 : -2), 1, 100));
    delete p.osBat; delete p.osPit;
  }
}

/** 해외 계약이 끝난 선수는 FA 신분으로 국내 시장에 돌아온다 */
export function returnHome(s: GameState, toFree: (s: GameState, p: Player) => void) {
  for (const p of Object.values(s.players)) {
    if (p.status !== '해외' || !p.contract || p.contract.endYear > s.year) continue;
    const club = teamName(p.overseas);
    p.formerTeam = p.homeTeam; p.faMarket = true;
    delete p.overseas; delete p.homeTeam;
    toFree(s, p);
    addNews(s, '계약', `${p.name}, ${josa(club, '과/와')} 계약 만료`, 'FA 신분으로 새 팀을 찾는다. 국내 구단과 해외 구단 모두 협상할 수 있다.', { playerId: p.id });
  }
}
