/**
 * 해외 구단의 관심도. 리그가 요구하는 1군 기준 기량에 능력치를 견주고, 최근 세 시즌 성적, 나이, 국가대표와 수상,
 * 부상, 포지션 수요, 적응 가능성, 성장세를 더한다. 1군은 당장의 전력을 뽑으므로 숨은 성장 데이터는 쓰지 않는다.
 * 관심이 높아도 제안을 보장하지 않으며, 제안은 협상 시장에서만 나온다.
 */
import type { GameState, Player } from './types';
import { served } from './intl';
import { isMajor, isOpen, LEAGUES, leagueOf, OVERSEAS, OVERSEAS_CLUBS, SCOUTS, type OverseasLeague } from './data/overseas';
import { teamName } from './data/teams';
import { addNews, ageOf, clamp, clients, diffDays, hash01, isPitcher, josa } from './util';
import { latestLine, lineText } from './stats';
import { marketOvr, ratingKeys } from './value';
import { isNative } from './foreign';
import { heatGate } from './heat';
import { recruitScope } from './recruiting';

export const STAGES = ['관심 없음', '선수 관찰', '스카우트 파견', '영입 검토', '적극적인 관심', '공식 계약 제안'] as const;
export const MIN_INTEREST = 38;
const STEP = [22, MIN_INTEREST, 55, 72];
export const stageOf = (v: number) => STEP.filter((x) => v >= x).length;

/** 리그 등록 조건 */
export const canRegister = (s: GameState, p: Player, L: OverseasLeague) => ageOf(s, p) <= L.maxAge && (!L.needPro || p.service >= 1 || p.career.some((c) => c.overseas) || isNative(p));
/** 이 선수를 지켜보는 구단인지. 선수마다 리그별로 정해진 수의 구단만 관심을 가지며, 게임 내내 바뀌지 않는다 */
const near = new Map<string, Set<string>>();
export function scouting(p: Pick<Player, 'id' | 'overseas'>, clubId: string): boolean {
  const L = OVERSEAS[clubId].league;
  if (p.overseas === clubId || !isMajor(L)) return true;
  const key = p.id + L;
  let set = near.get(key);
  if (!set) {
    if (near.size > 3000) near.clear();
    set = new Set(OVERSEAS_CLUBS.filter((c) => c.league === L).map((c) => [hash01(`${p.id}${c.id}eye`), c.id] as const).sort((a, b) => a[0] - b[0]).slice(0, SCOUTS[L]).map((x) => x[1]));
    near.set(key, set);
  }
  return set.has(clubId);
}
/** 지금 신분으로 옮겨 갈 수 있는 리그인지. 지금 열려 있는 리그만 해당한다. 국내 구단과 계약 중이면 포스팅을 받는 리그만 가능하다. 대만은 방출 선수와 주전에서 밀린 FA가 찾는다 */
export const canMove = (p: Player, L: OverseasLeague) => isOpen(L.id) && (L.posting || (p.status === '무소속' && (!p.faMarket || p.ovr <= L.bar + 4)) || isNative(p));

/** 초반에는 소속 선수가 국내 구단의 제안만 받는다. 유망 에이전시 단계에 오르면 해외 구단과의 길이 열리고, 이미 해외에서 뛰는 선수에게는 해당하지 않는다 */
export const abroadShut = (s: GameState, p: Player) => p.agencyId === 'me' && p.status !== '해외' && !isNative(p) && recruitScope(s) < 2;
export const ABROAD_FROM = '유망 에이전시부터';

/** 대만 구단이 등록하는 외국인 선수 수 */
export const TW_FOREIGN = 4;
/** 대만 구단에 남은 외국인 자리. 화면에 나오지 않는 외국인 선수가 해마다 한 명에서 세 명까지 있다 */
export const foreignLeft = (s: GameState, clubId: string) => TW_FOREIGN - 1 - Math.floor(hash01(`${s.id}${clubId}${s.year}alien`) * 3) - Object.values(s.players).filter((p) => p.overseas === clubId && p.status === '해외' && p.nationality !== '대만').length;

const demand = (clubId: string, pos: string, year: number) => hash01(clubId + pos + year);
export const demandText = (clubId: string, pos: string, year: number) => { const v = demand(clubId, pos, year); return v >= 0.66 ? '보강이 급함' : v >= 0.33 ? '보통' : '여유 있음'; };
/** 구단마다 다른 재정 규모. 제안 금액에 곱한다 */
export const richness = (clubId: string) => 0.92 + hash01(`${clubId}rich`) * 0.16;

export interface Reason { name: string; v: number }
/** 관심도를 정하는 항목. 화면 안내에도 쓴다 */
export const FACTORS = '능력치, 최근 3시즌 성적, 나이, 국가대표와 수상, 부상 이력, 포지션 수요, 적응 가능성, 성장세, 쇼케이스와 현지 제휴사';
/** 기준 기량에 딱 맞고 다른 조건이 평범한 선수의 관심도. 현지 선수는 옮겨 오는 부담이 없어 조금 높다 */
const BASE = 44, HOME_BASE = 50;
/** 관심을 보인 구단이 실제로 제안할 확률. 기준을 갓 넘은 선수는 셋 중 한 곳 남짓만 제안한다 */
export const abroadOdds = (interest: number) => clamp((interest - 14) / 90, 0.15, 0.8);
/** 기준과의 차이가 관심도를 움직이는 폭. 기준에서 4까지 모자란 정상급 선수는 1군에서도 살펴보고, 그 아래는 빠르게 멀어진다 */
const ability = (gap: number, strict: boolean) => (gap >= 0 ? Math.min(18, gap * 4) : strict ? gap * 6 : -Math.min(-gap * 6, Math.min(NEAR, -gap) * 2.5 + Math.max(0, -gap - NEAR) * 11));
export const NEAR = 4;
export function interestParts(s: GameState, p: Player, clubId: string): Reason[] {
  const L = leagueOf(clubId)!, age = ageOf(s, p), v = marketOvr(p), home = isNative(p) && (p.nationality === '대만') === (L.id === 'TWL'), bar = home ? L.need : L.bar, last = p.career.at(-1), r = p.ratings as unknown as Record<string, number>, since = (y: string) => Number(y.slice(0, 4)) >= s.year - 2;
  const tools = isPitcher(p) ? ['velocity', 'control', 'breaking'] : ['power', 'contact', 'defense'], best = tools.reduce((a, b) => (r[b] > r[a] ? b : a));
  const hurt = p.injuries.filter((x) => since(x.from)).reduce((n, x) => n + x.days, 0), nat = p.awards.filter((a) => since(a) && a.endsWith('국가대표')).length, titles = p.awards.filter(since).length - nat, cup = Math.max(0, ...(p.intl ?? []).filter((c) => c.y >= s.year - 1).map((c) => (c.mvp ? 5 : c.top ? 3 : /^(우승|금메달)$/.test(c.r) ? 1 : 0)));
  return [
    { name: '능력치', v: ability(p.ovr - bar, home || !L.posting) },
    { name: '최근 3시즌 성적', v: (v - p.ovr) * 5 },
    { name: '나이', v: L.posting ? (age <= 26 ? 2 : 0) - Math.max(0, age - 29) * 5 : -Math.max(0, age - 33) * 4 },
    { name: ratingKeys(p).find(([k]) => k === best)![1], v: clamp((r[best] - p.ovr) * 0.4 - 2, -2, 5) },
    { name: '국가대표와 수상', v: Math.min(8, nat * 2 + titles * 2) },
    ...(cup ? [{ name: '국제대회 활약', v: cup }] : []),
    ...(p.nationality !== '대한민국' ? [] : p.duty?.medal ? [{ name: '병역 특례', v: 3 }] : served(s, p) ? [] : [{ name: '병역 미필', v: -2 }]),
    { name: '부상 이력', v: -Math.min(12, hurt / 20) },
    { name: '적응 가능성', v: (p.career.some((c) => c.overseas) ? 6 : 0) + (p.personality === '야심' || p.personality === '낙천' ? 2 : p.personality === '의리' ? -3 : 0) },
    { name: `${p.pos} 수요`, v: (demand(clubId, p.pos, s.year) - 0.5) * 16 },
    { name: '스카우트 평가', v: (hash01(clubId + p.id + s.year) - 0.5) * 12 },
    { name: '성장세', v: age <= 27 ? clamp((p.ovr - (last?.ovr ?? p.ovr)) * 0.8, 0, 4) : 0 },
    // 국내 리그와 상대 리그의 경쟁력 변화. 첫 평가 때와 같으면 항목이 없다
    ...(p.nationality === '대한민국' && heatGate(s, L.id) ? [{ name: '리그 경쟁력', v: heatGate(s, L.id) }] : []),
    { name: '예산 부담', v: L.posting ? 0 : -Math.max(0, v - bar - 8) * 9 },
    { name: '현재 소속', v: p.overseas === clubId ? 10 : 0 },
    // 쇼케이스를 본 구단은 이듬해 6월까지 그 인상을 기억한다
    { name: '쇼케이스', v: p.show && (p.show.y === s.year || (p.show.y === s.year - 1 && s.date.slice(5) < '07-01')) && p.show.at.includes(clubId) ? p.show.v : 0 },
    // 포스팅 공시를 낸 리그의 구단은 그 겨울에 선수를 더 자세히 살핀다
    ...(p.posted?.y === s.year && p.posted.to === L.id ? [{ name: '포스팅 공시', v: 6 }] : []),
    { name: '현지 제휴사', v: p.agencyId === 'me' ? s.partners?.find((x) => x.league === L.id)?.lift ?? 0 : 0 },
  ];
}
export function overseasInterest(s: GameState, p: Player, clubId: string): number {
  const L = leagueOf(clubId)!;
  if (!canRegister(s, p, L) || !scouting(p, clubId)) return 0;
  const v = Math.round(clamp((isNative(p) ? HOME_BASE : BASE) + interestParts(s, p, clubId).reduce((n, x) => n + x.v, 0), 0, 98));
  return v && L.id === 'TWL' && p.nationality !== '대만' && p.overseas !== clubId && foreignLeft(s, clubId) <= 0 ? 0 : v;
}

/* ---------- 소속 선수의 관심 단계 기록 ---------- */
const reach = (s: GameState, p: Player) => (abroadShut(s, p) ? [] : OVERSEAS_CLUBS).filter((c) => canMove(p, LEAGUES[c.league]) && scouting(p, c.id)).map((c) => ({ id: c.id, v: overseasInterest(s, p, c.id) }));
const watchable = (p: Player) => p.nationality === '대한민국' && (p.status === '프로' || p.status === '무소속') && !p.duty?.until;
export interface Watcher { id: string; stage: number; v: number }
/** 관심을 보이는 구단. 소속 선수는 매달 갱신한 단계를, 다른 선수는 지금 평가를 보여 준다 */
export function watchersOf(s: GameState, p: Player): Watcher[] {
  if (!watchable(p)) return [];
  const offers = new Set(s.negotiations.find((n) => n.playerId === p.id && n.status === '진행')?.offers.map((o) => o.teamId));
  return reach(s, p).map((x) => ({ ...x, stage: offers.has(x.id) ? 5 : p.watch ? p.watch.st[x.id] ?? 0 : stageOf(x.v) })).filter((x) => x.stage > 0).sort((a, b) => b.stage - a.stage || b.v - a.v);
}
function look(s: GameState, p: Player): string {
  const l = latestLine(p), t = lineText(l.bat, l.pit);
  return t === '1군 기록 없음' ? `OVR ${p.ovr}의 기량` : t;
}
/** 매월 1일(4~11월): 한 번에 한 단계씩만 움직인다 */
export function updateWatch(s: GameState) {
  for (const p of clients(s)) {
    if (!watchable(p)) { delete p.watch; continue; }
    const first = !p.watch, w = (p.watch ??= { st: {}, log: [] }), log = (t: string) => { w.log.unshift({ d: s.date, t }); if (w.log.length > 10) w.log.length = 10; };
    const top = { n: 0, id: '' };
    for (const { id, v } of reach(s, p)) {
      const old = w.st[id] ?? 0, aim = stageOf(v), now = first ? aim : old + Math.sign(aim - old);
      if (now) w.st[id] = now; else delete w.st[id];
      if (first) { if (now > top.n) Object.assign(top, { n: now, id }); continue; }
      if (now > old) {
        log(`${teamName(id)}, ${STAGES[now]} 단계로. ${look(s, p)}`);
        if (now >= 3 && now > top.n) Object.assign(top, { n: now, id });
      } else if (now < old && old >= 2) log(`${teamName(id)}의 관심이 ${STAGES[now]} 단계로 낮아짐`);
      else if (now >= 2 && hash01(id + p.id + s.date) < 0.2) log(`${teamName(id)} 스카우트가 경기를 관찰. ${look(s, p)}`);
    }
    for (const id of Object.keys(w.st)) if (!canMove(p, leagueOf(id)!) || !scouting(p, id)) delete w.st[id];
    if (first) { if (top.id) log(`${teamName(top.id)} 등 해외 구단 ${Object.keys(w.st).length}곳이 지켜보고 있음을 확인`); continue; }
    if (top.id && (!w.told || diffDays(w.told, s.date) > 150)) { w.told = s.date; addNews(s, '선수', `${teamName(top.id)}, ${p.name}에게 ${STAGES[top.n]}`, `${josa(leagueOf(top.id)!.name, '이/가')} 주목하고 있다. ${look(s, p)}. 관심이 곧 계약 제안을 뜻하지는 않는다.`, { playerId: p.id, ev: 'international_meeting' }); }
  }
}
