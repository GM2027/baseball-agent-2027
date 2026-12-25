/**
 * 시장 가치: 지금 FA로 나온다면 기대할 수 있는 계약 규모의 추정치. 실제 계약이나 재정에는 반영되지 않는다.
 * 시즌 초, 중반, 종료 때 다시 평가하며 한 번에 움직이는 폭을 제한한다.
 * 그 사이의 큰 사건(장기 부상, 같은 포지션의 FA 계약)은 조금만 움직인다. 화면에 보이는 요인에는 숨은 성장 값을 쓰지 않는다.
 */
import type { GameState, LgAvg, MarketPoint, Player, Position } from './types';
import { addNews, ageOf, clamp, clients, isPitcher, tidy, won } from './util';
import { era, ops, sumLines, whip } from './stats';
import { estimate, faLeft, form3, leagueSalary, marketParts, marketSalary, marketValue, liftOf, PART_NAME, prizeOf, targetSalary, type PartKey } from './value';
import { foreignPay } from './worth';
import { leagueOf } from './data/overseas';

const POS: Position[] = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const SLOTS: Record<string, number> = { SP: 5, RP: 6 };
const local = (p: Player) => p.nationality === '대한민국';
const inMarket = (p: Player) => p.status === '프로' || p.status === '해외' || p.status === '무소속';

/* ---------- 몸값의 기준 ---------- */
/** 게임을 시작할 때 주전급 선수층의 평균 OVR. 이 값이 없는 예전 저장의 기준이 된다 */
export const LEVEL0 = 65;
/** 구단마다 27명꼴인 주전급 국내 선수의 평균 OVR */
export function levelOf(s: GameState): number {
  const l = Object.values(s.players).filter((p) => p.status === '프로' && local(p)).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 270);
  return l.length ? l.reduce((a, b) => a + b, 0) / l.length : LEVEL0;
}
function average(s: GameState, y: number): LgAvg | null {
  const rows = Object.values(s.players).filter(local).map((p) => (y === s.year && (p.bat || p.pit) ? p : p.career.find((c) => c.year === y))), b = sumLines(rows.map((r) => r?.bat)), t = sumLines(rows.map((r) => r?.pit));
  if (!b || !t || b.pa < 4000 || t.outs < 3000) return null;
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return { ops: r3(ops(b)), era: r3(era(t)), whip: r3(whip(t)), k9: r3((t.so * 27) / t.outs) };
}
/** 리그 평균과 구단 예산을 새로 읽는다. 선수층 전체가 좋아지면 기준도 해마다 조금씩 따라 올린다 */
export function setPay(s: GameState, k: 0 | 1 | 2) {
  const fresh = !s.pay, b = (s.pay ??= { base: s.date === s.startDate ? levelOf(s) : LEVEL0, shift: 0, lg: {}, money: 1 });
  for (const y of fresh ? [s.year - 3, s.year - 2, s.year - 1, s.year] : [s.year]) { const a = average(s, y); if (a) b.lg[y] = a; }
  for (const y of Object.keys(b.lg)) if (Number(y) < s.year - 4) delete b.lg[Number(y)];
  if (k === 2 && !fresh) { // 선수층이 좋아진 만큼의 일부는 실제로 몸값에 남는다
    const to = (levelOf(s) - b.base) * 0.75; b.shift = Math.round((b.shift + clamp(to - b.shift, -1.3, 1.3)) * 100) / 100; }
  let pay = 0, cap = 0;
  for (const p of Object.values(s.players)) if (p.status === '프로' && local(p) && p.contract) pay += p.contract.salary + p.contract.bonus / Math.max(1, p.contract.endYear - p.contract.startYear + 1);
  for (const t of Object.values(s.teams)) cap += t.cap;
  // 구단들이 예산을 거의 다 쓴 해에는 시장이 조금 식는다
  b.money = cap ? Math.round(clamp(1 + (1 - pay / cap - 0.14) * 0.25, 0.95, 1.03) * 1000) / 1000 : 1;
}

/** 포지션별 수요. 각 구단 주전의 수준이 낮고 시장에 나온 선수가 적을수록 1보다 커진다 */
export function setDemand(s: GameState) {
  const by: Record<string, Record<string, number[]>> = {}, supply: Record<string, number> = {};
  for (const p of Object.values(s.players)) {
    if (p.status === '프로' && p.teamId && !p.duty?.until) ((by[p.pos] ??= {})[p.teamId] ??= []).push(p.ovr);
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
  setPay(s, k); setDemand(s);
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
    // 상을 받은 해에는 평가가 오르는 폭을 그만큼 넓히고, 나이나 시장 사정이 나빠도 적어도 수상 효과의 절반은 오른다
    const won1 = k === 2 ? prizeOf(p, s.year) : 0;
    if (old) { const l = LIMIT[k] * (old < 15000 ? 1.4 : 1); v = clamp(v, old * (won1 ? 1 + won1 / 2 : 1 - l), old * (1 + l * 1.15 + won1)); }
    const list = (p.mv ?? []).filter((m) => (m.y < s.year ? m.k === 2 : m.k !== k));
    list.push({ y: s.year, k, v: tidy(v) });
    p.mv = list.slice(-16);
    const why = story(s, p, k), was = p.val?.log ?? [], r = old ? p.mv.at(-1)!.v / old - 1 : 0;
    p.val = { on: s.date, ...(why && Math.abs(r) >= 0.01 && /급락|부진/.test(why) === r < 0 ? { log: [{ d: s.date, t: why, r: Math.round(r * 100) / 100 }, ...was].slice(0, 5) } : was.length ? { log: was } : {}) };
  }
  if (k !== 2) return;
  const winners = clients(s).filter((p) => prizeOf(p, s.year) > 0 && p.mv && p.mv.length > 1);
  for (const p of winners) { const was = p.mv!.at(-2)!.v, now = p.mv!.at(-1)!.v; if (now > was) addNews(s, '선수', `${p.name}, 수상으로 몸값 상승`, `${p.awards.filter((a) => a.startsWith(`${s.year} `) && !a.endsWith('국가대표')).map((a) => a.slice(5)).join(', ')} 수상이 반영돼 예상 FA 총액이 ${won(was)}에서 ${won(now)}으로 올랐다. 지금 맺은 계약은 그대로이고 다음 협상부터 반영된다.`, { playerId: p.id }); }
  const top = clients(s).filter((p) => !winners.includes(p)).map((p) => ({ p, r: yoy(s, p) ?? 0 })).sort((a, b) => b.r - a.r)[0];
  if (top && top.r >= 0.1) addNews(s, '선수', `${top.p.name}, 시장 가치 ${Math.round(top.r * 100)}% 상승`, `시즌 종료 평가에서 예상 FA 총액이 ${won(marketValue(s, top.p))} 안팎으로 올랐다. 실제 계약 금액이 바뀌는 것은 아니다.`, { playerId: top.p.id });
}
/** 정기 평가에 남길 가장 뚜렷한 까닭 하나 */
function story(s: GameState, p: Player, k: 0 | 1 | 2): string | null {
  const y = `${s.year} `, won1 = p.awards.filter((a) => a.startsWith(y)).map((a) => a.slice(5)), big = won1.find((a) => a === 'MVP') ?? won1.find((a) => a === '신인왕') ?? won1.find((a) => a.startsWith('베스트9')) ?? won1.find((a) => !a.endsWith('국가대표'));
  if (k === 2 && big) return `${big} 수상`;
  const f = form3(s, p), away = p.status === '해외' ? leagueOf(p.overseas ?? '') : null;
  if (k === 0 || !f) return null;
  if (away && f.share >= 0.4) return f.v >= p.ovr + 1 ? `${away.name} 무대에서 통한 성적` : f.v <= p.ovr - 5 ? `${away.name}에서의 부진` : null;
  if (f.best) return '커리어 하이 시즌';
  if (f.drop) return '성적 급락';
  return k === 2 && won1.some((a) => a.endsWith('국가대표')) ? '국가대표 활약' : null;
}
/** 정기 평가 사이의 사건. 한 사건은 최대 8%, 다음 평가까지 모두 더해 10%를 넘지 않는다 */
export function nudge(s: GameState, p: Player, r: number, t: string) {
  const m = p.mv?.at(-1); if (!m || !inMarket(p)) return;
  const w = (p.val ??= { on: s.date }), e = w.e ?? 0, d = clamp(e + clamp(r, -0.08, 0.08), -0.1, 0.1) - e;
  if (Math.abs(d) < 0.005) return;
  m.v = tidy(m.v * (1 + d)); w.e = Math.round((e + d) * 1000) / 1000; w.on = s.date;
  w.log = [{ d: s.date, t, r: Math.round(d * 100) / 100 }, ...(w.log ?? [])].slice(0, 5);
}
export const hurtNudge = (s: GameState, p: Player, days: number) => { if (days >= 90) nudge(s, p, -Math.min(0.08, days / 2600), `장기 부상 (${days}일)`); };
/** FA 계약 하나가 같은 포지션에서 아직 팀을 찾는 선수의 몸값에 주는 영향 */
export function dealNudge(s: GameState, p: Player, year: number, fair: number) {
  const r = clamp((year / Math.max(1, fair) - 1) * 0.2, -0.03, 0.03);
  if (Math.abs(r) < 0.008) return;
  for (const q of Object.values(s.players)) if (q.id !== p.id && q.status === '무소속' && q.faMarket && q.pos === p.pos && Math.abs(q.ovr - p.ovr) <= 7) nudge(s, q, r, `${p.name}의 ${r > 0 ? '높은' : '낮은'} FA 계약`);
}
/** 지난해 말의 선수. 그때까지의 기록만 남긴다 */
function asOf(p: Player, y: number): Player | null {
  const rec = p.career.find((c) => c.year === y), later = p.career.find((c) => c.year === y + 1);
  const ovr = rec?.ovr ?? (later || p.lastOvr === undefined ? undefined : p.lastOvr);
  if (ovr === undefined) return null;
  return { ...p, ovr, career: p.career.filter((c) => c.year <= y), bat: undefined, pit: undefined, osBat: undefined, osPit: undefined, awards: p.awards.filter((a) => Number(a.slice(0, 4)) <= y), lastOvr: undefined, injuries: p.injuries.filter((x) => Number(x.from.slice(0, 4)) <= y), faMarket: undefined, mv: undefined };
}
/** 시장 가치가 생기기 전의 저장과 새 게임: 남아 있는 기록으로 지난 값과 현재 값을 계산한다 */
export function ensureMarket(s: GameState) {
  if (!s.pay) setPay(s, 0);
  if (!s.demand) setDemand(s);
  // 진행하던 커리어: 구단 예산과 시장 가치만 새 기준으로 올리고, 맺은 계약은 바꾸지 않는다
  if (!s.wage) {
    s.wage = s.date;
    for (const t of Object.values(s.teams)) t.cap = Math.round((t.cap * 2.2) / 1000) * 1000;
    for (const p of Object.values(s.players)) if (p.mv && p.status !== '해외') { const f = liftOf(s, p); for (const m of p.mv) m.v = tidy(m.v * f); }
    addNews(s, '리그', 'FA 시장 규모 확대, 샐러리캡 상향', '구단들의 총연봉 한도가 크게 올랐다. 앞으로 맺는 FA 계약과 연봉 계약의 금액이 함께 오르고, 이미 맺은 계약은 그대로다.');
  }
  const md = s.date.slice(5), k = md >= '11-02' ? 2 : md >= '07-10' ? 1 : 0;
  for (const p of Object.values(s.players)) {
    if (p.mv || !inMarket(p)) continue;
    const list: MarketPoint[] = [];
    let v = estimate(s, p);
    list.push({ y: s.year, k, v });
    // 지난 값도 정기 평가처럼 한 해에 움직이는 폭을 제한한다
    for (let y = s.year - 1; y >= s.year - 6; y--) { const old = asOf(p, y); if (!old) continue; v = tidy(clamp(estimate({ year: y, pay: s.pay }, old), v * 0.8, v * 1.25)); list.unshift({ y, k: 2, v }); }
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
export const expectedSalary = (s: GameState, p: Player) => (p.status === '해외' && leagueOf(p.overseas ?? '') ? tidy(leagueSalary(s, p, leagueOf(p.overseas!)!)) : p.status === '프로' && !local(p) ? foreignPay(p) : p.status === '프로' && faLeft(p) > 0 ? targetSalary(s, p) : marketSalary(s, p));
/** 지금 FA 계약을 맺는다면 예상되는 총액. 시장 가치와 오늘 기준 계산을 함께 본다 */
export const faRange = (s: GameState, p: Player): [number, number] => { const v = marketValue(s, p), e = clamp(estimate(s, p), v * 0.75, v * 1.3); return [tidy(Math.min(v, e) * 0.88), tidy(Math.max(v, e) * 1.12)]; };
/** 바로 앞 평가와 비교한 변동률 */
export const lastMove = (p: Player): number | null => { const a = p.mv?.at(-1), b = p.mv?.at(-2); return a && b ? a.v / b.v - 1 : null; };
/** 지난해 말과 비교해 값을 올리고 내린 요인. 비율은 시장 가치에 준 영향 */
export function drivers(s: GameState, p: Player): { name: string; r: number }[] {
  const now = marketParts(s, p), old = asOf(p, s.year - 1);
  if (!old) return [];
  const was = marketParts({ year: s.year - 1, pay: s.pay && { ...s.pay, money: 1 } }, old);
  return (Object.keys(now) as PartKey[]).map((k) => ({ name: PART_NAME[k], r: now[k] / was[k] - 1 })).filter((x) => Math.abs(x.r) >= 0.008).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 5);
}
