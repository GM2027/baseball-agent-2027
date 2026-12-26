/**
 * 방출되거나 지명받지 못한 소속 선수의 재취업: 구단에 직접 제안, 입단 테스트, 독립리그, 해외 리그, 은퇴 뒤의 진로.
 * 구단은 수요와 예산을 보고 스스로 판단한다. 여기서는 제안을 받아 오기만 하고 계약은 협상 화면에서 사용자가 승인한다.
 */
import { queueScene } from './data/visuals';
import type { ClubOffer, GameState, Negotiation, Player } from './types';
import { MIN_SALARY } from './data/config';
import { LEAGUES, OVERSEAS_CLUBS, type LeagueId } from './data/overseas';
import { teamName, TEAMS } from './data/teams';
import { offerClub } from './data/farm';
import { addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, clients, diffDays, fmtShort, gauss, josa, nextId, pick, tidy } from './util';
import { marketOvr, marketSalary } from './value';
import { activeNeg, annual, availableKind, clubInterest, clubRoom, createNegotiation, depthOf, makeOffer, negoPower, roleOf } from './negotiation';
import { ABROAD_FROM, abroadOdds, abroadShut, canMove } from './interest';
import { clubRel } from './relations';
import { INDIE, stageForm } from './gems';
import { leave, type Result } from './recruiting';
import { note } from './report';
import { onRetire } from './legacy';
import { capped, signBlock, tripOf } from './trip';

const no = (msg: string): Result => ({ ok: false, msg });
export const PITCH_GAP = 30;
const TEST_DAYS = 7;
/** 새 팀을 찾는 소속 선수인지. 군 복무 중에는 전역한 뒤에 찾는다 */
export const jobless = (p: Player) => p.agencyId === 'me' && p.status === '무소속' && p.nationality === '대한민국' && !p.duty?.until;
/** 협상을 열 수 없는 때. FA는 승인된 다음 날 시장이 열려야 구단과 이야기할 수 있다 */
const early = (s: GameState, p: Player) => (!activeNeg(s, p.id) && !availableKind(s, p) ? 'FA 시장이 열린 뒤 가능' : null);
const jobOf = (p: Player) => (p.job ??= { pitch: {} });
const negOf = (s: GameState, p: Player): Negotiation => { const a = availableKind(s, p)!; return activeNeg(s, p.id) ?? createNegotiation(s, p, a.kind, a.startYear); };

/* ---------- 구단별 사정: 모두 공개된 전력과 연봉으로 판단한다 ---------- */
export type Want = '높음' | '보통' | '낮음';
export interface ClubJob { id: string; want: Want; role: string; room: string; block: string | null; test: string | null }
export function clubJobs(s: GameState, p: Player): ClubJob[] {
  const order: Want[] = ['높음', '보통', '낮음'];
  return TEAMS.map((t) => {
    const role = roleOf(s, p, t.id);
    return { id: t.id, role, room: clubRoom(s, t.id), want: (role === '주전' || role === '주전 경쟁' ? '높음' : role === '백업' ? '보통' : '낮음') as Want, block: pitchBlock(s, p, t.id), test: testBlock(s, p, t.id) };
  }).sort((a, b) => order.indexOf(a.want) - order.indexOf(b.want) || Number(p.favTeams.includes(b.id)) - Number(p.favTeams.includes(a.id)));
}
function shut(s: GameState, p: Player, t: string): string | null {
  const n = activeNeg(s, p.id);
  if (!jobless(p)) return '소속팀이 없는 선수만 가능';
  const bar = signBlock(s, p, t) ?? early(s, p); if (bar) return bar;
  if (n?.offers.some((o) => o.teamId === t)) return '제안 받음';
  if (n?.no?.includes(t)) return '협상 종료';
  return p.job?.test?.t === t ? `${fmtShort(p.job.test.d)} 결과` : null;
}
export function pitchBlock(s: GameState, p: Player, t: string): string | null {
  const x = shut(s, p, t), last = p.job?.pitch[t];
  return x ?? (last && diffDays(last, s.date) < PITCH_GAP ? `${fmtShort(addDays(last, PITCH_GAP))}부터` : s.agency.ap < 1 ? '활동력 부족' : null);
}
export function testBlock(s: GameState, p: Player, t: string): string | null {
  const last = p.job?.tested?.[t];
  return shut(s, p, t) ?? (p.job?.test ? '다른 테스트 준비 중' : p.injury ? '부상 중' : last && diffDays(last, s.date) < 90 ? `${fmtShort(addDays(last, 90))}부터` : s.agency.ap < 2 ? '활동력 부족' : null);
}

/** 구단에 선수를 제안한다. 활동력 1 */
export function pitchClub(s: GameState, pid: string, t: string): Result {
  const p = s.players[pid], b = p ? pitchBlock(s, p, t) : '선수를 찾을 수 없습니다.';
  if (b) return no(b);
  s.agency.ap--; jobOf(p).pitch[t] = s.date;
  const n = negOf(s, p);
  if (n.offers.some((o) => o.teamId === t)) return { ok: true, msg: `${josa(teamName(t), '이/가')} 바로 계약 조건을 보내 왔습니다. 협상 화면에서 확인하세요.` };
  const i = clubInterest(s, p, t), o = chance(s, clamp(0.25 + i / 130 + (clubRel(s, t) - 50) / 200, 0.08, 0.95)) ? makeOffer(s, p, n.kind, t, negoPower(s)) : null;
  if (!o) return { ok: true, msg: `${josa(teamName(t), '은/는')} ${roleOf(s, p, t) === '육성' ? '같은 포지션에 선수가 충분하다고 합니다' : clubRoom(s, t) === '빠듯함' ? '연봉 여력이 없다고 합니다' : '조금 더 지켜보겠다고 합니다'}. 입단 테스트로 기량을 보여 줄 수 있습니다.` };
  offer(s, p, n, o);
  return { ok: true, msg: `${josa(teamName(t), '이/가')} 계약을 제안했습니다. 협상 화면에서 조건을 확인하고 승인하세요.` };
}
function offer(s: GameState, p: Player, n: Negotiation, o: ClubOffer) {
  n.offers.push(o);
  n.log.unshift({ date: s.date, text: `${josa(teamName(o.teamId), '이/가')} ${o.trainee ? '육성선수 계약을' : '계약을'} 제안했습니다. (연봉 ${annual(o).toLocaleString('ko-KR')}만 원)` });
  addNews(s, '계약', `${teamName(o.teamId)}, ${p.name}에게 ${o.trainee ? '육성선수 계약' : '입단'} 제안`, `제안은 ${fmtShort(o.expires)}까지 유효합니다. 협상 화면에서 승인해야 계약됩니다.`, { playerId: p.id });
}

/** 입단 테스트를 신청한다. 활동력 2, 일주일 뒤 결과가 나온다 */
export function requestTest(s: GameState, pid: string, t: string): Result {
  const p = s.players[pid], b = p ? testBlock(s, p, t) : '선수를 찾을 수 없습니다.';
  if (b) return no(b);
  s.agency.ap -= 2;
  const j = jobOf(p); j.test = { t, d: addDays(s.date, TEST_DAYS) }; (j.tested ??= {})[t] = s.date;
  return { ok: true, msg: `${teamName(t)} 입단 테스트를 신청했습니다. ${fmtShort(j.test.d)}에 결과가 나옵니다.` };
}
/** 테스트에서 보여 준 기량: 능력치와 성적, 최근 흐름, 그날의 컨디션 */
const showing = (s: GameState, p: Player) => marketOvr(p) + clamp(stageForm(p) ?? 0, -2, 2) * 1.5 + p.form * 0.3 - (p.injuries[0] && diffDays(addDays(p.injuries[0].from, p.injuries[0].days), s.date) < 60 ? 1.5 : 0) + gauss(s, 0, 2.4);
function testResult(s: GameState, p: Player) {
  const t = p.job!.test!.t, d = depthOf(s, p, t), v = showing(s, p), club = teamName(t);
  delete p.job!.test;
  const roster = Object.values(s.players).filter((x) => x.teamId === t && x.status === '프로' && !x.duty?.until).length, full = roster >= 66;
  const kind = full || signBlock(s, p, t) ? 'no' : v >= d.depth + 3 ? 'pro' : v >= d.depth - (ageOf(s, p) <= 27 ? 7 : 4) ? 'dev' : 'no';
  let body: string;
  if (kind === 'no') { body = full ? `${josa(club, '은/는')} 기량은 인정했지만 남은 자리가 없다고 합니다.` : `${club}의 기준에 조금 못 미쳤습니다. 다른 구단이나 독립리그에서 다시 도전할 수 있습니다.`; addTrust(p, -1); } else {
    const n = negOf(s, p), salary = kind === 'dev' || capped(p) ? MIN_SALARY : Math.max(MIN_SALARY, tidy(marketSalary(s, p) * 0.5));
    // 테스트까지 본 선수는 금액보다 기회를 먼저 생각한다
    n.want = Math.min(n.want, salary); n.floor = Math.min(n.floor, Math.round(salary * 0.85));
    if (!n.offers.some((o) => o.teamId === t)) offer(s, p, n, { teamId: t, interest: 40, salary, years: 1, bonus: 0, incentive: 0, ceiling: Math.round(salary * 1.1), maxYears: 1, final: false, agreed: false, expires: addDays(s.date, 30), ...(kind === 'dev' ? { trainee: true as const } : {}) });
    addTrust(p, 2);
    body = kind === 'dev' ? '당장 1군 전력은 아니지만 육성선수로 함께하자는 제안을 받았습니다. 협상 화면에서 승인하면 계약됩니다.' : '합격했습니다. 구단이 정식 계약을 제안했습니다. 협상 화면에서 승인하면 계약됩니다.';
  }
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 30), playerId: p.id, title: `${p.name}, ${club} 입단 테스트 ${kind === 'no' ? '불합격' : kind === 'dev' ? '육성선수 제안' : '합격'}`, body,
    options: [{ id: 'open', label: kind === 'no' ? '다른 길 찾기' : '선수 화면 열기', primary: true }, { id: 'ok', label: '확인' }],
  });
}

/* ---------- 독립리그와 해외 ---------- */
export const indieBlock = (s: GameState, p: Player) => (!jobless(p) ? '소속팀이 없는 선수만 가능' : p.indie ? `${p.indie} 소속` : ageOf(s, p) > 38 ? '38세까지 가능' : null);
export function playIndie(s: GameState, pid: string): Result {
  const p = s.players[pid], b = indieBlock(s, p);
  if (b) return no(b);
  p.indie = pick(s, INDIE);
  addTrust(p, 1);
  addNews(s, '선수', `${p.name}, 독립리그 ${p.indie} 합류`, '경기에 꾸준히 나서며 프로 구단의 제안을 기다린다. 4월부터 9월까지 성적이 쌓인다.', { playerId: p.id });
  return { ok: true, msg: `독립리그 ${p.indie}에서 뜁니다. 좋은 성적을 내면 구단의 관심이 커집니다.` };
}
export const leaguesFor = (p: Player) => (Object.keys(LEAGUES) as LeagueId[]).filter((k) => canMove(p, LEAGUES[k]));
export function abroadBlock(s: GameState, p: Player, k: LeagueId): string | null {
  const last = p.job?.pitch[k];
  return !jobless(p) ? '소속팀이 없는 선수만 가능' : abroadShut(s, p) ? ABROAD_FROM : early(s, p) ? early(s, p) : last && diffDays(last, s.date) < PITCH_GAP ? `${fmtShort(addDays(last, PITCH_GAP))}부터` : s.agency.ap < 2 ? '활동력 부족' : null;
}
/** 해외 리그 구단에 선수를 소개한다. 활동력 2 */
export function pitchAbroad(s: GameState, pid: string, k: LeagueId): Result {
  const p = s.players[pid], b = abroadBlock(s, p, k);
  if (b) return no(b);
  s.agency.ap -= 2; jobOf(p).pitch[k] = s.date;
  const n = negOf(s, p), got: ClubOffer[] = [];
  for (const c of OVERSEAS_CLUBS.filter((x) => x.league === k)) {
    if (got.length >= 2 || n.no?.includes(c.id) || n.offers.some((o) => o.teamId === c.id) ) continue;
    const o = makeOffer(s, p, n.kind, c.id, negoPower(s));
    if (o && chance(s, abroadOdds(o.interest))) { offer(s, p, n, o); got.push(o); }
  }
  return { ok: true, msg: got.length ? `${got.map((o) => teamName(offerClub(o))).join(', ')}의 제안을 받았습니다. 협상 화면에서 확인하세요.` : `${LEAGUES[k].name} 구단 가운데 지금 관심을 보인 곳은 없습니다.` };
}

/* ---------- 은퇴와 다른 진로 ---------- */
export const CAREERS = { coach: '지도자', scout: '스카우트', media: '야구 해설', biz: '야구 밖의 새 직업' } as const;
export type CareerWay = keyof typeof CAREERS;
/** 은퇴는 선수가 마음을 정했을 때만 할 수 있다 */
export const endBlock = (s: GameState, p: Player) => (!jobless(p) ? '소속팀이 없는 선수만 가능' : ageOf(s, p) >= 32 || (p.releasedYear ?? s.year) < s.year ? null : '아직 선수로 뛰고 싶어 합니다');
export function endCareer(s: GameState, pid: string, way: CareerWay): Result {
  const p = s.players[pid], b = endBlock(s, p);
  if (b) return no(b);
  const name = p.name, age = ageOf(s, p);
  queueScene(s, 'retire', p.id, { team: p.formerTeam }); onRetire(s, p, true); note(s, 'retired', p, `${age}세`); leave(s, p, '은퇴');
  Object.assign(p, { status: '은퇴', teamId: null, contract: null, nextContract: null, injury: null });
  delete p.faMarket; delete p.recent; delete p.indie; delete p.retry;
  addReputation(s, 0.3);
  addNews(s, '선수', `${name}, 은퇴하고 새 출발`, `${age}세에 유니폼을 벗고 ${CAREERS[way]}의 길을 걷는다. 에이전트 계약도 마무리된다.`, { playerId: p.id, mine: true, ev: 'retirement_ceremony' });
  return { ok: true, msg: `${josa(name, '이/가')} 은퇴하고 ${CAREERS[way]}의 길을 갑니다.` };
}

/** 매일: 테스트 결과와 방출 안내 */
export function rehireDay(s: GameState) {
  for (const p of clients(s)) {
    if (!jobless(p)) continue;
    if (p.job?.test && p.job.test.d <= s.date) testResult(s, p);
    if (p.job || !p.career.length || p.releasedYear !== s.year || p.faMarket || tripOf(s, p)) continue;
    p.job = { pitch: {} };
    const l = clubJobs(s, p).filter((x) => x.want === '높음').map((x) => teamName(x.id));
    s.inbox.unshift({
      id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 60), playerId: p.id, title: `${p.name}, 새 팀 찾기`,
      body: `소속 구단이 없습니다. ${l.length ? `${josa(l.slice(0, 3).join(', '), '이/가')} 같은 포지션을 보강할 만합니다. ` : ''}구단에 직접 제안하거나 입단 테스트, 독립리그, 해외 리그를 알아볼 수 있습니다.`,
      options: [{ id: 'open', label: '재취업 계획', primary: true }, { id: 'ok', label: '확인' }],
    });
  }
}
