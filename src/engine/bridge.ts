/**
 * 해외 업무: 구단별 상세 정보, 쇼케이스, 현지 에이전시 제휴, 진출한 뒤의 현지 지원과 조기 복귀.
 * 어떤 일도 계약을 보장하지 않는다. 화면에는 보이는 능력치로만 계산한 값을 쓰고, 숨은 성장 값은 쓰지 않는다.
 */
import type { AidKind, GameState, Partner, Player } from './types';
import { FARM, FARMS, farmTitle } from './data/farm';
import { isMajor, LEAGUES, leagueOf, MAJORS, OVERSEAS_CLUBS, type MajorId } from './data/overseas';
import { teamName } from './data/teams';
import { abroadShut, canMove, demandText, interestParts, MIN_INTEREST, overseasInterest, richness, scouting, stageOf, STAGES } from './interest';
import { isNative } from './foreign';
import { canPay, post } from './finance';
import { freeAgain } from './overseas';
import type { Result } from './recruiting';
import { addSat } from './relations';
import { toFree } from './draft';
import { marketSalary } from './value';
import { AREA } from './world';
import { homeLine } from './trip';
import { addDays, addNews, addReputation, addTrust, addYears, ageOf, clamp, clients, diffDays, fmtShort, gauss, hash01, josa, nextId, tidy, won } from './util';

const no = (msg: string): Result => ({ ok: false, msg });

/* ---------- 구단이 보는 우리 선수 ---------- */
export interface ClubView { v: number; need: string; eye: string; budget: string; pay: [number, number]; plan: string; level: string }
export function clubView(s: GameState, p: Player, id: string): ClubView {
  const L = leagueOf(id)!, v = overseasInterest(s, p, id), eye = interestParts(s, p, id).find((x) => x.name === '스카우트 평가')!.v, rich = richness(id), top = v >= MIN_INTEREST;
  const farm = top ? null : FARMS.find((x) => FARM[x].of === L.id && p.ovr >= FARM[x].bar);
  const pay = Math.max(L.min, marketSalary(s, p) * L.mult * (0.8 + v / 260) * rich), gap = p.ovr - L.bar;
  return {
    v, need: demandText(id, p.pos, s.year), eye: eye > 3 ? '높음' : eye > -2 ? '보통' : '낮음', budget: rich > 1.03 ? '넉넉함' : rich > 0.97 ? '보통' : '빠듯함',
    pay: top ? [tidy(pay * 0.85), tidy(pay)] : [0, 0], plan: top ? (gap >= 4 ? '주전으로 쓸 계획' : gap >= 0 ? '주전 경쟁' : '백업과 번갈아 기용') : farm ? '하부리그에서 육성' : '아직 계획 없음',
    level: top ? `${L.name} 1군` : farm ? farmTitle(farm) : '기준 미달',
  };
}

/* ---------- 쇼케이스 ---------- */
export const SHOW = { cost: 600, ap: 3, max: 5, open: '10-10', close: '11-20', wait: 7, clubs: 12 };
/** 데려갈 수 있는 선수 */
export const showList = (s: GameState) => clients(s).filter((p) => (p.status === '프로' || p.status === '무소속') && p.nationality === '대한민국' && !p.injury && !p.duty?.until && ageOf(s, p) <= 34 && !abroadShut(s, p) && MAJORS.some((k) => canMove(p, LEAGUES[k])));
export function showBlock(s: GameState): string | null {
  const md = s.date.slice(5);
  if (s.show) return `${fmtShort(s.show.d)}에 열립니다`;
  if (s.shows?.some((x) => x.y === s.year)) return '올해는 이미 열었습니다';
  if (md < SHOW.open || md > SHOW.close) return '10월 10일~11월 20일에 신청';
  if (!showList(s).length) return '참가할 수 있는 선수 없음';
  return s.agency.ap < SHOW.ap ? '활동력 부족' : canPay(s, SHOW.cost) ? null : '자금 부족';
}
export function openShow(s: GameState, pids: string[]): Result {
  const why = showBlock(s), ok = new Set(showList(s).map((p) => p.id)), list = [...new Set(pids)].filter((x) => ok.has(x)).slice(0, SHOW.max);
  if (why) return no(why);
  if (!list.length) return no('참가할 선수를 고르세요.');
  s.agency.ap -= SHOW.ap;
  s.show = { d: addDays(s.date, SHOW.wait), pids: list };
  post(s, `show:${s.year}`, '행사·후원', -SHOW.cost, `해외 쇼케이스 개최, 선수 ${list.length}명`);
  return { ok: true, msg: `${fmtShort(s.show.d)}에 해외 구단 관계자를 초청한 쇼케이스를 엽니다.` };
}
const eyes = (s: GameState, p: Player) => OVERSEAS_CLUBS.filter((c) => isMajor(c.league) && canMove(p, LEAGUES[c.league]) && scouting(p, c.id)).map((c) => c.id);
const ranked = (v: number) => (v >= 75 ? '뛰어난 인상' : v >= 58 ? '좋은 평가' : v >= 42 ? '무난한 평가' : '아쉬운 평가');
/** 매일: 약속한 날이 되면 연다. 평가는 기량과 그날의 몸 상태로 갈리고, 관심이 오를 수도 내릴 수도 있다 */
export function dailyShow(s: GameState) {
  const h = s.show;
  if (!h || h.d > s.date) return;
  delete s.show;
  const men = h.pids.map((x) => s.players[x]).filter((p) => p?.agencyId === 'me' && !p.injury && (p.status === '프로' || p.status === '무소속'));
  const clubs = [...new Set(men.flatMap((p) => eyes(s, p)))].sort((a, b) => hash01(a + s.year + 'show') - hash01(b + s.year + 'show')).slice(0, SHOW.clubs);
  const rows = men.map((p) => {
    const bar = Math.min(...MAJORS.filter((k) => canMove(p, LEAGUES[k])).map((k) => LEAGUES[k].bar)), mark = Math.round(clamp(gauss(s, 52 + (p.ovr - bar) * 2.2 + p.form * 2, 11), 8, 98));
    const mine = clubs.filter((c) => eyes(s, p).includes(c)), was = new Map(mine.map((c) => [c, overseasInterest(s, p, c)]));
    p.show = { y: s.year, v: Math.round(clamp((mark - 50) / 6, -4, 7) * 10) / 10, at: clubs };
    const after = mine.map((c) => ({ c, a: was.get(c)!, b: overseasInterest(s, p, c) }));
    // 관심 단계는 한 번에 한 단계만 움직인다
    for (const x of after) if (p.watch && x.b > x.a) { const now = p.watch.st[x.c] ?? 0, to = stageOf(x.b); if (to > now) { p.watch.st[x.c] = now + 1; p.watch.log.unshift({ d: s.date, t: `${teamName(x.c)}, 쇼케이스를 본 뒤 ${STAGES[now + 1]} 단계로` }); p.watch.log.length = Math.min(10, p.watch.log.length); } }
    addTrust(p, mark >= 58 ? 2 : mark >= 42 ? 1 : 0); addSat(p, 'career', mark >= 58 ? 4 : 1);
    return { pid: p.id, name: p.name, v: mark, t: ranked(mark), up: after.filter((x) => x.b > x.a).length, down: after.filter((x) => x.b < x.a).length, ask: after.filter((x) => x.b >= MIN_INTEREST).map((x) => x.c) };
  });
  if (!rows.length) { post(s, `showx:${s.year}`, '행사·후원', SHOW.cost / 2, '해외 쇼케이스 취소, 절반 환불'); return; }
  s.shows = [{ y: s.year, d: s.date, clubs, rows }, ...(s.shows ?? [])].slice(0, 20);
  const best = [...rows].sort((a, b) => b.v - a.v)[0], asks = rows.reduce((n, r) => n + r.ask.length, 0);
  addReputation(s, 0.5);
  addNews(s, '에이전시', `${s.agency.name}, 해외 쇼케이스 개최`, `해외 구단 ${clubs.length}곳이 선수 ${rows.length}명을 지켜봤다. ${josa(best.name, '이/가')} 가장 좋은 평가를 받았다.`, { mine: true });
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 60), title: '해외 쇼케이스 결과',
    body: `${rows.map((r) => `${r.name} ${r.t}(관심 상승 ${r.up}곳, 하락 ${r.down}곳)`).join(', ')}. ${asks ? '영입을 검토하는 구단이 있습니다. 협상이나 포스팅을 열어야 제안을 받을 수 있고, 제안을 보장하지는 않습니다.' : '바로 영입을 검토하는 구단은 없었습니다.'}`,
    options: [{ id: 'ok', label: '확인', primary: true }],
  });
}

/* ---------- 현지 에이전시 제휴 ---------- */
export const PARTNER_YEARS = 2;
/** 제휴를 맺을 수 있는 현지 회사. 우리 명성과 성장 단계로 답이 정해진다 */
export function partnerList(s: GameState, k: MajorId) {
  const me = s.agency.reputation + s.legacy.grade * 6;
  return s.world.agencies.filter((a) => a.league === k).sort((a, b) => b.reputation - a.reputation).map((a) => ({ a, ok: me >= a.reputation * 0.62, cost: tidy(300 + a.reputation * 14), cut: a.reputation >= 65 ? 25 : a.reputation >= 40 ? 20 : 15, lift: Math.round((1.5 + a.reputation / 32) * 10) / 10 }));
}
export const partnerOf = (s: GameState, k: string | undefined): Partner | undefined => s.partners?.find((x) => x.league === k);
export function signPartner(s: GameState, id: string): Result {
  const w = s.world.agencies.find((a) => a.id === id), x = w && partnerList(s, w.league).find((y) => y.a.id === id);
  if (!w || !x) return no('회사를 찾을 수 없습니다.');
  if (partnerOf(s, w.league)) return no(`${AREA[w.league]}에는 이미 제휴한 회사가 있습니다.`);
  if (!x.ok) return no(`${josa(w.name, '이/가')} 우리 회사의 규모가 더 커지면 이야기하자고 답했습니다.`);
  if (s.agency.ap < 2) return no('활동력이 부족합니다.');
  if (!canPay(s, x.cost)) return no(`자금이 ${won(x.cost - s.agency.cash)} 부족합니다.`);
  s.agency.ap -= 2;
  post(s, `partner:${nextId(s, 'pa')}`, '제휴 비용', -x.cost, `${w.name} 제휴 계약금`);
  (s.partners ??= []).push({ id, league: w.league, since: s.date, end: addYears(s.date, PARTNER_YEARS), cut: x.cut, lift: x.lift });
  addNews(s, '업계', `${s.agency.name}, ${josa(w.name, '과/와')} 제휴`, `${AREA[w.league]} 구단과의 협상을 함께 준비한다. 계약 기간은 ${PARTNER_YEARS}년이다.`, { mine: true });
  return { ok: true, msg: `${josa(w.name, '과/와')} ${PARTNER_YEARS}년 제휴를 맺었습니다.` };
}
export function endPartner(s: GameState, id: string): Result {
  const x = s.partners?.find((y) => y.id === id), name = s.world.agencies.find((a) => a.id === id)?.name ?? '제휴 회사';
  if (!x) return no('제휴 중인 회사가 아닙니다.');
  s.partners = s.partners!.filter((y) => y !== x);
  return { ok: true, msg: `${josa(name, '과/와')}의 제휴를 끝냈습니다. 계약금은 돌려받지 못합니다.` };
}
/** 매일: 기간이 끝난 제휴를 정리하고 알린다. 저절로 이어지지 않는다 */
export function dailyPartners(s: GameState) {
  for (const x of s.partners ?? []) if (x.end <= s.date) {
    s.partners = s.partners!.filter((y) => y !== x);
    const name = s.world.agencies.find((a) => a.id === x.id)?.name ?? '제휴 회사';
    s.inbox.unshift({ id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 60), title: `${name} 제휴 종료`, body: `${PARTNER_YEARS}년 계약이 끝났습니다. 야구 뉴스의 해외 탭에서 다시 맺거나 다른 회사를 고를 수 있습니다.`, options: [{ id: 'ok', label: '확인', primary: true }] });
  }
}

/* ---------- 해외에서 뛰는 선수 지원 ---------- */
export const AIDS: Record<AidKind, { name: string; cost: number; ap: number; adapt: number; trust: number; sat: number; desc: string }> = {
  talk: { name: '통역과 언어 교육', cost: 80, ap: 0, adapt: 7, trust: 0.5, sat: 1, desc: '경기장과 일상에서 말이 통하게 돕습니다' },
  home: { name: '주거와 가족 지원', cost: 150, ap: 0, adapt: 4, trust: 1.5, sat: 3, desc: '집을 구하고 가족의 정착을 돕습니다' },
  visit: { name: '현지 방문 면담', cost: 250, ap: 2, adapt: 2, trust: 4, sat: 4, desc: '직접 찾아가 출전 상황과 계획을 이야기합니다' },
};
export const AID_KINDS = Object.keys(AIDS) as AidKind[];
export const AID_GAP = 90;
export function aidBlock(s: GameState, p: Player, k: AidKind): string | null {
  const at = p.aid?.[k];
  if (p.agencyId !== 'me' || p.status !== '해외' || isNative(p)) return '해외에서 뛰는 선수만 가능';
  if (at && diffDays(at, s.date) < AID_GAP) return `${fmtShort(addDays(at, AID_GAP))}부터`;
  return s.agency.ap < AIDS[k].ap ? '활동력 부족' : canPay(s, AIDS[k].cost) ? null : '자금 부족';
}
export function giveAid(s: GameState, pid: string, k: AidKind): Result {
  const p = s.players[pid], A = AIDS[k], why = p ? aidBlock(s, p, k) : '선수를 찾을 수 없습니다.';
  if (why) return no(why);
  s.agency.ap -= A.ap; (p.aid ??= {})[k] = s.date;
  post(s, `aid:${p.id}:${k}:${s.date}`, '선수 관리비', -A.cost, `${p.name} ${A.name}`, p.id);
  if (p.adapt) p.adapt.v = Math.round(clamp(p.adapt.v + A.adapt, 0, 100) * 10) / 10;
  addTrust(p, A.trust); addSat(p, 'career', A.sat);
  return { ok: true, msg: `${p.name}, ${josa(A.name, '을/를')} 마쳤습니다.${p.adapt ? ` 현지 적응 ${Math.round(p.adapt.v)}` : ''}` };
}
/** 시즌이 끝난 뒤, 남은 계약을 포기하고 돌아오는 길 */
export function homeBlock(s: GameState, p: Player): string | null {
  const md = s.date.slice(5);
  if (p.agencyId !== 'me' || p.status !== '해외' || isNative(p) || !p.contract) return '해외에서 뛰는 선수만 가능';
  if (p.contract.endYear <= s.year) return '올해로 계약이 끝남';
  return md < '11-10' || md > '12-10' ? '11월 10일~12월 10일에 가능' : null;
}
export function comeHome(s: GameState, pid: string): Result {
  const p = s.players[pid], why = p ? homeBlock(s, p) : '선수를 찾을 수 없습니다.';
  if (why) return no(why);
  const club = teamName(p.overseas), want = p.goal !== '해외 진출' || p.rel?.exit === p.overseas || (p.adapt?.v ?? 60) < 45;
  freeAgain(s, p, toFree); addTrust(p, want || p.trip?.go === 'home' ? 2 : -4); if (p.trip) p.trip.go = 'home';
  addNews(s, '계약', `${p.name}, ${josa(club, '과/와')} 계약 해지하고 국내 복귀 추진`, `남은 연봉을 받지 않기로 하고 자유로운 신분이 됐다. ${homeLine(s, p)}`, { playerId: p.id });
  return { ok: true, msg: `${josa(p.name, '이/가')} 자유로운 신분이 됐습니다. ${homeLine(s, p)}` };
}
