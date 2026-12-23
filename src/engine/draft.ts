/**
 * 신인 드래프트. 지명은 구단이 능력, 올해 성적, 포지션 수요, 내부 스카우팅 평가로 결정한다.
 * 에이전트는 지명 결과를 바꿀 수 없다. 예상 라운드와 관심 구단은 공개된 사실(OVR, 성적, 수요)로만 계산한다.
 */
import { COLLEGES } from './data/names';
import { TEAMS, teamName } from './data/teams';
import type { DraftPick, GameState, InboxItem, Player, Position } from './types';
import { addNews, addReputation, addTrust, ageOf, chance, clamp, clients, gauss, hash01, josa, nextId, pick, rookieFade } from './util';
import { closeAll, closeYouth, INDIE, stageForm } from './gems';
import { standings } from './season';
import { recordFirstPick } from './legacy';
import { note } from './report';

export const DRAFT_DAY = '09-13';
export const DRAFT_ROUNDS = 8;
const POS: Position[] = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
export const MIN_POS: Record<string, number> = { SP: 9, RP: 11, C: 3, '1B': 2, '2B': 2, '3B': 2, SS: 3, LF: 2, CF: 2, RF: 2 };
/** 전력을 잴 때 보는 선수 수 */
const CORE: Record<string, number> = { SP: 4, RP: 5 };

/** 올해 드래프트에 나올 수 있는 선수. 독립리그에서 재도전하기로 한 선수도 들어간다 */
export const eligible = (p: Player, year?: number) => (p.status === '아마추어' && !p.draft && ((p.school?.level === '고교' && p.school.grade === 3) || (p.school?.level === '대학' && p.school.grade === 4)))
  || (year !== undefined && p.status === '무소속' && p.retry === year && !p.contract);
export const draftPool = (s: GameState) => (s.done[`draft:${s.year}`] ? [] : Object.values(s.players).filter((p) => eligible(p, s.year)));

/* ---------- 구단의 포지션 수요 ---------- */
type Depth = Record<string, { n: number; gap: number }>;
/** 구단별로 국내 선수 수와 리그 평균과의 전력 차이를 센다 */
function depths(s: GameState): Record<string, Depth> {
  const by: Record<string, Record<string, number[]>> = {}; for (const t of TEAMS) by[t.id] = {};
  for (const p of Object.values(s.players)) if (p.status === '프로' && p.teamId && p.nationality === '대한민국' && ageOf(s, p) <= 35) (by[p.teamId][p.pos] ??= []).push(p.ovr);
  const core = (t: string, pos: string) => { const k = CORE[pos] ?? 1, l = (by[t][pos] ?? []).sort((a, b) => b - a).slice(0, k); while (l.length < k) l.push(45); return l.reduce((a, b) => a + b, 0) / k; };
  const out: Record<string, Depth> = {};
  for (const t of TEAMS) out[t.id] = {};
  for (const pos of POS) {
    const mean = TEAMS.reduce((n, t) => n + core(t.id, pos), 0) / TEAMS.length;
    for (const t of TEAMS) out[t.id][pos] = { n: by[t.id][pos]?.length ?? 0, gap: clamp((mean - core(t.id, pos)) / 5, 0, 1.5) };
  }
  return out;
}
const want = (d: Depth, pos: string) => Math.max(0, (MIN_POS[pos] ?? 2) + 1 - d[pos].n) + d[pos].gap;

/* ---------- 드래프트 전에 볼 수 있는 정보 ---------- */
const openValue = (p: Player) => p.ovr * 1.15 + (stageForm(p) ?? 0) * 1.6 + (p.school?.level === '고교' ? 2.5 : 0) + (p.cups?.some((c) => c.mvp) ? 1 : 0);
/** 공개된 사실로 매긴 예상 순번 */
export const board = (s: GameState) => draftPool(s).map((p) => ({ p, v: openValue(p) })).sort((a, b) => b.v - a.v).map((x) => x.p);
const roundOf = (i: number) => Math.floor(i / TEAMS.length) + 1;
/** 예상 라운드 범위. 지명을 장담하기 어려우면 hi가 9 */
export const expectAt = (i: number): [number, number] => [roundOf(Math.max(0, i - 6 - i * 0.1)), Math.min(DRAFT_ROUNDS + 1, roundOf(i + 8 + i * 0.12))];
export const expectText = ([lo, hi]: [number, number]) => (lo > DRAFT_ROUNDS ? '지명 불투명' : hi > DRAFT_ROUNDS ? `${lo}라운드 이후 또는 미지명` : lo === hi ? `${lo}라운드` : `${lo}~${hi}라운드`);
export interface ClubPlan { id: string; needs: string[]; likes: Player[] }
/** 구단별 포지션 수요와 관심 선수 */
export function clubPlans(s: GameState, list = board(s)): ClubPlan[] {
  const d = depths(s);
  return standings(s).map((t) => t.id).reverse().map((id) => ({
    id, needs: [...POS].sort((a, b) => want(d[id], b) - want(d[id], a)).slice(0, 3),
    likes: list.slice(0, 60).map((p) => ({ p, v: openValue(p) + want(d[id], p.pos) * 1.3 + hash01(id + p.id + s.year) * 7 })).sort((a, b) => b.v - a.v).slice(0, 5).map((x) => x.p),
  }));
}

/** 드래프트 일주일 전: 소속 유망주의 예상 지명과 관심 구단을 정리해 알린다 */
export function draftPreview(s: GameState) {
  const list = board(s), mine = list.filter((p) => p.agencyId === 'me');
  if (!mine.length) return;
  const plans = clubPlans(s, list);
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: `${s.year}-${DRAFT_DAY}`, title: `신인 드래프트 일주일 전, 소속 유망주 ${mine.length}명 참가`,
    body: mine.slice(0, 6).map((p) => { const c = plans.filter((x) => x.likes.includes(p)).map((x) => teamName(x.id)); return `${p.name} 예상 ${expectText(expectAt(list.indexOf(p)))}${c.length ? ` (${c.slice(0, 3).join(', ')} 관심)` : ''}`; }).join(', ') + '. 지명은 구단이 정합니다.',
    options: [{ id: 'draft', label: '드래프트 정보 보기', primary: true }, { id: 'ok', label: '확인' }],
  });
}

/* ---------- 9월 13일 ---------- */
export function runDraft(s: GameState) {
  if (s.done[`draft:${s.year}`]) return;
  const order = standings(s).map((t) => t.id).reverse();
  const rank = new Map(board(s).map((p, i) => [p.id, i]));
  s.done[`draft:${s.year}`] = true;
  // 학교를 떠나기 전에 올해 아마추어 성적을 기록으로 남긴다
  closeAll(s, '아마추어');
  const pool = new Set(Object.values(s.players).filter((p) => eligible(p, s.year))), d = depths(s), picks: DraftPick[] = [];
  let mine = 0;
  const form = new Map([...pool].map((p) => [p.id, clamp(stageForm(p) ?? 0, -2, 2)]));
  for (let r = 1; r <= DRAFT_ROUNDS; r++) {
    order.forEach((tid, i) => {
      let best: Player | null = null, bv = -1e9;
      for (const p of pool) {
        // 성장 가능성에 대한 구단의 판단에는 오차가 있다
        const v = p.pot * 0.58 + p.ovr * 0.55 + form.get(p.id)! * 1.1 + want(d[tid], p.pos) * (r <= 2 ? 0.9 : 2.3) + gauss(s, 0, 2.2);
        if (v > bv) { bv = v; best = p; }
      }
      if (!best) return;
      const p = best as Player, ex = expectAt(rank.get(p.id) ?? 99);
      pool.delete(p);
      d[tid][p.pos].n++; d[tid][p.pos].gap = 0;
      picks.push({ r, n: i + 1, t: tid, id: p.id, name: p.name, pos: p.pos, from: p.school?.name ?? p.indie ?? '독립리그', ovr: p.ovr, ex, ...(p.agencyId ? { by: p.agencyId } : {}) });
      if (p.status === '무소속') { closeYouth(s, p); p.status = '아마추어'; delete p.indie; delete p.releasedYear; for (const n of s.negotiations) if (n.playerId === p.id && n.status === '진행') n.status = '종료'; s.inbox = s.inbox.filter((x) => !(x.playerId === p.id && x.negId)); }
      delete p.retry;
      p.draft = { year: s.year, round: r, pick: i + 1, teamId: tid, ...(p.agencyId ? { by: p.agencyId } : {}) };
      p.fame = Math.round(clamp(p.fame + (r === 1 ? 16 - i : r <= 3 ? 4 : 1), 0, 50));
      if (r === 1 && !i && p.agencyId === 'me') recordFirstPick(s, p);
      if (p.agencyId === 'me') {
        const up = r < ex[0], down = r > ex[1];
        note(s, 'drafted', p, `${teamName(tid)} ${r}라운드 ${i + 1}순위`);
        addReputation(s, (r === 1 ? 2.5 : r <= 3 ? 1.2 : 0.5) * rookieFade(mine++));
        if (up) { addTrust(p, 3); p.fame = Math.min(50, p.fame + 2); } else if (down) addTrust(p, -1);
        addNews(s, '드래프트', `${p.name}, ${r}라운드 ${i + 1}순위로 ${teamName(tid)} 지명`, `${up ? `예상(${expectText(ex)})보다 일찍 이름이 불렸습니다. ` : down ? `예상(${expectText(ex)})보다 늦게 이름이 불렸습니다. ` : ''}구단의 제안이 도착했습니다. 10월 31일까지 계약 협상에서 신인 계약을 맺을 수 있습니다.`, { playerId: p.id, teamId: tid });
      }
    });
  }
  const one = picks.filter((x) => x.r === 1), jump = picks.filter((x) => x.r <= 3).sort((a, b) => b.ex[0] - b.r - (a.ex[0] - a.r))[0];
  addNews(s, '드래프트', `${s.year} 신인 드래프트, 전체 1순위 ${one[0] ? `${one[0].name}(${teamName(one[0].t)})` : '-'}`, `1라운드: ${one.map((x) => `${x.n}. ${x.name}(${teamName(x.t)})`).join(', ')}.${jump && jump.ex[0] > jump.r ? ` ${teamName(jump.t)}의 ${jump.name} ${jump.r}라운드 지명은 예상을 앞지른 선택으로 꼽힌다.` : ''}`, { teamId: one[0]?.t });
  s.draft = { year: s.year, picks, out: [] };
  for (const p of pool) {
    if (p.agencyId === 'me') s.draft.out.push({ id: p.id, name: p.name });
    if (p.status === '무소속') {
      delete p.retry;
      if (p.agencyId === 'me') addNews(s, '드래프트', `${p.name}, 드래프트 재도전 실패`, `독립리그 ${p.indie ?? ''}에 남아 구단의 입단 제안을 기다린다.`, { playerId: p.id });
    } else if (p.agencyId === 'me') askPath(s, p);
    else if (p.school?.level === '고교' && chance(s, 0.5)) p.school = { name: pick(s, COLLEGES), level: '대학', grade: 0 };
    else if (p.pot >= 62 && chance(s, 0.5)) toFree(s, p);
    else delete s.players[p.id];
  }
}
export function toFree(s: GameState, p: Player) {
  p.status = '무소속'; p.teamId = null; p.contract = null; p.nextContract = null; p.releasedYear = s.year;
  delete p.school;
}

/* ---------- 미지명 선수의 진로 ---------- */
type Path = 'college' | 'indie' | 'test';
const PATH: Record<Path, { label: string; hint: string }> = {
  college: { label: '대학 진학', hint: '4년 뒤 다시 드래프트에 나갑니다' },
  indie: { label: '독립리그에서 재도전', hint: '경기에 뛰며 내년 드래프트를 노립니다' },
  test: { label: '프로 입단 테스트', hint: '육성 계약을 줄 구단을 찾습니다' },
};
function askPath(s: GameState, p: Player) {
  const hs = p.school?.level === '고교', ways: Path[] = hs ? ['college', 'indie', 'test'] : ['indie', 'test'];
  const wish: Path = p.personality === '야심' || p.personality === '다혈질' ? 'test' : hs && (p.personality === '신중' || p.personality === '성실' || p.ovr < 42) ? 'college' : 'indie';
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'path', blocking: true, date: s.date, playerId: p.id, title: `${p.name}, 드래프트 미지명`, data: { wish },
    body: `아쉽게 이름이 불리지 않았습니다. 선수는 ${josa(PATH[wish].label, '을/를')} 먼저 생각하고 있습니다. 다른 길을 권할 수 있지만 마지막 결정은 선수가 합니다.`,
    options: ways.map((id) => ({ id, ...PATH[id], ...(id === wish ? { primary: true } : {}) })),
  });
}
export function resolvePath(s: GameState, it: InboxItem, opt: string): string {
  const p = s.players[it.playerId!], wish = it.data!.wish as Path;
  // 신뢰가 얕으면 권유를 따르지 않는다
  const own = opt !== wish && chance(s, clamp((62 - p.trust) / 60, 0.05, 0.7)), go = own ? wish : (opt as Path);
  if (go === 'college') { p.school = { name: pick(s, COLLEGES), level: '대학', grade: 0 }; p.college = true; } else {
    toFree(s, p);
    if (go === 'indie') { p.indie = pick(s, INDIE); p.retry = s.year + 1; }
  }
  addTrust(p, go === wish && !own ? 3 : own ? -2 : 0);
  const text = go === 'college' ? `${josa(p.school!.name, '으로/로')} 진학해 다음 기회를 준비합니다.` : go === 'indie' ? `독립리그 ${p.indie}에서 뛰며 내년 드래프트에 다시 도전합니다.` : '계약 협상에서 입단 테스트를 볼 구단을 찾습니다.';
  addNews(s, '드래프트', `${p.name}, 미지명 뒤 새 출발`, text, { playerId: p.id });
  return `${own ? `${josa(p.name, '은/는')} 조언 대신 자기 뜻을 따랐습니다. ` : ''}${text}`;
}

/** 에이전시별 드래프트 실적: 지명 수, 1라운드 수, 가장 높은 순번 */
export function draftScore(s: GameState): { id: string; name: string; n: number; first: number; best: DraftPick }[] {
  const m = new Map<string, DraftPick[]>();
  for (const x of s.draft?.picks ?? []) if (x.by) m.set(x.by, [...(m.get(x.by) ?? []), x]);
  return [...m].map(([id, l]) => ({ id, name: id === 'me' ? s.agency.name : s.rivals.find((r) => r.id === id)?.name ?? '문을 닫은 에이전시', n: l.length, first: l.filter((x) => x.r === 1).length, best: l[0] }))
    .sort((a, b) => b.first - a.first || b.n - a.n || a.best.r - b.best.r || a.best.n - b.best.n);
}
/** 드래프트에 나가는 소속 선수 */
export const myProspects = (s: GameState) => clients(s).filter((p) => eligible(p, s.year));
