/**
 * 협상 전술: 금액을 요구하기 전에 구단마다 한 번씩 쓴다. 다음 요구의 설득력을 높이거나, 구단의 한도를 짐작하거나, 다른 구단을 움직인다.
 * 어떤 전술도 계약을 체결하지 않고, 없는 제안을 있는 것처럼 말하지 않는다.
 */
import type { ClubOffer, GameState, Move, Negotiation, Player } from './types';
import { leagueOf } from './data/overseas';
import { offerClub } from './data/farm';
import { teamName } from './data/teams';
import { addClubRel, clubRel, countDeal } from './desk';
import { gmLine, gmOf } from './gm';
import { annual, dropOffer, openMarket, ROUNDS, shape, stir } from './negotiation';
import type { Result } from './recruiting';
import { levelOf } from './skill';
import { chance, clamp, josa, range, tidy, won } from './util';
import { perfOvr } from './value';

export const MOVES: Record<Move, { label: string; hint: string; ap: number; risk?: string }> = {
  data: { label: '성적 자료 제시', hint: '최근 성적과 비슷한 계약을 정리해 다음 요구의 근거로 삼습니다', ap: 1 },
  meet: { label: '결정권자와 단독 면담', hint: '구단이 어느 금액까지 생각하는지 짐작합니다', ap: 1 },
  give: { label: '먼저 한발 양보', hint: '연평균을 3% 낮추고 다음 요구에 힘을 싣습니다', ap: 0 },
  limit: { label: '답변 시한 통보', hint: '날짜를 정해 더 나은 조건을 요구합니다', ap: 0, risk: '최종안을 통보하거나 물러날 수 있음' },
  tour: { label: '선수와 구단 방문', hint: '시설과 코치진을 직접 보고 선수의 마음을 엽니다', ap: 1 },
  press: { label: '협상 상황 공개', hint: '실제로 받은 제안 수만 알려 다른 구단을 움직입니다', ap: 1, risk: '이 구단이 불쾌해할 수 있음' },
};
/** 이 협상에서 뜻이 있는 전술만 보여 준다 */
export const movesFor = (n: Negotiation, o: ClubOffer, p: Player): Move[] => (Object.keys(MOVES) as Move[]).filter((k) => {
  if (n.arb || (n.home === 'direct' && !leagueOf(o.teamId))) return false;
  if (o.farm) return k === 'tour' || k === 'meet';
  return k === 'press' ? openMarket(n) : k === 'tour' ? o.teamId !== p.teamId : k === 'give' ? n.kind !== '신인' : true;
});
export function moveBlock(s: GameState, n: Negotiation, o: ClubOffer, k: Move): string | null {
  if (n.status !== '진행' || o.final) return '이미 끝난 협상';
  if (o.did?.includes(k)) return '구단마다 한 번만 가능';
  if (n.talk?.hold) return '구단의 답을 기다리는 중';
  if (k === 'press' && n.offers.length < 2) return '제안이 둘 이상일 때 가능';
  if ((k === 'data' || k === 'give') && (o.n ?? n.talk?.n ?? 0) >= ROUNDS) return '더 요구할 수 없음';
  return s.agency.ap < MOVES[k].ap ? '활동력 부족' : null;
}
export function moveOdds(s: GameState, n: Negotiation, o: ClubOffer, k: Move): number {
  const p = s.players[n.playerId], rel = clubRel(s, o.teamId) - 50, perf = perfOvr(p);
  switch (k) {
    case 'data': return clamp(0.55 + levelOf(s, 'data') * 0.04 + (perf && perf.w > 0.3 ? clamp((perf.v - p.ovr) * 0.03, -0.15, 0.2) : 0), 0.2, 0.92);
    case 'meet': return clamp(0.55 + rel / 90 + levelOf(s, 'club') * 0.03, 0.2, 0.95);
    case 'limit': return clamp(0.35 + (o.interest - 55) / 130 + (o.ceiling / annual(o) - 1) * 0.5, 0.1, 0.8);
    case 'tour': return clamp(0.6 + rel / 160 + (p.favTeams.includes(o.teamId) ? 0.15 : 0), 0.3, 0.95);
    case 'press': return clamp(0.25 + p.fame / 180 + levelOf(s, 'brand') * 0.03, 0.15, 0.85);
    default: return 1;
  }
}
/** 전술을 쓴다. 조건이 바뀌어도 선수와 우리가 승인하기 전에는 계약되지 않는다 */
export function playMove(s: GameState, id: string, team: string, k: Move): Result {
  const n = s.negotiations.find((x) => x.id === id), o = n?.offers.find((x) => x.teamId === team), p = n && s.players[n.playerId];
  if (!n || !o || !p || !movesFor(n, o, p).includes(k)) return { ok: false, msg: '지금은 쓸 수 없는 전술입니다.' };
  const b = moveBlock(s, n, o, k); if (b) return { ok: false, msg: b };
  const win = chance(s, moveOdds(s, n, o, k)), club = teamName(offerClub(o)), done = (ok: boolean, text: string): Result => { n.log.unshift({ date: s.date, text }); return { ok, msg: text }; };
  const raise = (v: number) => { const t = Math.min(o.ceiling, v), was = annual(o); if (t > was * 1.003) Object.assign(o, shape(n.kind, t, o.years, o.bonus / Math.max(1, o.bonus + o.salary * o.years), o.incentive, leagueOf(team)?.min)); return annual(o) > was; };
  s.agency.ap -= MOVES[k].ap; o.did = [...(o.did ?? []), k];
  const lift = (v: number) => { o.lift = Math.round(clamp((o.lift ?? 0) + v, 0, 0.35) * 100) / 100; };
  if (k === 'data') {
    if (!win) return done(false, `${josa(club, '은/는')} 이미 알고 있는 자료라며 생각을 바꾸지 않았습니다.`);
    lift(0.12); const up = raise(annual(o) * range(s, 1.01, 1.04));
    return done(true, `${josa(club, '이/가')} 성적 자료를 인정했습니다.${up ? ` 제안을 연평균 ${won(annual(o))}으로 조금 올렸고,` : ''} 다음 요구를 더 진지하게 듣습니다.`);
  }
  if (k === 'meet') {
    addClubRel(s, team, win ? 0.5 : 0, `${p.name} 협상 면담`);
    if (!win) return done(false, `${josa(club, '은/는')} 한도를 밝히지 않았습니다.`);
    o.hint = tidy(o.ceiling * range(s, 0.96, 1.04)); lift(0.04);
    return done(true, `${club}의 속내를 들었습니다. 연평균 ${won(o.hint)} 안팎까지 생각하는 듯합니다.`);
  }
  if (k === 'give') {
    const was = annual(o); Object.assign(o, shape(n.kind, was * 0.97, o.years, o.bonus / Math.max(1, o.bonus + o.salary * o.years), o.incentive, leagueOf(team)?.min)); lift(0.18); addClubRel(s, team, 0.3, `${p.name} 협상에서 먼저 양보`);
    return done(true, `${club}에 먼저 양보했습니다. 지금 제안은 연평균 ${won(annual(o))}이고, 다음 요구에 힘이 실립니다.`);
  }
  if (k === 'tour') {
    if (!win) return done(false, `${p.name}, ${josa(club, '을/를')} 둘러봤지만 특별한 인상은 받지 못했습니다.`);
    o.warm = true; return done(true, `${p.name}, ${josa(club, '을/를')} 둘러보고 마음이 조금 기울었습니다.`);
  }
  if (k === 'press') {
    if (chance(s, 0.5)) addClubRel(s, team, -0.8, `${p.name} 협상 상황 공개`);
    const moved = win ? stir(s, n, o, 1) : '';
    return done(!!moved, `제안한 구단이 ${n.offers.length}곳이라고 알렸습니다.${moved || ' 다른 구단은 움직이지 않았습니다.'}`);
  }
  // 답변 시한
  if (win && raise(annual(o) * range(s, 1.04, 1.1))) return done(true, `${josa(club, '이/가')} 시한에 맞춰 연평균 ${won(annual(o))}으로 올렸습니다.`);
  if (openMarket(n) && chance(s, 0.18 * (gmOf(team, s)?.trait.walk ?? 1))) { dropOffer(n, team); countDeal(s, team, 'fail'); return done(false, `${josa(club, '이/가')} 시한을 받아들일 수 없다며 협상에서 물러났습니다.`); }
  if (chance(s, 0.4)) { o.final = true; o.say = gmLine(team, 'final', '', s); return done(false, `${josa(club, '이/가')} 지금 조건이 최종안이라고 답했습니다.`); }
  return done(false, `${josa(club, '은/는')} 시한과 상관없이 기존 조건을 유지했습니다.`);
}
