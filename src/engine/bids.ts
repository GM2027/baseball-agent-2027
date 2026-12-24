/**
 * 여러 구단과의 동시 협상: 조건 조정, 실제로 받은 경쟁 제안 활용, 추가 제안 요청, 답변 기한 연장.
 * 어떤 행동도 계약을 체결하지 않는다. 받지 않은 제안을 있는 것처럼 말하는 선택지는 없다.
 */
import type { ClubOffer, GameState, Negotiation } from './types';
import { TEAMS, teamName } from './data/teams';
import { leagueOf } from './data/overseas';
import { offerClub } from './data/farm';
import { gmLine, gmOf, remember } from './gm';
import { addClubRel, clubRel, countDeal } from './desk';
import { annual, clubOdds, dropOffer, makeOffer, negoPower, openMarket, shape, totalOf, type Terms } from './negotiation';
import type { Result } from './recruiting';
import { canSign, homeRule } from './trip';
import { addDays, addNews, chance, clamp, fmtShort, josa, range, tidy, won } from './util';

/** 밸런스 설정값: 추가 제안을 다시 요청할 수 있는 간격, 한 번에 연락하는 구단 수, 늘려 주는 답변 기한 */
export const BIDS = { seek: 10, ask: 4, wait: 7, max: 5 };
const no = (msg: string): Result => ({ ok: false, msg });
const find = (s: GameState, id: string, team: string) => { const n = s.negotiations.find((x) => x.id === id), o = n?.offers.find((x) => x.teamId === team); return n && o && n.status === '진행' && openMarket(n) ? { n, o, p: s.players[n.playerId] } : null; };
const log = (s: GameState, n: Negotiation, text: string) => { n.log.unshift({ date: s.date, text }); return text; };
const name = (o: ClubOffer) => teamName(offerClub(o));
export const sureOf = (o: Pick<ClubOffer, 'salary' | 'years' | 'bonus'>) => o.salary * o.years + o.bonus;

/* ---------- 조건 조정: 가치는 비슷하게 두고 기간과 보장 비중을 바꾼다 ---------- */
export type Tune = 'long' | 'short' | 'sure' | 'inc';
export const TUNES: Record<Tune, { label: string; hint: string }> = {
  long: { label: '기간 1년 연장', hint: '연평균은 조금 줄고 안정성이 커집니다' }, short: { label: '기간 1년 단축', hint: '더 빨리 다시 시장에 나올 수 있습니다' },
  sure: { label: '보장액 늘리기', hint: '인센티브를 줄여 보장 연봉으로 옮깁니다' }, inc: { label: '인센티브 늘리기', hint: '보장액 일부를 돌려 최대 총액을 키웁니다' },
};
export function tuneTerms(n: Negotiation, o: ClubOffer, k: Tune): Terms | null {
  if (o.farm || o.trainee) return null;
  const min = leagueOf(o.teamId)?.min, share = o.bonus / Math.max(1, sureOf(o)), v = annual(o);
  if (k === 'long') return o.years < o.maxYears ? shape(n.kind, v * 0.98, o.years + 1, share, o.incentive, min) : null;
  if (k === 'short') return o.years > 1 ? shape(n.kind, v, o.years - 1, share, o.incentive, min) : null;
  if (k === 'sure') return o.incentive >= 200 ? shape(n.kind, v * 0.985, o.years, share, 0, min) : null;
  const inc = tidy(o.incentive + v * 0.12), t = shape(n.kind, v, o.years, share, inc, min);
  return t.salary < o.salary && v > 6000 ? t : null;
}
export const tuneOdds = (s: GameState, o: ClubOffer, t: Terms) => clamp(clubOdds(s, o, t) + 0.12, 0.1, 0.95);
export function tune(s: GameState, id: string, team: string, k: Tune): Result {
  const x = find(s, id, team); if (!x) return no('이미 끝난 협상입니다.');
  const t = tuneTerms(x.n, x.o, k); if (!t) return no('이 제안에는 쓸 수 없는 조정입니다.');
  if (x.o.tuned) return no('조건 조정은 구단마다 한 번만 요청할 수 있습니다.');
  x.o.tuned = true;
  if (!chance(s, tuneOdds(s, x.o, t))) return { ok: false, msg: log(s, x.n, `${josa(name(x.o), '이/가')} ${TUNES[k].label} 요청을 받아들이지 않았습니다. 기존 제안은 그대로입니다.`) };
  Object.assign(x.o, t);
  return { ok: true, msg: log(s, x.n, `${josa(name(x.o), '이/가')} 조건을 바꿨습니다. ${x.o.years}년, 연봉 ${won(x.o.salary)}${x.o.incentive ? `, 인센티브 연 최대 ${won(x.o.incentive)}` : ''}.`) };
}

/* ---------- 경쟁 제안 활용 ---------- */
/** 이 구단보다 좋은, 실제로 받은 다른 구단의 제안 */
export const rivalOffer = (n: Negotiation, o: ClubOffer) => n.offers.filter((x) => x !== o && annual(x) > annual(o) * 1.01).sort((a, b) => annual(b) - annual(a))[0];
export const leverBlock = (s: GameState, n: Negotiation, o: ClubOffer) => (o.lever ? '구단마다 한 번만 가능' : o.farm ? '하부리그 연봉은 정해져 있음' : n.home === 'direct' && !leagueOf(o.teamId) ? '규약으로 정해진 조건' : !rivalOffer(n, o) ? '더 좋은 다른 제안이 있을 때 가능' : s.agency.ap < 1 ? '활동력 부족' : null);
export type Reply = '제안 상향' | '기존 제안 유지' | '인센티브 추가' | '최종 제안' | '협상 철수';
export function leverage(s: GameState, id: string, team: string): Result & { reply?: Reply } {
  const x = find(s, id, team); if (!x) return no('이미 끝난 협상입니다.');
  const { n, o, p } = x, b = leverBlock(s, n, o); if (b) return no(b);
  const top = rivalOffer(n, o), min = leagueOf(o.teamId)?.min, share = o.bonus / Math.max(1, sureOf(o)), room = o.ceiling / annual(o) - 1, club = josa(name(o), '이/가');
  s.agency.ap--; o.lever = true;
  const goal = Math.min(o.ceiling, annual(top) * range(s, 0.99, 1.03)), up = clamp(0.3 + room * 2.2 + (o.interest - 50) / 160 + (clubRel(s, team) - 50) / 250, 0.08, 0.85);
  let reply: Reply, text: string;
  if (room > 0.02 && goal > annual(o) * 1.01 && chance(s, up)) {
    if (chance(s, 0.3) && !o.agreed && annual(o) > 5000) { const inc = tidy(o.incentive + (goal - annual(o)) * 2); o.incentive = inc; reply = '인센티브 추가'; text = `${club} 인센티브를 연 최대 ${won(inc)}으로 늘렸습니다.`; }
    else { Object.assign(o, shape(n.kind, goal, o.years, share, o.incentive, min)); reply = '제안 상향'; text = `${club} 조건을 올렸습니다. (연평균 ${won(annual(o))})`; }
    o.agreed = false;
  } else if (chance(s, clamp(0.1 + (35 - o.interest) / 200, 0.04, 0.2) * (gmOf(team, s)?.trait.walk ?? 1))) {
    dropOffer(n, team); countDeal(s, team, 'fail'); reply = '협상 철수'; text = `${club} 더 좋은 제안을 따라갈 수 없다며 협상에서 물러났습니다.`;
  } else if (!o.final && chance(s, 0.35)) { o.final = true; reply = '최종 제안'; o.say = gmLine(team, 'final', '', s); text = `${club} 지금 조건이 최종 제안이라고 밝혔습니다.`; }
  else { reply = '기존 제안 유지'; text = `${josa(name(o), '은/는')} 기존 제안을 유지했습니다.`; }
  remember(s, team, `${p.name} 협상에서 다른 제안을 알림`, -0.2);
  log(s, n, `${name(top)}의 실제 제안을 알렸습니다. ${text}`);
  return { ok: reply === '제안 상향' || reply === '인센티브 추가', msg: text, reply };
}

/* ---------- 추가 제안 요청, 보류 ---------- */
export const seekBlock = (s: GameState, n: Negotiation) => (!openMarket(n) || n.status !== '진행' ? '여러 구단과 협상하는 계약만 가능' : n.kind === '해외' ? '해외 구단은 직접 제안을 보냄' : !TEAMS.some((t) => canSign(s, s.players[n.playerId], t.id)) ? '국내 계약 자격을 먼저 갖춰야 함' : homeRule(s, s.players[n.playerId])?.holder ? '원소속 구단하고만 협상 가능' : n.seek && addDays(n.seek, BIDS.seek) > s.date ? `${fmtShort(addDays(n.seek, BIDS.seek))}부터 가능` : n.offers.filter((o) => !leagueOf(o.teamId)).length >= BIDS.max ? '국내 제안이 이미 가득함' : s.agency.ap < 1 ? '활동력 부족' : null);
/** 아직 제안하지 않은 구단에 뜻을 묻는다. 관계가 좋은 구단부터 연락하고, 실제 평가와 예산이 맞을 때만 제안이 온다 */
export function seekOffers(s: GameState, id: string): Result {
  const n = s.negotiations.find((x) => x.id === id); if (!n) return no('이미 끝난 협상입니다.');
  const b = seekBlock(s, n); if (b) return no(b);
  const p = s.players[n.playerId], rest = TEAMS.filter((t) => !n.offers.some((o) => o.teamId === t.id) && !n.no?.includes(t.id) && canSign(s, p, t.id)).sort((x, y) => clubRel(s, y.id) - clubRel(s, x.id)).slice(0, BIDS.ask), got: ClubOffer[] = [];
  s.agency.ap--; n.seek = s.date;
  for (const t of rest) {
    if (n.offers.filter((o) => !leagueOf(o.teamId)).length >= BIDS.max) break;
    const o = makeOffer(s, p, n.kind, t.id, negoPower(s));
    if (o && chance(s, clamp(0.1 + o.interest / 260 + (clubRel(s, t.id) - 50) / 160, 0.05, 0.75))) { n.offers.push(o); got.push(o); }
  }
  if (!got.length) return { ok: false, msg: log(s, n, `${rest.length ? `구단 ${rest.length}곳에 뜻을 물었지만` : '연락할 구단이 남아 있지 않아'} 새 제안은 없었습니다.`) };
  for (const o of got) addNews(s, '계약', `${teamName(o.teamId)}, ${p.name} 영입 제안`, `연평균 ${won(annual(o))}, ${o.years}년. 제안은 ${fmtShort(o.expires)}까지 유효합니다.`, { playerId: p.id, teamId: o.teamId, ev: 'phone_negotiation' });
  return { ok: true, msg: log(s, n, `${got.map((o) => teamName(o.teamId)).join(', ')}에서 새 제안을 받았습니다.`) };
}
export const waitBlock = (n: Negotiation, o: ClubOffer) => (o.waited ? '구단마다 한 번만 가능' : n.deadline && o.expires >= n.deadline ? '협상 마감까지 유효한 제안' : null);
export function askTime(s: GameState, id: string, team: string): Result {
  const x = find(s, id, team); if (!x) return no('이미 끝난 협상입니다.');
  const b = waitBlock(x.n, x.o); if (b) return no(b);
  x.o.waited = true;
  if (!chance(s, clamp(0.6 + (clubRel(s, team) - 50) / 120, 0.25, 0.95))) { addClubRel(s, team, -0.3, `${x.p.name} 답변 보류 요청`); return { ok: false, msg: log(s, x.n, `${josa(name(x.o), '은/는')} 더 기다리기 어렵다고 답했습니다. 기한은 ${fmtShort(x.o.expires)} 그대로입니다.`) }; }
  x.o.expires = addDays(x.o.expires, BIDS.wait); if (x.n.deadline && x.o.expires > x.n.deadline) x.o.expires = x.n.deadline;
  return { ok: true, msg: log(s, x.n, `${josa(name(x.o), '이/가')} ${fmtShort(x.o.expires)}까지 답을 기다리기로 했습니다.`) };
}

/** 비교표에서 돋보일 제안. 제안이 하나뿐이면 표시하지 않는다 */
export function bestTags(n: Negotiation, o: ClubOffer): string[] {
  if (n.offers.length < 2) return [];
  const top = (f: (x: ClubOffer) => number) => n.offers.every((x) => f(x) <= f(o)) && n.offers.some((x) => f(x) < f(o));
  return [top(totalOf) && '최고 총액', top(sureOf) && '최고 보장액', top((x) => x.years) && '최장 기간'].filter((x): x is string => !!x);
}
