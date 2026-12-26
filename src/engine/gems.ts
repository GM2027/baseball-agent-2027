/**
 * 숨은 유망주 발굴 보고서와 아마추어·독립리그 경기 기록.
 * 후보는 실제 성적과 능력치에서 고르며, 발굴했다고 능력치나 성장 데이터를 바꾸지 않는다.
 * 보고서 문구는 화면에서 확인할 수 있는 사실만 쓴다.
 */
import { INDIE } from './data/indie';
import { power } from './founding';
import type { BatRatings, Find, FindKind, GameState, PitRatings, Player, RivalAgency } from './types';
import { DIFF } from './data/config';
import { leagueOf } from './data/overseas';
import { addDays, addNews, ageOf, chance, clamp, gauss, hash01, isPitcher, josa, nextId, pick, shuffle, teamSkill } from './util';
import { emptyBat, emptyPit, era, lineText, ops } from './stats';
import { at as stage, quickBat, quickPit } from './sim';
import { ENV, envOps } from './data/env';
import { agencyDemand, ratingKeys } from './value';
import { recruitBlock, rivalSign } from './recruiting';
import { fits } from './rivals';

const local = (p: Player) => p.nationality === '대한민국';
export { INDIE };

/* ---------- 고교·대학·독립리그 경기 ---------- */
/** 지금 뛰는 아마추어·독립리그 무대. 프로 선수는 null */
export const youthStage = (p: Player) => (p.status === '아마추어' && p.school ? { at: `${p.school.name} ${p.school.grade}학년`, level: p.school.level === '고교' ? 40 : 44 } : p.status === '무소속' && p.indie ? { at: p.indie, level: 48 } : null);
/** 4~9월 매주 월요일에 지난 한 주의 성적을 더한다 */
export function youthWeek(s: GameState) {
  const md = s.date.slice(5);
  if (md < '04-01' || md > '09-30') return;
  for (const p of Object.values(s.players)) {
    const at = youthStage(p);
    if (!at || p.injury || (p.status === '아마추어' && md > '09-12') || !chance(s, 0.7)) continue;
    if (isPitcher(p)) {
      const l = (p.minorPit ??= emptyPit()), er = l.er, sp = p.pos === 'SP';
      quickPit(s, p.ratings as PitRatings, 0, sp ? 15 : 6, sp ? 1 : 2, sp ? 1 : 0, stage(p.indie ? ENV.IND : ENV.YTH, at.level + 2), l);
      const d = l.er - er;
      if (chance(s, d <= 1 ? 0.5 : 0.2)) l.w++; else if (chance(s, d <= 1 ? 0.12 : 0.5)) l.l++;
    } else quickBat(s, p.ratings as BatRatings, 0, 8, 2, stage(p.indie ? ENV.IND : ENV.YTH, at.level + 2), (p.minorBat ??= emptyBat()));
  }
}
const grade = ({ minorBat: bat, minorPit: pit, indie }: Player) => (pit && pit.outs >= 45 ? clamp(((indie ? ENV.IND : ENV.YTH).era - era(pit)) / 1.3, -2.5, 2.5) : bat && bat.pa >= 40 ? clamp((ops(bat) - envOps(indie ? ENV.IND : ENV.YTH)) / 0.11, -2.5, 2.5) : null);
/** 1군 밖에서 낸 성적의 수준. 0이 보통, 1 이상이면 돋보인다. 표본이 부족하면 null */
export const stageForm = (p: Player) => grade(p) ?? (youthStage(p) ? p.youth?.at(-1)?.q ?? null : null);
export const stageText = (p: Player) => (p.minorBat || p.minorPit ? lineText(p.minorBat, p.minorPit) : youthStage(p) && p.youth?.length ? `${p.youth.at(-1)!.y}년 ${p.youth.at(-1)!.t}` : '');
/** 학교를 떠나거나 새 구단에 들어가기 전에 그 시즌 기록을 남긴다 */
export function closeYouth(s: GameState, p: Player) {
  const at = youthStage(p);
  if (!at || (!p.minorBat && !p.minorPit)) return;
  const q = grade(p);
  (p.youth ??= []).push({ y: s.year, at: at.at, ovr: p.ovr, t: lineText(p.minorBat, p.minorPit), ...(q === null ? {} : { q: Math.round(q * 10) / 10 }) });
  if (p.youth.length > 7) p.youth.shift();
  delete p.minorBat; delete p.minorPit;
}
export const closeAll = (s: GameState, status: '아마추어' | '무소속') => { for (const p of Object.values(s.players)) if (p.status === status) closeYouth(s, p); };
/** 3월 20일: 팀을 찾지 못한 선수는 계약 없이 독립리그 경기에 나서며 기회를 기다린다 */
export function joinIndie(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.status !== '무소속' || p.faMarket || p.indie || p.duty?.until || !local(p) || ageOf(s, p) > 32) continue;
    p.indie = pick(s, INDIE);
    if (p.agencyId === 'me') addNews(s, '선수', `${p.name}, 독립리그 ${p.indie}에서 출전`, '구단 계약 없이 경기에 나서며 프로 구단의 제안을 기다린다.', { playerId: p.id });
  }
}

/* ---------- 발굴 ---------- */
export function kindOf(s: GameState, p: Player): FindKind {
  if (p.status === '아마추어') return p.school?.level === '대학' ? '대학야구' : '무명 고교';
  if (p.status === '해외') return '현지 선수';
  if (p.status === '프로') return '2군 저평가';
  if (p.indie) return '독립리그';
  if (!p.career.length && !p.service) return '드래프트 미지명';
  return (p.releasedYear ?? s.year) < s.year && s.date.slice(5) >= '02-01' || p.faMarket ? '장기 미계약' : '프로 방출';
}
/** 주목받지 못했지만 성적이나 실력이 눈에 띄는 선수인지 */
function overlooked(s: GameState, p: Player, bar: Record<string, number>): boolean {
  const f = stageForm(p), age = ageOf(s, p);
  // 독립리그나 해외에서 돌아와 지명받은 선수는 학교가 없다
  if (p.status === '아마추어') return !!p.school && p.ovr < bar[p.school.level] && f !== null && f >= 0.5;
  if (p.status === '프로') return p.squad === '2군' && age <= 28 && p.fame < 35 && (f !== null && f >= 0.6 || p.ovr >= bar.first);
  return p.status === '무소속' && age <= 34 && (f !== null && f >= 0.4 || p.ovr >= bar.first - 3);
}
const RECENT = 300;
export function addFind(s: GameState, p: Player, by: Find['by'], accuracy: number) {
  p.scout = Math.max(p.scout, Math.round(accuracy)); p.shortlist = true;
  s.finds = s.finds.filter((f) => f.pid !== p.id);
  s.finds.unshift({ pid: p.id, d: s.date, kind: kindOf(s, p), ovr: p.ovr, by });
  if (s.finds.length > 40) s.finds.length = 40;
}
/** 매달 15일: 스카우트 인맥으로 들어오는 제보. 한 해 서너 번 */
export function monthlyTip(s: GameState) {
  const m = Number(s.date.slice(5, 7));
  if (m < 4 || m === 11 || !chance(s, 0.36 + power(s) / 320 + s.agency.office * 0.05)) return;
  const all = Object.values(s.players).filter((p) => local(p) && p.agencyId !== 'me' && p.status !== '은퇴' && p.status !== '해외');
  const cut = (l: number[], q: number) => l.sort((a, b) => b - a)[Math.floor(l.length * q)] ?? 60;
  const bar = { 고교: cut(all.filter((p) => p.school?.level === '고교').map((p) => p.ovr), 0.15), 대학: cut(all.filter((p) => p.school?.level === '대학').map((p) => p.ovr), 0.15), first: 58 };
  const known = new Set(s.finds.filter((f) => f.d > addDays(s.date, -RECENT)).map((f) => f.pid));
  const pool = all.filter((p) => !known.has(p.id) && !recruitBlock(s, p) && overlooked(s, p, bar));
  const kinds = shuffle(s, [...new Set(pool.map((p) => kindOf(s, p)))]);
  if (!kinds.length) return;
  // 성적과 나이를 주로 보고, 스카우트의 안목은 오차가 크다. 좋은 선수를 늘 맞히지는 못한다
  const eye = 11 - (power(s) + teamSkill(s)) * 0.025;
  const best = pool.filter((p) => kindOf(s, p) === kinds[0]).map((p) => ({ p, v: (stageForm(p) ?? 0) * 4 + p.ovr * 0.4 - ageOf(s, p) * 0.5 + (p.pot - p.ovr) * 0.35 + gauss(s, 0, eye) })).sort((a, b) => b.v - a.v)[0].p;
  addFind(s, best, '제보', 60 + power(s) * 0.2);
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 45), playerId: best.id, title: `발굴 제보: ${best.name} (${kinds[0]})`,
    body: `${best.pos}, ${ageOf(s, best)}세, OVR ${best.ovr}. ${stageText(best) || opinion(s, best)}`,
    options: [{ id: 'report', label: '보고서 보기', primary: true }, { id: 'ok', label: '확인' }],
  });
}

/* ---------- 경쟁 ---------- */
/** 이 선수를 지켜보는 다른 에이전시 */
export function watchers(s: GameState, p: Player): RivalAgency[] {
  if (p.status === '은퇴' || !local(p)) return [];
  const d = agencyDemand(p), f = Math.max(0, stageForm(p) ?? 0), ym = s.date.slice(0, 7);
  return s.rivals.filter((r) => r.id !== p.agencyId && r.reputation >= d - 18 && hash01(r.id + p.id + ym) < 0.02 + d / 500 + f * 0.02 + (r.scouting - 50) / 900 + (fits(s, r, p) ? 0.03 : 0)).slice(0, 5);
}
/** 매주: 발굴한 선수를 다른 에이전시가 먼저 데려갈 수 있다 */
export function rivalsOnFinds(s: GameState) {
  for (const f of s.finds) {
    const p = s.players[f.pid];
    if (!p || p.agencyId || p.promised || p.status === '은퇴' || f.d < addDays(s.date, -240)) continue;
    const list = watchers(s, p);
    if (!list.length || !chance(s, clamp(list.length * 0.013 * DIFF[s.difficulty].rivals, 0, 0.09))) continue;
    const r = pick(s, list);
    rivalSign(s, p, r.id);
    addNews(s, '업계', `${josa(r.name, '이/가')} ${p.name} 먼저 영입`, '우리가 보고서로 살펴보던 선수가 다른 에이전시와 계약했다.', { playerId: p.id, mine: true });
  }
}

/* ---------- 보고서 문구 ---------- */
export function strengths(p: Player): { good: string[]; bad: string[] } {
  const r = p.ratings as unknown as Record<string, number>;
  const by = ratingKeys(p).map(([k, label]) => `${label} ${Math.round(r[k])}`).sort((a, b) => Number(b.split(' ').at(-1)) - Number(a.split(' ').at(-1)));
  return { good: by.slice(0, 2), bad: by.slice(-2).reverse() };
}
export function opinion(s: GameState, p: Player): string {
  const f = stageForm(p), age = ageOf(s, p), hurt = p.injuries.some((x) => x.days >= 60 && x.from >= addDays(s.date, -730));
  const L = p.status === '해외' ? leagueOf(p.overseas) : null;
  const now = L ? (p.ovr >= L.need ? `${L.name} 주전으로 뛸 수 있는 실력입니다.` : p.ovr >= L.level - 2 ? `${L.name} 1군에서 자리를 다툴 수준입니다.` : `${L.name}에서 자리를 지키려면 기량을 더 끌어올려야 합니다.`) : p.ovr >= 62 ? '당장 1군에서 뛸 수 있는 실력입니다.' : p.ovr >= 55 ? '1군 백업 자리를 노려볼 수준입니다.' : p.status === '아마추어' ? '프로 1군까지는 시간이 필요한 단계입니다.' : '1군에 서려면 기량을 더 끌어올려야 합니다.';
  const form = f === null ? '이번 시즌 기록이 적어 더 지켜봐야 합니다.' : f >= 1.4 ? '지금 무대에서는 성적이 확실히 돋보입니다.' : f >= 0.5 ? '지금 무대에서 준수한 성적을 내고 있습니다.' : f > -0.5 ? '성적은 평범한 편입니다.' : '성적이 좋지 않습니다.';
  const last = age <= 22 ? '나이가 어려 기다릴 여유가 있지만 성장을 장담할 수는 없습니다.' : age <= 27 ? '출전 기회를 얻느냐가 앞으로를 가를 것으로 보입니다.' : '길게 키우기보다 바로 쓸 자리를 찾아 주는 편이 맞습니다.';
  return [now, ...(L ? [] : [form]), ...(hurt ? ['최근 큰 부상이 있어 몸 상태를 확인해야 합니다.'] : []), last].join(' ');
}
