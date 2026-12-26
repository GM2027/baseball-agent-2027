/** 우리 에이전시의 등급, 업적, 연혁, 엔딩. 모두 실제로 일어난 계약·성적·수상 기록에서만 계산한다. */
import type { Contract, GameState, Legacy, Person, Player } from './types';
import { BRANCH_GRADE, HQ, LOCAL_SCORE } from './data/config';
import { teamName } from './data/teams';
import { leagueOf } from './data/overseas';
import { addDays, addNews, addReputation, clients, dealTotal, hash01, nextId, won } from './util';
import { batScore, pitScore } from './stats';
import { valueOvr } from './value';
import { addAward, addDeal, emptyFeats, fresh, LEAGUE_W, partsOf, scoreOf, wearOut } from './feats';
import { fillWorld, makeWorld } from './world';
import { note } from './report';
import { EDGE } from './founding';
import { fallCup, KR } from './data/cupdef';

/* ---------- 성장 단계. 뒤로 갈수록 필요한 점수 차이가 커진다 ---------- */
export const GRADES: { name: string; min: number }[] = [
  { name: '신생 에이전시', min: 0 }, { name: '지역 에이전시', min: 4 }, { name: '유망 에이전시', min: 9 }, { name: '중견 에이전시', min: 17 },
  { name: '유명 에이전시', min: 29 }, { name: '국내 최고 에이전시', min: 43 }, { name: '글로벌 에이전시', min: 55 }, { name: '전설적인 에이전시', min: 67 },
];
/** 협상에서 얻는 이점. 신생 단계는 기준이라 이점이 없다 */
export const gradeEdge = (g: number) => (g ? `요구 수락 확률 +${Math.round(g * EDGE.odds * 100)}%p, 구단 금액 한도 +${(g * EDGE.cap * 100).toFixed(1)}%, 제안 철회 위험 -${Math.round(g * EDGE.walk * 100)}%` : '');
export const gradeFx = (g: number) => (g ? `${gradeEdge(g)}, 영입 경쟁력 +${g}, 명성 획득 +${g * 3}%` : '없음');
/** 지사에서 맡는 현지 선수의 실적은 일부만 센다 */
const part = (p: Player) => (p.agencyId === 'me' && p.nationality !== '대한민국' ? LOCAL_SCORE / 100 : 1);
export const skillOf = (p: Player) => part(p) * (p.status === '프로' || p.status === '해외' ? Math.max(0, valueOvr(p) - 55) * (p.status === '해외' ? LEAGUE_W[leagueOf(p.overseas)?.id ?? ''] ?? 1 : 1) : 0);
export const myParts = (s: GameState) => partsOf(fresh(s.legacy.feats, s.legacy.worn), s.agency.reputation, clients(s).reduce((n, p) => n + skillOf(p), 0));
export const myScore = (s: GameState) => scoreOf(myParts(s));

const story = (s: GameState, text: string) => { s.legacy.timeline.push({ date: s.date, text }); };
/** 단계는 점수가 기준을 넘는 즉시 오르고, 새해에 점수가 유지 기준보다 낮으면 한 단계 내려간다 */
function gradeUp(s: GameState) {
  const L = s.legacy, v = myScore(s);
  let g = L.grade;
  while (g < GRADES.length - 1 && v >= GRADES[g + 1].min) g++;
  if (g === L.grade) return;
  L.grade = g;
  const G = GRADES[g];
  if (g > L.top) { L.top = g; story(s, `${G.name}로 성장`); }
  const open = g >= BRANCH_GRADE && !s.agency.branch ? ` ${s.agency.office >= HQ ? '이제' : '프리미엄 사옥에 입주하면'} 해외 지사를 열 수 있다.` : '';
  L.queue.push({ type: 'grade', id: `${g}` });
  addNews(s, '에이전시', `${s.agency.name}, ${G.name}로 성장`, `업계의 평가가 한 단계 올랐다. ${gradeFx(g)}.${open}`, { mine: true });
}
/**
 * 입소문: 성장이 늦은 작은 회사가 매달 얻는 명성. 신생은 2년째, 지역은 3년째부터 맡은 프로 선수 수만큼 이름이 알려진다.
 * 제때 성장한 회사에는 해당하지 않는다.
 */
export function buzz(s: GameState): number {
  const g = s.legacy.grade, since = Number(s.legacy.timeline[0]?.date.slice(0, 4) ?? s.year);
  if (g > 1 || s.legacy.top > g || s.year - since < g + 1) return 0;
  return Math.min(8, clients(s).filter((p) => p.status === '프로').length) * (g ? 0.32 : 0.4);
}
/** 단계를 지키는 데 필요한 점수 */
export const keepLine = (grade: number) => (grade ? GRADES[grade].min - 1 : 0);
/** 새해 평가. 모든 회사의 지난 실적이 조금씩 옅어진 뒤 우리 단계를 다시 본다 */
export function gradeReview(s: GameState) {
  const L = s.legacy, first = !L.worn;
  for (const x of [L, ...s.rivals, ...s.world.agencies]) wearOut(x);
  // 이 규칙이 처음 적용되는 해에는 단계를 내리지 않는다
  if (first || !L.grade || myScore(s) >= keepLine(L.grade)) return;
  const was = GRADES[L.grade].name; L.grade--;
  const now = GRADES[L.grade].name, title = `${s.agency.name}, ${was}에서 ${now}로 하락`;
  addNews(s, '에이전시', title, `새해 업계 평가에서 종합 점수 ${myScore(s).toFixed(1)}점으로 유지 기준에 미치지 못했다. 새 계약과 수상으로 점수를 쌓으면 다시 오를 수 있다.`, { mine: true });
  s.inbox.unshift({ id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, title: `성장 단계 하락: ${now}`, body: `종합 점수가 ${was} 유지 기준보다 낮아졌습니다. 구단 협상과 영입에서 얻던 이점이 줄어듭니다.`, options: [{ id: 'ok', label: '확인', primary: true }] });
}

/* ---------- 업적 ---------- */
export interface Achievement { id: string; name: string; desc: string; goal: number; now: (s: GameState) => number; show?: (v: number) => string }
const size = (k: 'roy' | 'mvp' | 'nat' | 'majors' | 'debut' | 'first' | 'numbers' | 'hof') => (s: GameState) => s.legacy.ids[k].length;
const rankShow = (v: number) => (v ? `${v}위` : '첫 시즌 집계 전');
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'client', name: '첫 선수 계약', desc: '첫 소속 선수와 에이전트 계약을 맺는다.', goal: 1, now: (s) => s.legacy.people.length },
  { id: 'debut', name: '첫 프로선수 배출', desc: '프로 경험이 없는 소속 선수를 프로 구단에 입단시킨다.', goal: 1, now: size('debut') },
  { id: 'first', name: '전체 1순위 배출', desc: '소속 선수가 신인 드래프트에서 가장 먼저 지명된다.', goal: 1, now: size('first') },
  { id: 'roy', name: '신인왕 5명 배출', desc: '소속 선수 5명이 신인왕을 받는다.', goal: 5, now: size('roy') },
  { id: 'mvp', name: 'MVP 3명 배출', desc: '서로 다른 소속 선수 3명이 MVP를 받는다.', goal: 3, now: size('mvp') },
  { id: 'nat', name: '국가대표 10명 배출', desc: '소속 선수 10명이 국가대표에 뽑힌다. 국가대표는 매년 11월 1일 시즌 성적과 실력으로 정한다.', goal: 10, now: size('nat') },
  { id: 'fa100', name: '100억 FA 계약', desc: '총액 100억 원 이상의 FA 계약을 맺는다.', goal: 1000000, now: (s) => s.legacy.bigFa, show: won },
  { id: 'major', name: '메이저리거 5명 배출', desc: '소속 선수 5명을 미국 메이저 구단에 보낸다.', goal: 5, now: size('majors') },
  { id: 'number', name: '영구결번 배출', desc: '한 구단의 상징이 된 소속 선수가 영구결번으로 지정된다.', goal: 1, now: size('numbers') },
  { id: 'hof', name: '명예의 전당 배출', desc: '우리가 맡았던 선수가 은퇴 3년 뒤 명예의 전당에 오른다.', goal: 1, now: size('hof') },
  { id: 'deal1', name: '누적 계약 1,000억', desc: '체결한 구단 계약의 총액이 1,000억 원을 넘는다.', goal: 1e7, now: (s) => s.legacy.feats.total, show: won },
  { id: 'deal2', name: '누적 계약 1조', desc: '체결한 구단 계약의 총액이 1조 원을 넘는다.', goal: 1e8, now: (s) => s.legacy.feats.total, show: won },
  { id: 'home1', name: '국내 1위 에이전시', desc: '시즌 순위에서 국내 1위에 오른다. 순위는 매년 1월 1일 확정된다.', goal: 1, now: (s) => s.legacy.ranks.at(-1)?.domestic ?? 0, show: rankShow },
  { id: 'world1', name: '세계 1위 에이전시', desc: '시즌 순위에서 세계 1위에 올라 엔딩을 연다.', goal: 1, now: (s) => s.legacy.ranks.at(-1)?.world ?? 0, show: rankShow },
];
const isRank = (a: Achievement) => a.id === 'home1' || a.id === 'world1';
const reached = (s: GameState, a: Achievement) => (isRank(a) ? a.now(s) === 1 : a.now(s) >= a.goal);
/** 진행률 0~1. 순위 업적은 전체 회사 수에서 얼마나 올라왔는지로 센다. */
export function progress(s: GameState, a: Achievement): number {
  if (s.legacy.done[a.id]) return 1;
  const v = a.now(s);
  if (!isRank(a)) return Math.min(1, v / a.goal);
  const all = 1 + s.rivals.length + (a.id === 'world1' ? s.world.agencies.length : 0);
  return v ? (all - v) / (all - 1) : 0;
}

/** 예전 기록에 남은 등급 글자(F~SS)를 단계 이름으로 바꾼다. 여러 번 불러도 결과가 같다 */
export function dropLetters(s: GameState) {
  const ids = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS'], name = (x: string) => GRADES[ids.indexOf(x)].name, G = '(SS|[A-FS])등급';
  for (const t of s.legacy.timeline) t.text = t.text.replace(new RegExp(`^${G} 달성, .*$`), (_m, x: string) => `${name(x)}로 성장`);
  for (const n of s.news) {
    if (!n.mine || !/(에이전시|업계)/.test(n.category)) continue;
    n.title = n.title.replace(new RegExp(`, ${G}으로 승급$`), (_m, x: string) => `, ${name(x)}로 성장`).replace(new RegExp(`, ${G}으로 조정$`), (_m, x: string) => `, ${name(x)}로 조정`).replace(new RegExp(`^지난 기록으로 ${G} 인정$`), (_m, x: string) => `지난 기록으로 ${name(x)}로 인정`);
    n.body = n.body.replace(new RegExp(`\\(${G}\\)\\.$`), (_m, x: string) => `(${name(x)}).`);
  }
}

/** 새로 이룬 업적과 등급을 기록한다. 하루에 한 번, 그리고 계약을 맺은 직후에 부른다. */
export function checkLegacy(s: GameState) {
  for (const a of ACHIEVEMENTS) {
    if (s.legacy.done[a.id] || !reached(s, a)) continue;
    s.legacy.done[a.id] = s.date;
    story(s, a.name);
    s.legacy.queue.push({ type: 'award', id: a.id });
    addNews(s, '에이전시', `업적 달성: ${a.name}`, `${s.agency.name}의 역사에 새로운 기록이 남았다. ${a.desc}`, { mine: true });
    if (a.id === 'world1') { s.legacy.ending = s.date; s.legacy.queue.push({ type: 'ending', id: 'world1' }); }
  }
  gradeUp(s);
}

/* ---------- 기록 ---------- */
const add = (list: string[], id: string) => { if (!list.includes(id)) list.push(id); };
const person = (s: GameState, id: string) => s.legacy.people.find((x) => x.id === id);
/** 선수 통산 점수: 시즌 성적과 수상. 역대 최고 선수, 영구결번, 명예의 전당의 기준 */
export function careerPoints(p: Player): number {
  const play = p.career.reduce((n, c) => n + Math.max(0, (c.bat ? batScore(c.bat) : 0) + (c.pit ? pitScore(c.pit) : 0)) + 1.3 * Math.max(0, (c.osBat ? batScore(c.osBat) : 0) + (c.osPit ? pitScore(c.osPit) : 0)), 0);
  return Math.round(play + p.awards.reduce((n, a) => n + (a.endsWith('MVP') ? 45 : a.endsWith('신인왕') ? 15 : a.includes('베스트9') ? 12 : a.endsWith('국가대표') ? 5 : 15), 0));
}
export function recordClient(s: GameState, p: Player) {
  if (!person(s, p.id)) s.legacy.people.push({ id: p.id, name: p.name, pos: p.pos, from: s.date, seasons: 0, peak: p.ovr, points: careerPoints(p), awards: 0 });
}
export function recordDeal(s: GameState, p: Player, kind: string, total: number, teamId: string, years = 1, fair = 0) {
  const deal = { id: p.id, name: p.name, k: kind, team: teamId, y: years, v: Math.round(total) };
  s.tally?.deals.push(deal);
  s.legacy.deals = [...(s.legacy.deals ?? []), { ...deal, d: s.date }].sort((a, b) => b.v - a.v).slice(0, 100);
  // 현지 선수의 해외 계약은 해외 진출 실적으로 세지 않는다
  const L = p.nationality === '대한민국' ? leagueOf(teamId)?.id : undefined, k = s.legacy;
  addDeal(s, 'me', total * part(p), L, fair * part(p));
  if (kind === 'FA') k.bigFa = Math.max(k.bigFa, total);
  if (L) add(k.ids.abroad, p.id);
  if (L === 'AMB') add(k.ids.majors, p.id);
  if (kind === '신인' || ((kind === '입단' || kind === '육성') && !p.career.length && !p.draft)) add(k.ids.debut, p.id);
}
/** 하부리그에서 출발한 선수가 1군에 오른 날, 해외 진출로 기록한다 */
export function recordCallUp(s: GameState, p: Player) { const L = leagueOf(p.overseas)?.id; if (L) add(s.legacy.ids.abroad, p.id); if (L === 'AMB') add(s.legacy.ids.majors, p.id); }
export function recordAward(s: GameState, p: Player, name: string) {
  addAward(p.agencyId === 'me' ? s.legacy.feats : s.rivals.find((r) => r.id === p.agencyId)?.feats, name, part(p) === 1);
  if (p.agencyId !== 'me') return;
  note(s, 'awards', p, name);
  if (name.endsWith('MVP')) add(s.legacy.ids.mvp, p.id); else if (name.endsWith('신인왕')) add(s.legacy.ids.roy, p.id);
  const x = person(s, p.id); if (x) x.awards++;
}
export const recordFirstPick = (s: GameState, p: Player) => add(s.legacy.ids.first, p.id);

/** 국가대표 경력을 선수와 에이전시에 적는다 */
export function recordNat(s: GameState, p: Player, name: string) {
  p.awards.push(name);
  if (p.agencyId !== 'me') { const f = s.rivals.find((r) => r.id === p.agencyId)?.feats; if (f) f.nat++; return; }
  s.legacy.feats.nat++; if (!s.tally?.nat.some((x) => x.id === p.id)) note(s, 'nat', p); add(s.legacy.ids.nat, p.id);
}
/** 11월 1일: 국가대표 28명. 최근 시즌 성적이 반영된 평가 OVR 순서로 포지션별로 뽑는다. */
const SQUAD: [string[], number][] = [[['SP'], 7], [['RP'], 7], [['C'], 2], [['1B'], 2], [['2B'], 2], [['3B'], 2], [['SS'], 2], [['LF', 'CF', 'RF'], 4]];
export function pickNational(s: GameState) {
  const all = Object.values(s.players).filter((p) => p.nationality === '대한민국' && (p.status === '프로' || p.status === '해외') && !p.injury).map((p) => ({ p, v: valueOvr(p) })).sort((a, b) => b.v - a.v);
  const team = SQUAD.flatMap(([pos, n]) => all.filter((x) => pos.includes(x.p.pos)).slice(0, n)).map((x) => x.p);
  for (const p of team) {
    recordNat(s, p, `${s.year} 국가대표`);
    if (p.agencyId === 'me') addNews(s, '선수', `${p.name}, ${s.year} 국가대표 발탁`, `포지션 ${p.pos}, OVR ${p.ovr}.`, { playerId: p.id, nt: KR });
  }
  const cup = fallCup(s.year), ours = team.filter((p) => p.agencyId === 'me').sort((a, b) => b.ovr - a.ovr);
  if (ours.length) s.legacy.queue.push({ type: 'call', id: [cup.k ?? '', s.year, ours.map((p) => p.id).join(','), ''].join('|') });
  if (team.length) addNews(s, '리그', `${s.year} 국가대표 ${team.length}명 발표`, `${[...team].sort((a, b) => b.ovr - a.ovr).slice(0, 8).map((p) => p.name).join(', ')} 등이 이름을 올렸다. 11월 12일 ${cup.name}에 나선다.`, { nt: KR });
}

/** 시즌 결산이 끝난 뒤 소속 선수의 함께한 시즌과 통산 기록을 갱신한다 */
export function recordSeason(s: GameState) {
  for (const p of clients(s)) { const x = person(s, p.id); if (!x) continue; x.seasons++; x.peak = Math.max(x.peak, p.ovr); x.points = careerPoints(p); }
}

/** 등번호. 에디터로 정하지 않은 선수는 id로 정한다 */
export const numberOf = (p: Player) => p.no ?? 1 + Math.floor(hash01(p.id + 'no') * 60);
export const NUMBER_POINTS = 850, HOF_POINTS = 750, HOF_WAIT = 3;
/** 은퇴하는 선수. mine은 은퇴할 때 우리 소속이었는지 */
export function onRetire(s: GameState, p: Player, mine: boolean) {
  const x = person(s, p.id), pts = careerPoints(p);
  p.retired = s.year;
  // 은퇴할 때 함께했거나 세 시즌 이상 맡은 선수의 영예는 우리 회사의 기록이 된다
  if (x && (mine || x.seasons >= 3)) p.alumni = true;
  if (x) x.points = Math.max(x.points, pts);
  // 며칠 뒤 은퇴 후의 진로를 상담한다
  if (mine || p.alumni) (s.events ??= { at: {}, due: [] }).due.push({ e: 'after', pid: p.id, on: addDays(s.date, 3) });
  if (mine && p.goal === '명예로운 은퇴') { addReputation(s, 1); addNews(s, '선수', `${p.name}, 커리어 목표 "명예로운 은퇴" 달성`, '우리와 함께 선수 생활을 아름답게 마무리했다.', { playerId: p.id, mine: true }); }
  const by = new Map<string, number>();
  for (const c of p.career) if (c.teamId) by.set(c.teamId, (by.get(c.teamId) ?? 0) + 1);
  const [team, years] = [...by].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  if (pts < NUMBER_POINTS || years < 6) return;
  const no = numberOf(p);
  p.awards.push(`${s.year} ${teamName(team)} 영구결번`);
  addNews(s, '리그', `${teamName(team)}, ${p.name}의 등번호 ${no}번 영구결번 지정`, `${years}시즌을 함께한 구단의 상징이다.`, { playerId: p.id, mine: !!p.alumni });
  if (p.alumni) add(s.legacy.ids.numbers, p.id);
}
/** 은퇴 3년이 지난 선수의 명예의 전당 심사 */
export function hallOfFame(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.status !== '은퇴' || p.nationality !== '대한민국' || (p.retired ??= p.career.at(-1)?.year ?? s.year) !== s.year - HOF_WAIT || careerPoints(p) < HOF_POINTS || p.awards.some((a) => a.endsWith('명예의 전당'))) continue;
    p.awards.push(`${s.year} 명예의 전당`);
    addNews(s, '리그', `${p.name}, 명예의 전당 헌액`, '선수 시절의 통산 성적과 수상 경력을 인정받았다.', { playerId: p.id, mine: !!p.alumni });
    if (p.alumni) add(s.legacy.ids.hof, p.id);
  }
}

/** 역대 소속 선수 가운데 통산 점수가 가장 높은 선수 */
export const bestPerson = (s: GameState): Person | undefined => s.legacy.people.reduce<Person | undefined>((a, b) => (!a || b.points > a.points || (b.points === a.points && b.peak > a.peak) ? b : a), undefined);

/* ---------- 만들기: 새 게임과 이 시스템 이전의 저장 ---------- */
const value = (c: Contract) => dealTotal(c, c.endYear - c.startYear + 1);
function rivalFeats(s: GameState) {
  for (const r of s.rivals) r.feats ??= emptyFeats();
  const by = new Map(s.rivals.map((r) => [r.id, r.feats]));
  for (const p of Object.values(s.players)) {
    const f = by.get(p.agencyId ?? '');
    if (!f) continue;
    // 소속 선수가 지금까지 쌓은 계약과 수상을 회사의 이력으로 본다
    if (p.contract) { f.total += value(p.contract); f.deals++; if (leagueOf(p.contract.teamId)) { f.abroad++; if (leagueOf(p.contract.teamId)!.id === 'AMB') f.majors++; } }
    for (const c of p.career) if (!p.contract || c.year < p.contract.startYear) f.total += c.salary;
    for (const a of p.awards) addAward(f, a.slice(5), true);
  }
}
/** key가 같으면 해외 에이전시의 출발점도 같다 */
export function ensureLegacy(s: GameState, key = s.id) {
  if (!s.world) s.world = makeWorld(key, s.year); else fillWorld(s.world, key, s.year);
  if (s.rivals.some((r) => !r.feats)) rivalFeats(s);
  if (s.legacy) return;
  const L: Legacy = s.legacy = {
    grade: 0, top: 0, feats: emptyFeats(), bigFa: 0, done: {}, queue: [], ranks: [], prev: {}, timeline: [{ date: s.startDate, text: `${s.agency.name} 창립` }], people: [],
    ids: { roy: [], mvp: [], nat: [], abroad: [], majors: [], debut: [], first: [], numbers: [], hof: [] },
  };
  // 이전 저장: 장부의 영입 기록과 소속 선수의 계약·성적으로 되살릴 수 있는 만큼만 되살린다
  for (const e of s.ledger) if (e.category === '영입 비용' && e.playerId && !person(s, e.playerId)) {
    const p = s.players[e.playerId];
    L.people.push({ id: e.playerId, name: p?.name ?? e.memo.replace(' 영입 비용', ''), pos: p?.pos ?? '', from: e.date, seasons: 0, peak: p?.ovr ?? 0, points: p ? careerPoints(p) : 0, awards: 0 });
  }
  L.people.sort((a, b) => a.from.localeCompare(b.from));
  for (const p of clients(s)) {
    recordClient(s, p);
    const x = person(s, p.id)!, y0 = Number(x.from.slice(0, 4));
    for (const c of [p.contract, p.nextContract]) if (c && c.signedOn >= x.from) recordDeal(s, p, c.type, value(c), c.teamId);
    for (const c of p.career) if (c.year > y0 && (!p.contract || c.year < p.contract.startYear)) { L.feats.total += c.salary; L.feats.deals++; }
    x.seasons = p.career.filter((c) => `${c.year}-11-01` >= x.from).length;
    for (const a of p.awards) if (`${a.slice(0, 4)}-11-01` >= x.from) recordAward(s, p, a.slice(5));
    if (p.draft && `${p.draft.year}-09-13` >= x.from) { if (p.contract) add(L.ids.debut, p.id); if (p.draft.round === 1 && p.draft.pick === 1) add(L.ids.first, p.id); }
  }
  if (!L.people.length) return;
  for (const h of [...s.history].reverse()) L.ranks.push({ year: h.year, domestic: h.agencyRank, world: 0, score: 0, grade: 0 });
  while (L.grade < GRADES.length - 1 && myScore(s) >= GRADES[L.grade + 1].min) L.grade++;
  L.top = L.grade;
  const got = ACHIEVEMENTS.filter((a) => a.id !== 'world1' && reached(s, a));
  for (const a of got) L.done[a.id] = a.id === 'client' ? L.people[0].from : s.date;
  for (const a of got) L.timeline.push({ date: L.done[a.id], text: a.name });
  L.timeline.sort((a, b) => a.date.localeCompare(b.date));
  addNews(s, '에이전시', `지난 기록으로 ${GRADES[L.grade].name}로 인정`, `장부와 소속 선수의 기록을 확인해 업적 ${got.length}개를 등록했다. 앞으로의 계약과 수상은 모두 자동으로 기록된다.`, { mine: true });
}
