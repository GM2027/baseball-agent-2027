/**
 * 시장 가치: 지금 FA로 나온다면 기대할 수 있는 계약 규모의 추정치. 실제 계약이나 재정에는 반영되지 않는다.
 * 시즌 초, 중반, 종료 때 다시 평가하며 한 번에 움직이는 폭을 제한한다. pot, growth, dev는 읽지 않는다.
 */
import type { GameState, MarketPoint, Player, Position } from './types';
import { addNews, ageOf, clamp, clients, isPitcher, tidy, won } from './util';
import { estimate, faLeft, marketParts, marketSalary, marketValue, PART_NAME, targetSalary, type PartKey } from './value';
import { leagueOf } from './data/overseas';

const POS: Position[] = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const SLOTS: Record<string, number> = { SP: 5, RP: 6 };
const local = (p: Player) => p.nationality === '대한민국';
const inMarket = (p: Player) => p.status === '프로' || p.status === '해외' || p.status === '무소속';

/** 포지션별 수요. 각 구단 주전의 수준이 낮고 시장에 나온 선수가 적을수록 1보다 커진다 */
export function setDemand(s: GameState) {
  const by: Record<string, Record<string, number[]>> = {}, supply: Record<string, number> = {};
  for (const p of Object.values(s.players)) {
    if (p.status === '프로' && p.teamId) ((by[p.pos] ??= {})[p.teamId] ??= []).push(p.ovr);
    if (p.status === '무소속' && p.ovr >= 58) supply[p.pos] = (supply[p.pos] ?? 0) + 1;
  }
  const level = Object.fromEntries(POS.map((pos) => {
    const n = SLOTS[pos] ?? 1, clubs = Object.values(by[pos] ?? {}).map((l) => { const top = l.sort((a, b) => b - a).slice(0, n); return top.reduce((a, b) => a + b, 0) / n; });
    return [pos, clubs.length ? clubs.reduce((a, b) => a + b, 0) / Math.max(10, clubs.length) : 60];
  }));
  const mean = POS.reduce((n, pos) => n + level[pos], 0) / POS.length;
  s.demand = Object.fromEntries(POS.map((pos) => [pos, Math.round(clamp(1 + (mean - level[pos]) * 0.012 - (supply[pos] ?? 0) / (SLOTS[pos] ?? 1.5) * 0.008, 0.93, 1.08) * 1000) / 1000]));
}

/* ---------- 유사 계약 ---------- */
const yearly = (p: Player) => p.contract!.salary + p.contract!.bonus / Math.max(1, p.contract!.endYear - p.contract!.startYear + 1);
const gap = (s: { year: number }, a: Player, b: Player) => Math.abs(a.ovr - b.ovr) + Math.abs(ageOf(s, a) - ageOf(s, b)) * 0.6;
/** 포지션, 나이, 실력이 비슷한 선수의 실제 계약. FA가 가까우면 FA 계약과, 아니면 연차가 비슷한 연봉 계약과 견준다 */
export function similar(s: GameState, p: Player, n = 3): Player[] {
  const fa = p.hadFa || !!p.faMarket || faLeft(p) <= 1;
  const all = Object.values(s.players).filter((x) => x.id !== p.id && x.status === '프로' && local(x) && x.contract && (fa ? x.contract.type === 'FA' || x.contract.type === '다년' : x.contract.type !== 'FA' && Math.abs(x.service - p.service) <= 2));
  const same = all.filter((x) => x.pos === p.pos), list = same.length >= n ? same : all.filter((x) => isPitcher(x) === isPitcher(p));
  return list.sort((a, b) => gap(s, a, p) - gap(s, b, p) || (a.id < b.id ? -1 : 1)).slice(0, n);
}

/* ---------- 정기 평가 ---------- */
export const PHASE = ['시즌 초', '시즌 중반', '시즌 종료'] as const;
const LIMIT = [0.08, 0.12, 0.22];
/** k: 0 시즌 초, 1 시즌 중반, 2 시즌 종료 */
export function revalue(s: GameState, k: 0 | 1 | 2) {
  setDemand(s);
  const deals = Object.values(s.players).filter((x) => x.status === '프로' && local(x) && x.contract?.type === 'FA' && x.contract.startYear >= s.year - 2);
  for (const p of Object.values(s.players)) {
    if (!inMarket(p)) continue;
    let v = estimate(s, p);
    if (p.ovr >= 58) {
      // 비슷한 선수의 최근 FA 계약을 조금 참고한다
      const near = deals.filter((x) => x.id !== p.id && isPitcher(x) === isPitcher(p) && gap(s, x, p) <= 6).sort((a, b) => gap(s, a, p) - gap(s, b, p) || (a.id < b.id ? -1 : 1)).slice(0, 3);
      if (near.length) v *= clamp(0.88 + 0.12 * (near.reduce((n, x) => n + yearly(x), 0) / near.length / marketSalary(s, p)), 0.94, 1.06);
    }
    const old = p.mv?.at(-1)?.v;
    if (old) { const l = LIMIT[k] * (old < 15000 ? 1.4 : 1); v = clamp(v, old * (1 - l), old * (1 + l * 1.15)); }
    const list = (p.mv ?? []).filter((m) => (m.y < s.year ? m.k === 2 : m.k !== k));
    list.push({ y: s.year, k, v: tidy(v) });
    p.mv = list.slice(-16);
  }
  if (k !== 2) return;
  const top = clients(s).map((p) => ({ p, r: yoy(s, p) ?? 0 })).sort((a, b) => b.r - a.r)[0];
  if (top && top.r >= 0.1) addNews(s, '선수', `${top.p.name}, 시장 가치 ${Math.round(top.r * 100)}% 상승`, `시즌 종료 평가에서 예상 FA 총액이 ${won(marketValue(s, top.p))} 안팎으로 올랐다. 실제 계약 금액이 바뀌는 것은 아니다.`, { playerId: top.p.id });
}
/** 지난해 말의 선수. 그때까지의 기록만 남긴다 */
function asOf(p: Player, y: number): Player | null {
  const rec = p.career.find((c) => c.year === y), later = p.career.find((c) => c.year === y + 1);
  const ovr = rec?.ovr ?? (later || p.lastOvr === undefined ? undefined : p.lastOvr);
  if (ovr === undefined) return null;
  return { ...p, ovr, career: p.career.filter((c) => c.year <= y), bat: undefined, pit: undefined, osBat: undefined, osPit: undefined, awards: p.awards.filter((a) => Number(a.slice(0, 4)) <= y), injuries: p.injuries.filter((x) => Number(x.from.slice(0, 4)) <= y), faMarket: undefined, mv: undefined };
}
/** 시장 가치가 생기기 전의 저장과 새 게임: 남아 있는 기록으로 지난 값과 현재 값을 계산한다 */
export function ensureMarket(s: GameState) {
  if (!s.demand) setDemand(s);
  const md = s.date.slice(5), k = md >= '11-02' ? 2 : md >= '07-10' ? 1 : 0;
  for (const p of Object.values(s.players)) {
    if (p.mv || !inMarket(p)) continue;
    const list: MarketPoint[] = [];
    let v = estimate(s, p);
    list.push({ y: s.year, k, v });
    // 지난 값도 정기 평가처럼 한 해에 움직이는 폭을 제한한다
    for (let y = s.year - 1; y >= s.year - 6; y--) { const old = asOf(p, y); if (!old) continue; v = tidy(clamp(estimate({ year: y }, old), v * 0.8, v * 1.25)); list.unshift({ y, k: 2, v }); }
    p.mv = list;
  }
}
/** 능력치를 직접 바꾼 선수는 지금 값을 다시 계산한다 */
export function refreshValue(s: GameState, p: Player) {
  const last = p.mv?.at(-1), v = estimate(s, p);
  // 편집으로 달라진 만큼은 가치가 오르내린 것으로 보이지 않게 지난 값도 함께 맞춘다
  if (last && v !== last.v) { const r = v / last.v; for (const m of p.mv!) m.v = tidy(m.v * r); last.v = v; }
}

/* ---------- 프로필 표시 ---------- */
/** 지난해 말과 비교한 변동률 */
export function yoy(s: GameState, p: Player): number | null {
  const old = p.mv?.filter((m) => m.y === s.year - 1).at(-1)?.v;
  return old ? marketValue(s, p) / old - 1 : null;
}
/** 다음 계약에서 기대할 수 있는 연봉. 보류권이 풀리지 않은 선수는 원소속구단과의 적정 연봉 */
export const expectedSalary = (s: GameState, p: Player) => (p.status === '해외' && leagueOf(p.overseas ?? '') ? tidy(marketSalary(s, p) * leagueOf(p.overseas!)!.mult) : p.status === '프로' && faLeft(p) > 0 ? targetSalary(s, p) : marketSalary(s, p));
export const faRange = (s: GameState, p: Player): [number, number] => { const v = marketValue(s, p); return [tidy(v * 0.85), tidy(v * 1.15)]; };
/** 지난해 말과 비교해 값을 올리고 내린 요인. 비율은 시장 가치에 준 영향 */
export function drivers(s: GameState, p: Player): { name: string; r: number }[] {
  const now = marketParts(s, p), old = asOf(p, s.year - 1);
  if (!old) return [];
  const was = marketParts({ year: s.year - 1 }, old);
  return (Object.keys(now) as PartKey[]).map((k) => ({ name: PART_NAME[k], r: now[k] / was[k] - 1 })).filter((x) => Math.abs(x.r) >= 0.008).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 5);
}
