/**
 * 올해의 에이전트 시상식. 매년 1월 1일, 지난 한 해의 실제 기록으로 우리 회사와 경쟁사를 같은 식으로 채점한다.
 * 난수를 쓰지 않는다. 같은 기록이면 언제나 같은 결과가 나온다.
 */
import type { Feats, GalaKey, GalaRow, GameState, Player, YearBase } from './types';
import { emptyFeats } from './feats';
import { batScore, pitScore } from './stats';
import { foreignName, koreanName } from './data/names';
import { addNews, addReputation, addTrust, ageOf, clamp, clients, hash01, josa } from './util';
import { AREA, japaneseName } from './world';

/** 평가 항목과 비중 */
export const CRITERIA: [string, number, string][] = [
  ['계약·이적', 0.25, '한 해 동안 맺은 구단 계약의 총액과 시세 대비 조건'], ['성장·성적', 0.25, '소속 선수의 OVR 상승과 시즌 성적. 회사 규모를 감안해 평가'], ['신인 드래프트', 0.15, '지명된 선수의 수와 순번'],
  ['수상·국가대표', 0.15, 'MVP, 신인왕, 타이틀, 베스트9, 국가대표'], ['신뢰·계약 유지', 0.1, '선수 신뢰도와 떠난 선수의 비율'], ['해외 진출', 0.1, '해외 구단과 맺은 계약'],
];
export const PRIZES: Record<GalaKey, { name: string; how: string; rep: number; pull: number }> = {
  agent: { name: '올해의 에이전트', how: '여섯 항목의 종합 점수', rep: 3, pull: 3 },
  rookie: { name: '올해의 신인 에이전트', how: '창립 5년 이내 회사의 종합 점수', rep: 1.5, pull: 1.5 },
  scout: { name: '올해의 유망주 발굴 에이전트', how: '드래프트 60%, 24세 이하 선수의 성장 40%', rep: 1.5, pull: 1.5 },
  nego: { name: '올해의 계약 협상 에이전트', how: '시세 대비 계약 조건 50%, 계약 실적 50%', rep: 1.5, pull: 1.5 },
  agency: { name: '올해의 에이전시', how: '종합 점수 40%, 신뢰·계약 유지 30%, 성장·성적 30%', rep: 2, pull: 2 },
  abroad: { name: '해외 진출 공로상', how: '해외 구단과 맺은 계약. 미국 1군 계약은 두 배로 평가', rep: 1, pull: 1 },
  care: { name: '선수 관리 우수상', how: '선수 신뢰도 60%, 떠나지 않은 선수의 비율 40%', rep: 1, pull: 1.5 },
  world: { name: '세계 올해의 에이전트', how: '국내와 해외 모든 회사의 종합 점수', rep: 5, pull: 4 },
};
export const ORDER: GalaKey[] = ['rookie', 'scout', 'nego', 'abroad', 'care', 'agency', 'agent', 'world'];

/* ---------- 한 해의 기록 ---------- */
export const newBase = (f: Feats): YearBase => ({ f: { ...f }, lost: 0, t: 0, fair: 0 });
/** 기록의 출발점이 없는 회사에 지금 값을 넣는다. 여러 번 불러도 결과가 같다 */
export function ensureBase(s: GameState) {
  s.legacy.base ??= newBase(s.legacy.feats);
  for (const r of s.rivals) r.base ??= newBase(r.feats);
  for (const a of s.world.agencies) a.base ??= newBase(a.feats);
}
const diff = (now: Feats, was?: Feats) => { const o = emptyFeats(); for (const k of Object.keys(o) as (keyof Feats)[]) o[k] = now[k]! - (was?.[k] ?? 0); return o; };

/** 에이전트의 이름. 회사 id로 정해 두고 바뀌지 않는다 */
export function agentName(s: GameState, id: string): string {
  if (id === 'me') return s.agent.name;
  const r = { rng: Math.floor(hash01(id + 'agent') * 2 ** 31) }, w = s.world.agencies.find((a) => a.id === id);
  return !w ? koreanName(r, new Set([s.agent.name])) : w.league === 'JPL' ? japaneseName(r) : foreignName(r).name;
}

interface Raw { id: string; name: string; area: string; founded: number; n: number; f: Feats; quality: number; grow: number; young: number; draft: number; trust: number }
const ROUND = [0, 10, 6, 4, 3, 2, 1.5, 1, 1];
const seasonPts = (p: Player, year: number) => { const c = p.career.find((x) => x.year === year); return c ? Math.max(0, (c.bat ? batScore(c.bat) : 0) + (c.pit ? pitScore(c.pit) : 0)) + Math.max(0, (c.osBat ? batScore(c.osBat) : 0) + (c.osPit ? pitScore(c.osPit) : 0)) : 0; };
/** 한 해의 실적. 모두 이미 일어난 계약, 능력치 변화, 성적, 지명에서 센다 */
export function yearFacts(s: GameState, year: number): Raw[] {
  const list = [{ id: 'me', name: s.agency.name, founded: Number(s.startDate.slice(0, 4)), feats: s.legacy.feats, base: s.legacy.base }, ...s.rivals];
  const m = new Map(list.map((a) => [a.id, { n: 0, up: 0, perf: 0, young: 0, kids: 0, draft: 0, trust: 0 }]));
  for (const p of Object.values(s.players)) {
    if (p.draft?.year === year) { const x = m.get(p.draft.by ?? ''); if (x) x.draft += (ROUND[p.draft.round] ?? 1) + (p.draft.round === 1 && p.draft.pick === 1 ? 4 : 0); }
    const x = m.get(p.agencyId ?? '');
    if (!x || p.status === '은퇴') continue;
    x.n++; x.trust += p.trust;
    // 하반기에 옮겨 온 선수의 활약은 새 회사의 실적으로 보지 않는다
    if (p.joined && p.joined > `${year}-07-01`) continue;
    const up = p.lastOvr === undefined ? 0 : clamp(p.ovr - p.lastOvr, 0, 10);
    x.up += up; x.perf += seasonPts(p, year);
    if (ageOf({ year }, p) <= 24) { x.young += up; x.kids++; }
  }
  const home = list.map((a): Raw => {
    const x = m.get(a.id)!, b = a.base, lost = b?.lost ?? 0, size = Math.sqrt(Math.max(4, x.n));
    return { id: a.id, name: a.name, area: '국내', founded: a.founded, n: x.n, f: diff(a.feats, b?.f), quality: b?.fair ? b.t / b.fair : 0, grow: (x.up * 3 + x.perf / 10) / size, young: x.young / Math.sqrt(Math.max(4, x.kids)), draft: x.draft,
      trust: x.n ? ((x.trust / x.n) * 0.6 + (x.n / (x.n + lost)) * 40) * Math.min(1, x.n / 5) : 0 };
  });
  const away = s.world.agencies.map((a): Raw => {
    const stars = s.world.stars.filter((x) => x.agencyId === a.id), n = stars.length, size = Math.sqrt(Math.max(4, n));
    const up = stars.reduce((t, x) => t + clamp(x.ovr - (x.prev ?? x.ovr), 0, 10), 0), perf = stars.reduce((t, x) => t + Math.max(0, x.pts ?? 0), 0);
    // 해외 회사는 소속 선수가 회사를 옮기지 않으므로 계약 유지는 만점, 신뢰도는 보통(50)으로 본다. 드래프트 대신 그해 데뷔한 신인을 센다
    return { id: a.id, name: a.name, area: AREA[a.league], founded: 0, n, f: diff(a.feats, a.base?.f), quality: 1, grow: (up * 3 + perf / 10) / size, young: 0, draft: stars.filter((x) => x.debut === year).length * 5, trust: 70 * Math.min(1, n / 5) };
  });
  return [...home, ...away];
}
const r1 = (v: number) => Math.round(v * 10) / 10;
/** 항목마다 가장 좋은 회사를 100점으로 두고, 큰 회사가 독주하지 않게 제곱근으로 줄인 표준 점수 */
export function grade(rows: Raw[]): (GalaRow & { raw: Raw; young: number })[] {
  const scale = (f: (r: Raw) => number) => { const max = Math.max(0, ...rows.map(f)); return (r: Raw) => (max > 0 ? 100 * Math.sqrt(Math.max(0, f(r)) / max) : 0); };
  const deal = scale((r) => r.f.total * clamp(r.quality || 0.9, 0.8, 1.2)), grow = scale((r) => r.grow), draft = scale((r) => r.draft), young = scale((r) => r.young);
  const honor = scale((r) => r.f.mvp * 5 + r.f.roy * 3 + r.f.titles * 2 + r.f.best + r.f.nat * 0.5), abroad = scale((r) => r.f.majors * 2 + r.f.abroad - r.f.majors);
  return rows.map((r) => {
    const parts = [deal(r), grow(r), draft(r), honor(r), Math.min(100, r.trust), abroad(r)].map(r1);
    return { id: r.id, name: r.name, area: r.area, parts, score: r1(parts.reduce((n, v, i) => n + v * CRITERIA[i][1], 0)), raw: r, young: young(r) };
  }).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}

const plain = ({ id, name, area, parts, score }: GalaRow): GalaRow => ({ id, name, area, parts, score });
/** 1월 1일: 지난해를 평가하고 수상 효과를 적용한다. 해마다 한 번만 열린다 */
export function holdGala(s: GameState, year: number) {
  if (s.honors.some((x) => x.year === year)) return;
  const facts = yearFacts(s, year), home = grade(facts.filter((x) => x.area === '국내')), all = grade(facts);
  const win: GameState['honors'][number]['win'] = [];
  const give = (k: GalaKey, list: { r: (typeof home)[number]; v: number }[], least: number) => {
    const best = list.filter((x) => x.v >= least).sort((a, b) => b.v - a.v || (a.r.id < b.r.id ? -1 : 1))[0];
    if (best) win.push({ k, id: best.r.id, name: best.r.name, agent: agentName(s, best.r.id), score: r1(best.v) });
  };
  const total = (r: GalaRow) => r.score;
  give('rookie', home.filter((r) => r.raw.founded >= year - 4 && !s.honors.some((h) => h.win.some((w) => w.k === 'rookie' && w.id === r.id))).map((r) => ({ r, v: total(r) })), 20);
  give('scout', home.map((r) => ({ r, v: r.parts[2] * 0.6 + r.young * 0.4 })), 30);
  give('nego', home.filter((r) => r.raw.f.deals >= 3 && r.raw.quality > 0).map((r) => ({ r, v: clamp((r.raw.quality - 0.75) / 0.4, 0, 1) * 50 + r.parts[0] * 0.5 })), 30);
  give('abroad', home.filter((r) => r.raw.f.abroad > 0).map((r) => ({ r, v: r.parts[5] })), 30);
  give('care', home.filter((r) => r.raw.n >= 5).map((r) => ({ r, v: r.parts[4] })), 40);
  give('agency', home.map((r) => ({ r, v: total(r) * 0.4 + r.parts[4] * 0.3 + r.parts[1] * 0.3 })), 30);
  give('agent', home.map((r) => ({ r, v: total(r) })), 25);
  give('world', all.map((r) => ({ r, v: total(r) })), 25);
  const at = home.findIndex((r) => r.id === 'me');
  s.honors.push({ year, win, top: home.slice(0, 5).map(plain), world: all.slice(0, 3).map(plain), me: { ...plain(home[at]), rank: at + 1, of: home.length } });
  const mine = win.filter((x) => x.id === 'me');
  for (const w of win) {
    const rep = PRIZES[w.k].rep, a = s.rivals.find((r) => r.id === w.id) ?? s.world.agencies.find((r) => r.id === w.id);
    if (w.id === 'me') { addReputation(s, rep); s.legacy.timeline.push({ date: s.date, text: `${year} ${PRIZES[w.k].name}` }); } else if (a) a.reputation = r1(clamp(a.reputation + rep * 0.65 * (1 - a.reputation / 108), 0, 98));
  }
  if (mine.length) for (const p of clients(s)) addTrust(p, 1);
  const star = win.find((x) => x.k === 'agent');
  addNews(s, '업계', `${year} 올해의 에이전트, ${star ? `${star.name} ${star.agent}` : '수상자 없음'}`, `${win.filter((x) => x.k !== 'agent').map((x) => `${PRIZES[x.k].name} ${x.name}`).join(', ')}. 우리 회사는 종합 ${home[at].score}점으로 국내 ${home.length}곳 중 ${at + 1}위다.`, { mine: true });
  if (mine.length) addNews(s, '에이전시', `${s.agency.name}, ${mine.map((x) => PRIZES[x.k].name).join('·')} 수상`, `${josa(s.agent.name, '이/가')} 시상대에 올랐다. 명성이 오르고 한 해 동안 선수 영입에 도움이 된다.`, { mine: true });
  s.legacy.queue.push({ type: 'gala', id: `${year}` });
  // 다음 해의 출발점
  s.legacy.base = newBase(s.legacy.feats);
  for (const r of s.rivals) r.base = newBase(r.feats);
  for (const a of s.world.agencies) a.base = newBase(a.feats);
}
/** 지난 시상식 수상이 한 해 동안 영입에 주는 도움 */
export function prizePull(s: GameState, id: string): number {
  const last = s.honors.at(-1);
  return !last || last.year !== s.year - 1 ? 0 : Math.min(8, last.win.reduce((n, w) => n + (w.id === id ? PRIZES[w.k].pull : 0), 0));
}
export const trophies = (s: GameState) => s.honors.flatMap((h) => h.win.filter((w) => w.id === 'me').map((w) => ({ year: h.year, ...w })));
