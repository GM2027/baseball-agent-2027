/**
 * 트로피 진열장. 저장된 수상 기록에서 매번 다시 모으며, 새 상을 만들거나 수상 결과를 바꾸지 않는다.
 * 소속 선수의 상은 우리 회사에 있을 때 받은 것만 센다. 선수가 떠나거나 은퇴해도 연간 보고서에 남은 기록은 그대로다.
 */
import type { GalaKey, GameState, Player } from './types';
import { PRIZES, trophies } from './gala';
import { lineText } from './stats';

export type CupId = 'player_of_year' | 'rookie_of_year' | 'most_improved' | 'best_contract' | 'brand_award' | 'distinguished_service' | 'best_batter' | 'best_pitcher' | 'overseas_award' | 'loyalty_award' | 'career_achievement' | 'retirement_award';
/** 왼쪽 위부터 네 칸씩 세 줄 */
export const SLOTS: [CupId, string][] = [
  ['player_of_year', '올해의 선수상'], ['rookie_of_year', '최우수 신인상'], ['most_improved', '기량 발전상'], ['best_contract', '최고 계약상'],
  ['brand_award', '브랜드 대상'], ['distinguished_service', '공로상'], ['best_batter', '최우수 타자상'], ['best_pitcher', '최우수 투수상'],
  ['overseas_award', '해외 진출 특별상'], ['loyalty_award', '장기 소속 선수상'], ['career_achievement', '커리어 업적상'], ['retirement_award', '은퇴 헌정상'],
];
/** 회사가 받는 상의 트로피. 수상 부문의 id로 정한다 */
export const PRIZE_CUP: Record<GalaKey, CupId> = { agent: 'player_of_year', rookie: 'rookie_of_year', scout: 'most_improved', nego: 'best_contract', abroad: 'overseas_award', care: 'loyalty_award', agency: 'distinguished_service', world: 'career_achievement' };
const BAT = ['타격왕', '홈런왕', '타점왕', '도루왕'], PIT = ['평균자책점 1위', '다승왕', '탈삼진왕', '세이브왕'];
/** 선수가 받는 상의 트로피. 해외 리그의 상은 리그 이름 뒤에 부문이 붙는다. 베스트9와 국제대회 MVP는 따로 만든 트로피를 쓴다 */
export function awardCup(name: string): CupId | 'mvp' | 'glove' | null {
  const end = (l: string[]) => l.some((x) => name.endsWith(x));
  return name.includes('다이아몬드컵') ? (name.endsWith('MVP') ? 'mvp' : null) : name.endsWith('MVP') ? 'player_of_year' : name.endsWith('신인왕') ? 'rookie_of_year' : name.includes('베스트9') ? 'glove' : end(BAT) ? 'best_batter' : end(PIT) ? 'best_pitcher' : name.endsWith('명예의 전당') ? 'career_achievement' : name.endsWith('영구결번') ? 'retirement_award' : null;
}

/** team과 line은 그해 기록이 남아 있을 때만 채운다 */
export interface Win { cup: CupId; year: number; what: string; who: string; pid?: string; team?: string; line?: string }
const seasonOf = (p: Player | undefined, y: number) => p?.career.find((c) => c.year === y);
export function winsOf(s: GameState): Win[] {
  const out: Win[] = [], seen = new Set<string>();
  const push = (w: Win) => { const k = `${w.cup}|${w.year}|${w.pid ?? 'me'}|${w.what}`; if (!seen.has(k)) { seen.add(k); out.push(w); } };
  for (const t of trophies(s)) push({ cup: PRIZE_CUP[t.k], year: t.year, what: PRIZES[t.k].name, who: s.agency.name });
  const player = (year: number, id: string, name: string, what: string) => {
    const cup = awardCup(what), p = s.players[id], c = seasonOf(p, year); if (!cup || cup === 'mvp' || cup === 'glove') return;
    const team = c?.teamId ?? c?.overseas ?? s.history.find((h) => h.year === year)?.awards.find((a) => a.playerId === id && a.name === what)?.teamId ?? undefined;
    const line = c ? lineText(c.bat ?? c.osBat, c.pit ?? c.osPit) : '';
    push({ cup, year, what, who: name, pid: id, ...(team ? { team } : {}), ...(c && (c.bat || c.pit || c.osBat || c.osPit) ? { line } : {}) });
  };
  const full = new Set(s.reports.filter((r) => !r.partial).map((r) => r.year));
  for (const r of s.reports) for (const a of r.awards) if (a.t) player(r.year, a.id, a.name, a.t);
  if (s.tally && !s.tally.partial) full.add(s.tally.year);
  for (const a of s.tally?.awards ?? []) if (a.t) player(s.tally!.year, a.id, a.name, a.t);
  // 연간 보고서가 생기기 전의 저장: 지금도 함께하거나 우리와 은퇴한 선수의 기록만, 계약한 뒤에 받은 상만 센다
  for (const x of s.legacy.people) {
    const p = s.players[x.id]; if (!p || (p.agencyId !== 'me' && !p.alumni)) continue;
    let left = x.awards;
    for (const a of [...p.awards].reverse()) {
      const y = Number(a.slice(0, 4)), what = a.slice(5); if (/(국가대표|명예의 전당|영구결번)$/.test(what) || `${y}-11-01` < x.from) continue;
      if (left-- <= 0) break;
      if (!full.has(y)) player(y, x.id, x.name, what);
    }
  }
  for (const [ids, end] of [[s.legacy.ids.hof, '명예의 전당'], [s.legacy.ids.numbers, '영구결번']] as const) for (const id of ids) {
    const p = s.players[id], a = p?.awards.find((x) => x.endsWith(end)); if (!p || !a) continue;
    const last = [...p.career].reverse().find((c) => c.teamId);
    push({ cup: awardCup(a)! as CupId, year: Number(a.slice(0, 4)), what: a.slice(5), who: p.name, pid: id, ...(last?.teamId ? { team: last.teamId } : {}) });
  }
  return out.sort((a, b) => a.year - b.year);
}
export const countCups = (l: Win[]) => { const o: Partial<Record<CupId, number>> = {}; for (const w of l) o[w.cup] = (o[w.cup] ?? 0) + 1; return o; };
/** 진열장을 마지막으로 본 뒤 새로 들어온 트로피 */
export function newCups(s: GameState): Set<CupId> { const now = countCups(winsOf(s)), was = s.agency.shown ?? {}; return new Set((Object.keys(now) as CupId[]).filter((k) => now[k]! > (was[k] ?? 0))); }
export const seeCups = (s: GameState) => { s.agency.shown = countCups(winsOf(s)); };

/** 진열장 디자인. 좌표는 그림의 가로세로에 대한 비율(%)이며, base는 받침대가 닿는 선반의 높이 */
export interface Skin { id: string; name: string; img: string; w: number; h: number; cols: number[]; base: number[]; tall: number; lamp: number[] }
const WOOD: Skin = { id: 'wood', name: '프리미엄 원목·골드', img: 'cabinet/wood', w: 1448, h: 1086, cols: [14.6, 38.4, 62.1, 85.8], base: [33, 62.2, 93.7], tall: 20.5, lamp: [5, 36, 65.5] };
/** 그림이 준비된 디자인만 고를 수 있다 */
export const SKINS: Skin[] = [WOOD];
export const skinOf = (s: GameState) => SKINS.find((x) => x.id === s.agency.cabinet) ?? WOOD;
export const setSkin = (s: GameState, id: string) => { if (SKINS.some((x) => x.id === id)) s.agency.cabinet = id; };
