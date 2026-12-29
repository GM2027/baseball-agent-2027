/**
 * 세부 계약 옵션과 인센티브. 옵션은 구단이 합의한 금액의 가치를 그대로 두고 받는 방식을 바꾼다.
 * 선수에게 유리한 조항은 보장 금액이 조금 줄고, 구단에 유리한 조항은 조금 는다.
 * 옵션 연도의 연봉은 행사된 뒤에만 계약에 들어가므로 총액에 미리 더하지 않는다.
 */
import type { BatLine, ClubOffer, Contract, GameState, Negotiation, OptKey, PitLine, Player } from './types';
import { MIN_SALARY } from './data/config';
import { leagueOf } from './data/overseas';
import { teamName } from './data/teams';
import { recordDeal } from './legacy';
import { addNews, addTrust, ageOf, dealTotal, josa, nextId, tidy, won } from './util';
import { era, ops } from './stats';
import { faLeft, leagueSalary, marketSalary, targetSalary } from './value';
import { feeOf, post } from './finance';
import { declareFa } from './offseason';
import type { Terms } from './negotiation';
import { incCase, optCase } from './cases';
import { hasRing } from './rings';
import type { Result } from './recruiting';

export type Extra = '연장' | '선수' | '구단' | '상호';
/** 인센티브마다 달성을 기대하는 정도. 떼어 둔 금액을 이 값으로 나눠 그만큼 크게 돌려준다 */
export const ODDS = { play: 0.5, perf: 0.35, honor: 0.25, ring: 0.15 } as const;
export interface Plan { /** 고른 계약 기간 */ years?: number; honor?: boolean; ring?: boolean; post?: boolean; extra?: Extra; out?: boolean; play?: boolean; perf?: boolean; role?: boolean; start?: boolean; bonus?: 'high' | 'none' }
export const OPT_NAME: Record<OptKey, string> = { play: '출장 인센티브', perf: '성적 인센티브', bonus: '계약금 비중', 연장: '조건부 연장', 선수: '선수 옵션', 구단: '구단 옵션', 상호: '상호 합의 옵션', out: '옵트아웃', role: '초반 기용 약속', start: '주전 보장', honor: '수상 인센티브', ring: '우승 인센티브', post: '해외 진출 허용' };
export const OPT_HINT: Record<Extra, string> = {
  연장: '마지막 해에 출장 조건을 채우면 1년 연장', 선수: '1년 더 뛸지 선수가 결정. 보장 금액이 조금 줄어듭니다', 구단: '1년 더 쓸지 구단이 결정. 보장 금액이 조금 늘어납니다', 상호: '구단과 선수가 모두 원하면 1년 연장',
};
/** 조항이 계약 가치에서 차지하는 몫 */
const COST: Record<Extra, number> = { 연장: 1, 선수: 0.96, 구단: 1.04, 상호: 1 };
const LIKE: Record<Extra, number> = { 연장: 2, 선수: 4, 구단: -5, 상호: 1 };

/** 계약 종류와 리그 규정에 따라 쓸 수 있는 옵션 */
export function allowed(n: Pick<Negotiation, 'kind' | 'home'>, o: Pick<ClubOffer, 'teamId' | 'years' | 'salary' | 'bonus' | 'farm' | 'starter'>): Set<OptKey> {
  if (o.farm) return new Set();
  const L = leagueOf(o.teamId);
  let list: OptKey[] = n.kind === '신인' || (n.home === 'direct' && !L) ? [] : L ? [...L.opts] : n.kind === '연봉' ? ['play', 'perf', 'honor', 'ring'] : n.kind === '입단' ? ['play', 'perf', 'honor', 'ring', 'role'] : ['play', 'perf', 'honor', 'ring', 'post', 'bonus', '연장', '선수', '구단', '상호', 'out', ...(n.kind === 'FA' ? ['role' as const] : [])];
  if (o.starter && !L && (n.kind === 'FA' || n.kind === '다년' || n.kind === '입단')) list = [...list, 'start'];
  if (o.years < 2) list = list.filter((k) => k === 'play' || k === 'perf' || k === 'honor' || k === 'ring' || k === 'role' || k === 'start');
  if (o.years < 3) list = list.filter((k) => k !== 'out');
  // 포스팅으로 나갔다 돌아온 선수는 FA가 아니라 계약금을 받을 수 없다
  if (!L && n.home === 'posting') list = list.filter((k) => k !== 'bonus');
  // 최저 연봉에 가까운 계약은 떼어 낼 금액이 없다
  if (((o.salary * o.years + o.bonus) * 0.86) / o.years < (L?.min ?? MIN_SALARY) * 1.02) list = list.filter((k) => k !== 'play' && k !== 'perf');
  if (((o.salary * o.years + o.bonus) * 0.79) / o.years < (L?.min ?? MIN_SALARY) * 1.02) list = list.filter((k) => k !== 'honor' && k !== 'ring');
  return new Set(list);
}
/** 주전 보장이 이어지는 시즌 수 */
export const startFor = (years: number) => Math.min(2, years);
export const outAfter = (years: number) => Math.max(2, Math.floor(years / 2));

/** 계약 기간을 바꿀 수 없는 까닭. 연봉 협상은 setYears로 따로 고른다 */
export const termBlock = (n: Pick<Negotiation, 'kind' | 'home'>, o: ClubOffer): string | null => (o.farm || o.trainee || o.prep || n.kind === '신인' || n.kind === '연봉' || (n.home === 'direct' && !leagueOf(o.teamId)) ? '기간이 정해진 계약' : o.maxYears < 2 ? '구단이 1년만 제안' : o.final ? '조건이 정해진 뒤에는 재협상 필요' : null);
/** 고른 기간으로 바꾼 제안. 연평균 금액은 그대로이고, 제안보다 길게 묶으면 해마다 3%씩 낮아진다 */
export function termYears(n: Pick<Negotiation, 'kind' | 'home'>, o: ClubOffer, years?: number): ClubOffer {
  if (!years || years === o.years || termBlock(n, o) || !Number.isInteger(years) || years < 1 || years > o.maxYears) return o;
  const min = leagueOf(o.teamId)?.min ?? MIN_SALARY, was = o.salary * o.years + o.bonus, sum = (was / o.years) * (1 - 0.03 * Math.max(0, years - o.years)) * years, salary = Math.max(min, tidy((sum * (1 - o.bonus / was)) / years));
  return { ...o, years, salary, bonus: o.bonus ? Math.max(0, tidy(sum - salary * years)) : 0 };
}
/** 옵션을 반영한 계약 조건. 고른 옵션이 없으면 제안 그대로다 */
export function withPlan(n: Negotiation, base: ClubOffer, plan: Plan = {}): ClubOffer & Terms {
  const o = termYears(n, base, plan.years);
  const ok = allowed(n, o), x = plan.extra && ok.has(plan.extra) ? plan.extra : undefined, out = plan.out && ok.has('out'), play = plan.play && ok.has('play'), perf = plan.perf && ok.has('perf'), start = plan.start && ok.has('start'), role = plan.role && !start && ok.has('role'), bonus = ok.has('bonus') ? plan.bonus : undefined, honor = plan.honor && ok.has('honor'), ring = plan.ring && ok.has('ring'), free = plan.post && ok.has('post');
  if (!x && !out && !play && !perf && !bonus && !role && !start && !honor && !ring && !free) return o;
  const min = leagueOf(o.teamId)?.min ?? MIN_SALARY, was = o.salary * o.years + o.bonus, pot = was * (x ? COST[x] : 1) * (out ? 0.95 : 1) * (role ? 0.97 : 1) * (start ? 0.95 : 1) * (free ? 0.97 : 1);
  const a = play ? pot * 0.08 : 0, b = perf ? pot * 0.06 : 0, h = honor ? pot * 0.04 : 0, w = ring ? pot * 0.03 : 0, sure = pot - a - b - h - w;
  const share = bonus === 'none' ? 0 : bonus === 'high' ? Math.min(0.5, o.bonus / was + 0.2) : o.bonus / was;
  const salary = Math.max(min, tidy((sure * (1 - share)) / o.years));
  return {
    ...o, salary, bonus: n.kind === '연봉' || n.kind === '입단' || (n.home === 'posting' && !leagueOf(o.teamId)) ? 0 : Math.max(0, tidy(sure - salary * o.years)),
    incentive: o.incentive + tidy(a / o.years / ODDS.play), ...(perf ? { perf: tidy(b / o.years / ODDS.perf) } : {}), ...(honor ? { honor: tidy(h / o.years / ODDS.honor) } : {}), ...(ring ? { ring: tidy(w / o.years / ODDS.ring) } : {}), ...(free ? { post: true as const } : {}), ...(x ? { opt: x } : {}), ...(out ? { out: outAfter(o.years) } : {}), ...(role ? { role: true as const } : {}), ...(start ? { start: startFor(o.years) } : {}),
  };
}
/** 조항에 대한 선수의 마음 */
export function optionMood(p: Player, t: Pick<Terms, 'opt' | 'out' | 'role' | 'start' | 'honor' | 'ring' | 'post'>): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  if (t.opt) { score += LIKE[t.opt] - (t.opt === '구단' && p.personality === '신중' ? 3 : 0); reasons.push(t.opt === '구단' ? '구단 옵션에 대한 부담' : t.opt === '선수' ? '선택권을 주는 선수 옵션' : `${t.opt === '연장' ? '조건부 연장' : '상호 합의'} 조항`); }
  if (t.out) { score += p.personality === '야심' ? 7 : 4; reasons.push('다시 시장에 나갈 수 있는 옵트아웃'); }
  if (t.role) { score += p.goal === '주전 확보' || p.goal === '1군 정착' ? 7 : 4; reasons.push('구단의 기용 약속'); }
  if (t.start) { score += p.goal === '주전 확보' || p.goal === '1군 정착' ? 10 : 6; reasons.push('주전 보장'); }
  if (t.honor && (p.goal === '개인 타이틀' || p.goal === '베스트9')) { score += 3; reasons.push('목표와 맞는 수상 인센티브'); }
  if (t.ring && p.goal === '우승') { score += 3; reasons.push('목표와 맞는 우승 인센티브'); }
  if (t.post) { score += p.goal === '해외 진출' ? 8 : p.personality === '야심' ? 4 : 1; reasons.push('해외 진출을 허용하는 조항'); }
  return { score, reasons };
}
export const optionText = (c: { opt?: Extra; out?: number; role?: true; start?: number; post?: true; endYear?: number }, start?: number) => [c.opt && `${OPT_NAME[c.opt]} 1년`, c.out && `${start ? start + c.out - 1 : c.out}시즌 뒤 옵트아웃`, c.role && '첫 시즌 6월까지 기용 약속', c.start && (c.start > 1000 ? `${c.start}년까지 주전 보장` : start ? `${start + c.start - 1}년까지 주전 보장` : `첫 ${c.start}시즌 주전 보장`), c.post && '해외 진출 허용'].filter(Boolean).join(', ');

/* ---------- 인센티브 ---------- */
export const PLAY_RULE = (pos: string, abroad = false) => (pos === 'SP' ? '120이닝' : pos === 'RP' ? `${abroad ? 45 : 50}경기` : `${abroad ? 400 : 446}타석`);
export const PERF_RULE = (pos: string) => (pos === 'SP' ? '120이닝과 평균자책점 3.50 이하' : pos === 'RP' ? '45경기와 평균자책점 3.20 이하' : '400타석과 OPS .850 이상');
export const playMet = (p: Pick<Player, 'pos'>, bat?: BatLine, pit?: PitLine, abroad = false) => (bat ? bat.pa >= (abroad ? 400 : 446) : pit ? (p.pos === 'SP' ? pit.outs >= 360 : pit.g >= (abroad ? 45 : 50)) : false);
export const perfMet = (p: Pick<Player, 'pos'>, bat?: BatLine, pit?: PitLine) => (bat ? bat.pa >= 400 && ops(bat) >= 0.85 : pit ? (p.pos === 'SP' ? pit.outs >= 360 && era(pit) <= 3.5 : pit.g >= 45 && era(pit) <= 3.2) : false);
/** 그해 1군에서 MVP, 신인왕, 개인 타이틀, 베스트9 가운데 하나라도 받았는지 */
export const honorMet = (p: Pick<Player, 'awards'>, year: number) => p.awards.some((a) => a.startsWith(`${year} `) && !/국가대표$|우수선수$|영구결번$|명예의 전당$/.test(a));
/** 출장 기준을 얼마나 채웠는지. 1 이상이면 달성 */
export const playNear = (p: Pick<Player, 'pos'>, bat?: BatLine, pit?: PitLine, abroad = false) => (bat ? bat.pa / (abroad ? 400 : 446) : pit ? (p.pos === 'SP' ? pit.outs / 360 : pit.g / (abroad ? 45 : 50)) : 0);
/** 시즌 결산 때 한 번. 달성한 금액만 지급하고, 장부 키가 같아 두 번 정산되지 않는다 */
export function payIncentives(s: GameState, p: Player, bat?: BatLine, pit?: PitLine, abroad = false) {
  const c = p.contract;
  if (p.agencyId !== 'me' || !p.agent || !c || c.startYear > s.year || c.endYear < s.year) return;
  for (const [key, name, v, ok] of [['inc', '출장', c.incentive, playMet(p, bat, pit, abroad)], ['perf', '성적', c.perf ?? 0, perfMet(p, bat, pit)], ['honor', '수상', c.honor ?? 0, honorMet(p, s.year)], ['ring', '우승', c.ring ?? 0, hasRing(p, s.year)]] as const) {
    if (v && !ok && key === 'inc') incCase(s, p, playNear(p, bat, pit, abroad), v, PLAY_RULE(p.pos, abroad));
    if (!v || !ok) continue;
    const id = `${key}:${p.id}:${s.year}`;
    if (s.ledger.some((l) => l.key === id)) continue;
    post(s, id, '인센티브 수수료', feeOf(v, p.agent.fee), `${p.name} ${s.year} ${name} 인센티브 ${won(v)} 달성`, p.id);
    c.earned = (c.earned ?? 0) + v;
    addTrust(p, 2);
  }
}

/** 주전 보장 기준: 주전이 맡는 몫의 60%, 어기면 그해 연봉의 10%를 보상한다. 30일 넘게 다쳤던 해는 따지지 않는다 */
export const START = { share: 0.6, pay: 0.1, hurt: 30 } as const;
/** 시즌 결산 때 한 번. 구단이 주전 보장을 지키지 않았으면 보상금을 받고, 장부 키가 같아 두 번 정산되지 않는다 */
export function starterDue(s: GameState, p: Player, share: number) {
  const c = p.contract; if (p.agencyId !== 'me' || !p.agent || !c?.start || c.startYear > s.year || c.start < s.year || c.teamId !== p.teamId || p.duty?.until || share >= START.share) return;
  if (p.injuries.filter((x) => x.from.startsWith(String(s.year))).reduce((n, x) => n + x.days, 0) > START.hurt) return;
  const id = `start:${p.id}:${s.year}`, pay = tidy(c.salary * START.pay); if (s.ledger.some((l) => l.key === id)) return;
  post(s, id, '인센티브 수수료', feeOf(pay, p.agent.fee), `${p.name} ${s.year} 주전 보장 위반 보상금 ${won(pay)}`, p.id);
  addNews(s, '선수', `${p.name}, 주전 보장 위반 보상금 ${won(pay)}`, `${josa(teamName(p.teamId), '이/가')} 계약서의 출전 약속을 지키지 못했다. 올해 출장 비중은 주전의 ${Math.round(share * 100)}%다.`, { playerId: p.id, mine: true });
}

/* ---------- 11월 7일: 옵션 행사 ---------- */
/** 계약이 끝나면 시장에 나갈 수 있는지. FA 자격이 없는 비FA 다년계약 선수는 끝나도 구단이 보류권을 갖는다 */
const goesFree = (p: Player) => p.status !== '프로' || p.contract?.type === 'FA' || p.hadFa || faLeft(p) === 0;
const wantBack = (s: GameState, p: Player, c: Contract) => { const L = leagueOf(c.teamId); return ageOf(s, p) < 40 && (L ? leagueSalary(s, p, L) : c.type === 'FA' ? marketSalary(s, p) : Math.max(targetSalary(s, p), marketSalary(s, p) * 0.75)) >= c.salary * 0.92; };
function ask(s: GameState, p: Player, act: '선수' | '상호' | 'out') {
  const c = p.contract!, club = teamName(c.teamId), now = tidy(leagueOf(c.teamId) ? leagueSalary(s, p, leagueOf(c.teamId)!) : marketSalary(s, p)), left = c.endYear - s.year, free = goesFree(p), tail = free ? '' : ` FA 자격까지 ${faLeft(p)}시즌이 남아 계약이 끝나도 ${josa(club, '이/가')} 보류권을 갖고, 12월에 연봉 협상을 다시 합니다.`;
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'option', blocking: true, date: s.date, playerId: p.id, data: { act }, title: act === 'out' ? `${p.name}, 옵트아웃 결정` : `${p.name}, ${OPT_NAME[act]} 결정`,
    body: act === 'out' ? `${club}과의 계약이 ${left}년, 연봉 ${won(c.salary)}씩 남아 있습니다. 옵트아웃하면 남은 계약을 포기${free ? '하고 자유 계약 시장에 나갑니다.' : '합니다.'} 지금 시장이 보는 연봉은 ${won(now)} 안팎입니다.${tail}` : `${josa(club, '과/와')} ${s.year + 1}년에도 연봉 ${won(c.salary)}에 뛸 수 있습니다. 지금 시장이 보는 연봉은 ${won(now)} 안팎입니다.${tail}`,
    options: act === 'out' ? [{ id: 'stay', label: '계약 유지', primary: now <= c.salary }, { id: 'leave', label: '옵트아웃', primary: now > c.salary }] : [{ id: 'use', label: '1년 연장', primary: now <= c.salary }, { id: 'pass', label: free ? '시장으로' : '연봉 협상으로', primary: now > c.salary }],
  });
}
function extend(s: GameState, p: Player, why: string) {
  const c = p.contract!; c.endYear++; delete c.opt;
  // 늘어난 한 해의 금액만 계약 실적에 더한다
  if (p.agencyId === 'me') recordDeal(s, p, '옵션', dealTotal({ ...c, bonus: 0 }, 1), c.teamId);
  addNews(s, '계약', `${p.name}, ${teamName(p.contract!.teamId)}에서 ${s.year + 1}년까지`, `${why} 연봉은 ${won(p.contract!.salary)}이다.`, { playerId: p.id });
}
export function optionDay(s: GameState) {
  for (const p of Object.values(s.players)) {
    const c = p.contract;
    if (!c || p.nextContract || (!c.opt && !c.out) || (p.status !== '프로' && p.status !== '해외')) continue;
    const mine = p.agencyId === 'me';
    if (c.out === s.year && c.endYear > s.year) { if (mine) ask(s, p, 'out'); else delete c.out; continue; }
    if (!c.opt || c.endYear !== s.year) continue;
    const rec = [...p.career].reverse().find((x) => x.year === s.year), kind = c.opt;
    if (kind === '연장') {
      if (playMet(p, rec?.bat ?? rec?.osBat, rec?.pit ?? rec?.osPit, p.status === '해외')) extend(s, p, '출장 조건을 채워 계약이 1년 늘었다.');
      else { if (mine) optCase(s, p, playNear(p, rec?.bat ?? rec?.osBat, rec?.pit ?? rec?.osPit, p.status === '해외'), PLAY_RULE(p.pos, p.status === '해외')); delete c.opt; }
    } else if (kind === '구단' || kind === '상호') {
      if (!wantBack(s, p, c)) { delete c.opt; if (mine) addNews(s, '계약', `${teamName(c.teamId)}, ${p.name}의 옵션 포기`, '계약이 올해로 끝난다.', { playerId: p.id }); }
      else if (kind === '구단') extend(s, p, '구단이 옵션을 행사했다.');
      else if (mine) ask(s, p, '상호'); else delete c.opt;
    } else if (mine) ask(s, p, '선수'); else delete c.opt;
  }
}
export function resolveOption(s: GameState, p: Player, act: string, opt: string, done: (m: string) => Result): Result {
  const c = p.contract;
  if (!c) return done('계약이 이미 끝났습니다.');
  if (act === 'out') {
    delete c.out;
    if (opt !== 'leave') return done(`${josa(p.name, '은/는')} 계약을 유지했습니다.`);
    c.endYear = s.year;
    delete c.opt;
    // 해외 계약은 다음 날 만료 처리와 함께 시장에 나온다
    const free = goesFree(p); if (p.status === '프로' && free) declareFa(s, p);
    addTrust(p, 2);
    addNews(s, '계약', `${p.name}, 옵트아웃 행사`, free ? '남은 계약을 포기하고 시장의 평가를 다시 받기로 했다.' : '남은 계약을 포기하고 원소속구단과 연봉 협상을 다시 하기로 했다.', { playerId: p.id });
    return done(`${josa(p.name, '이/가')} 옵트아웃을 행사했습니다.`);
  }
  if (opt === 'use') { extend(s, p, act === '상호' ? '구단과 선수가 연장에 합의했다.' : '선수가 옵션을 행사했다.'); return done('계약을 1년 연장했습니다.'); }
  delete c.opt;
  if (!goesFree(p)) return done(`${josa(p.name, '은/는')} 옵션을 쓰지 않고 12월에 원소속구단과 연봉 협상을 합니다.`);
  if (p.status === '프로') declareFa(s, p);
  return done(`${josa(p.name, '은/는')} 옵션을 쓰지 않고 시장에 나가기로 했습니다.`);
}
