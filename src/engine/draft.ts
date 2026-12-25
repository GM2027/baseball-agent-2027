/**
 * 신인 드래프트. 지명은 구단이 능력, 올해 성적, 포지션 수요, 내부 스카우팅 평가로 결정한다.
 * 에이전트는 8월부터 구단에 선수를 추천해 평가를 조금 올릴 수 있지만 결과를 정하지는 못한다.
 * 예상 라운드와 관심 구단, 추천 반응은 공개된 사실(OVR, 성적, 수요, 관계)로만 계산한다.
 */
import { keepTeam } from './clubs';
import { COLLEGES } from './data/names';
import { RULES, TEAMS, teamName } from './data/teams';
import type { DraftPick, GameState, InboxItem, Negotiation, Player, Position } from './types';
import { addNews, addReputation, addTrust, ageOf, chance, clamp, clients, gauss, hash01, josa, nextId, pick, rookieFade, won } from './util';
import { closeAll, closeYouth, INDIE, stageForm } from './gems';
import { standings } from './season';
import { recordFirstPick } from './legacy';
import { note } from './report';
import { clubRel } from './relations';
import { signTrainee } from './negotiation';
import { DEV_MAX, devCount } from './trainee';
import { gmOf, remember } from './gm';
import { draftBarred } from './trip';
import { lastClub } from './homecoming';
import { potSeen, scoutHint } from './clubScouts';

export const DRAFT_DAY = '09-13';
const POS: Position[] = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
export const MIN_POS: Record<string, number> = { SP: 9, RP: 11, C: 3, '1B': 2, '2B': 2, '3B': 2, SS: 3, LF: 2, CF: 2, RF: 2 };
/** 전력을 잴 때 보는 선수 수 */
const CORE: Record<string, number> = { SP: 4, RP: 5 };

/** 올해 드래프트에 나올 수 있는 선수. 독립리그에서 재도전하기로 한 선수도 들어간다 */
export const eligible = (p: Player, year?: number) => (p.status === '아마추어' && !p.draft && ((p.school?.level === '고교' && p.school.grade === 3) || (p.school?.level === '대학' && (p.school.grade === 4 || (year !== undefined && p.early === year && p.school.grade === 2)))))
  || (year !== undefined && p.status === '무소속' && p.retry === year && !p.contract && !draftBarred(p, year));
/** 명단에 적는 출신. 해외에서 돌아온 선수는 마지막 해외 구단이다 */
const fromOf = (p: Player) => p.school?.name ?? (p.trip && !p.trip.back ? lastClub(p) : p.indie ?? '독립리그');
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
export const expectAt = (i: number): [number, number] => [roundOf(Math.max(0, i - 6 - i * 0.1)), Math.min(RULES.rounds + 1, roundOf(i + 8 + i * 0.12))];
export const expectText = ([lo, hi]: [number, number]) => (lo > RULES.rounds ? '지명 불투명' : hi > RULES.rounds ? `${lo}라운드 이후 또는 미지명` : lo === hi ? `${lo}라운드` : `${lo}~${hi}라운드`);
/** 라운드별 계약금 기준(만원). 1라운드는 순번마다 다르다 */
export const slotBonus = (round: number, pick: number) => (round === 1 ? 42000 - pick * 2400 : ([0, 25000, 13000, 9000, 7000, 5500, 4500, 3500, 3000][Math.min(8, round)] ?? 3000) * (1.12 - pick * 0.024));
/** 국내 드래프트에 나가면 받을 것으로 보이는 계약금. 지명이 불투명하면 0 */
export function draftHope(s: GameState, p: Player): number {
  const i = board(s).indexOf(p), n = TEAMS.length;
  return i < 0 || roundOf(i) > RULES.rounds ? 0 : slotBonus(roundOf(i), (i % n) + 1);
}
export interface ClubPlan { id: string; needs: string[]; likes: Player[] }
/** 구단별 포지션 수요와 관심 선수 */
export function clubPlans(s: GameState, list = board(s)): ClubPlan[] {
  const d = depths(s);
  return standings(s).map((t) => t.id).reverse().map((id) => ({
    id, needs: [...POS].sort((a, b) => want(d[id], b) - want(d[id], a)).slice(0, 3),
    likes: list.slice(0, 60).map((p) => ({ p, v: openValue(p) + want(d[id], p.pos) * 1.3 + hash01(id + p.id + s.year) * 7 + recoBoost(s, p, id) })).sort((a, b) => b.v - a.v).slice(0, 5).map((x) => x.p),
  }));
}

/* ---------- 얼리 드래프트: 대학 2학년이 6월부터 8월까지 신청한다 ---------- */
export const EARLY_OPEN = '06-01', EARLY_END = '08-31';
export const sophomore = (p: Player) => p.status === '아마추어' && !p.draft && p.school?.level === '대학' && p.school.grade === 2;
/** 지금 신청하면 예상되는 순번 */
export const earlySeat = (s: GameState, p: Player) => { const l = board(s); return p.early === s.year ? l.indexOf(p) : l.filter((x) => openValue(x) > openValue(p)).length; };
/** 신중한 선수는 졸업을 먼저 생각해 더 깊은 신뢰가 필요하다 */
export const earlyTrust = (p: Player) => (p.personality === '신중' ? 65 : p.personality === '야심' ? 35 : 50);
export function earlyBlock(s: GameState, p: Player): string | null {
  const md = s.date.slice(5);
  if (p.agencyId !== 'me' || !sophomore(p)) return '대학 2학년만 가능';
  if (p.early === s.year) return md > EARLY_END ? '신청 완료' : null;
  return md < EARLY_OPEN ? '6월 1일부터' : md > EARLY_END ? '내년에 가능' : p.trust < earlyTrust(p) ? `신뢰도 ${earlyTrust(p)} 필요` : s.agency.ap < 1 ? '활동력 부족' : null;
}
/** 신청하거나(활동력 1) 마감 전에 취소한다 */
export function toggleEarly(s: GameState, pid: string): { ok: boolean; msg: string } {
  const p = s.players[pid], b = p ? earlyBlock(s, p) : '선수를 찾을 수 없습니다.';
  if (b) return { ok: false, msg: b };
  if (p.early === s.year) { delete p.early; delete p.reco; return { ok: true, msg: `${p.name} 선수의 얼리 드래프트 신청을 취소했습니다.` }; }
  s.agency.ap--; p.early = s.year;
  addNews(s, '드래프트', `${p.name}, 얼리 드래프트 신청`, `${p.school!.name} 2학년. 9월 13일 신인 드래프트에 나간다. 지명받지 못하면 학교에 남는다.`, { playerId: p.id, mine: true });
  return { ok: true, msg: `${p.name} 선수가 얼리 드래프트를 신청했습니다. 8월 31일까지 취소할 수 있습니다.` };
}
/** 6월 1일: 소속 대학 2학년에게 신청할 수 있다고 알린다 */
export function earlyNotice(s: GameState) {
  for (const p of clients(s).filter(sophomore)) s.inbox.unshift({
    id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: `${s.year}-${EARLY_END}`, playerId: p.id, title: `${p.name}, 얼리 드래프트 신청 가능`,
    body: `대학 2학년은 졸업 전에 드래프트에 나갈 수 있습니다. 지금 신청하면 예상 순번은 ${expectText(expectAt(earlySeat(s, p)))}입니다. 신청하지 않으면 4학년에 나갑니다.`,
    options: [{ id: 'open', label: '선수 화면 열기', primary: true }, { id: 'ok', label: '확인' }],
  });
}
/** 9월 1일: 다른 대학 2학년 가운데 올해 성적과 실력이 상위권인 선수가 나온다 */
export function earlyOthers(s: GameState) {
  for (const p of Object.values(s.players)) if (p.agencyId !== 'me' && sophomore(p) && earlySeat(s, p) < 35 && chance(s, 0.5)) p.early = s.year;
}

/* ---------- 드래프트 전 추천: 8월 1일부터 전날까지 ---------- */
export const RECO_OPEN = '08-01', RECO_MAX = 3;
type React = 1 | 2 | 3;
const BOOST: Record<React, number> = { 3: 2.6, 2: 1.5, 1: 0.3 }, REACT: Record<React, string> = { 3: '적극 검토', 2: '검토 중', 1: '관심 낮음' };
const recoTo = (s: GameState, p: Player) => (p.reco?.y === s.year ? p.reco.to : {});
/** 추천을 받은 구단이 지명할 때 더하는 평가 */
const recoBoost = (s: GameState, p: Player, t: string) => BOOST[recoTo(s, p)[t]] ?? 0;
/** 추천한 구단에 지명됐을 때 계약금 한도가 오르는 비율 */
export const recoBonus = (p: Player, t: string) => ({ 3: 1.05, 2: 1.025, 1: 1 })[p.draft && p.reco?.y === p.draft.year ? p.reco.to[t] ?? 1 : 1];
export const recoLeft = (s: GameState, p: Player) => RECO_MAX - Object.keys(recoTo(s, p)).length;
export function recoBlock(s: GameState, p: Player, t: string): string | null {
  const done = recoTo(s, p)[t];
  if (done) return REACT[done];
  if (p.agencyId !== 'me' || s.done[`draft:${s.year}`] || !eligible(p, s.year)) return '추천할 수 없음';
  return s.date.slice(5) < RECO_OPEN ? '8월 1일부터' : !recoLeft(s, p) ? '횟수 모두 사용' : s.agency.ap < 1 ? '활동력 부족' : null;
}
const level = (v: number): React => (v >= 0.6 ? 3 : v >= 0.36 ? 2 : 1);
/** 구단별 예상 반응. 지명 순서대로 */
export function recoClubs(s: GameState, p: Player): { id: string; order: number; fit: number; odds: '높음' | '보통' | '낮음'; why: string[]; block: string | null }[] {
  const d = depths(s), at = board(s).indexOf(p), form = stageForm(p) ?? 0;
  return standings(s).map((t) => t.id).reverse().map((id, i) => {
    const need = Math.min(2, want(d[id], p.pos)) / 2, rel = clubRel(s, id) - 50, eye = scoutHint(s, p, id);
    const fit = clamp(0.14 + need * 0.34 + clamp(form / 2, -0.6, 1) * 0.16 + (at < 0 ? 0 : at < 30 ? 0.24 : at < 80 ? 0.16 : at < 130 ? 0.07 : 0) + rel / 200 + s.legacy.grade * 0.02 + (eye?.v ?? 0), 0.05, 0.95);
    const why = [need >= 0.6 ? `${p.pos} 보강 필요` : need < 0.2 ? `${p.pos} 자원 충분` : '', form >= 0.8 ? '올해 성적 우수' : form <= -0.8 ? '올해 성적 부진' : '', rel >= 6 ? '우리와 좋은 관계' : rel <= -6 ? '우리와 서먹한 관계' : '', eye?.text ?? ''].filter(Boolean);
    return { id, order: i + 1, fit, odds: (['낮음', '보통', '높음'] as const)[level(fit) - 1], why, block: recoBlock(s, p, id) };
  });
}
/** 구단에 선수를 추천한다. 활동력 1. 구단은 자기 사정을 보고 반응하며 지명을 약속하지 않는다 */
export function recommend(s: GameState, pid: string, t: string): { ok: boolean; msg: string } {
  const p = s.players[pid], b = p ? recoBlock(s, p, t) : '선수를 찾을 수 없습니다.';
  if (b) return { ok: false, msg: b };
  const r = level(recoClubs(s, p).find((x) => x.id === t)!.fit + gauss(s, 0, 0.1)), who = `${teamName(t)} ${gmOf(t, s)!.name} 단장`;
  s.agency.ap--;
  p.reco = { y: s.year, to: { ...recoTo(s, p), [t]: r } };
  return { ok: true, msg: r === 3 ? `${josa(who, '이/가')} ${p.name} 선수를 적극 검토하겠다고 했습니다.` : r === 2 ? `${josa(who, '이/가')} ${p.name} 선수를 명단에 올려 살펴보겠다고 했습니다.` : `${josa(who, '은/는')} 지금은 다른 선수를 먼저 보고 있다고 했습니다.` };
}
/** 8월 1일: 추천을 시작할 수 있다고 알린다 */
export function recoNotice(s: GameState) {
  const n = myProspects(s).length;
  if (n) s.inbox.unshift({ id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: `${s.year}-${DRAFT_DAY}`, title: `드래프트 유망주 ${n}명, 구단에 추천할 수 있습니다`, body: `9월 12일까지 선수마다 구단 ${RECO_MAX}곳에 추천할 수 있습니다. 포지션이 필요한 구단일수록 반응이 좋습니다.`, options: [{ id: 'draft', label: '구단에 추천하기', primary: true }, { id: 'ok', label: '확인' }] });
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
  for (const n of s.negotiations) if (n.status === '진행' && n.kind === '해외' && s.players[n.playerId]?.status === '아마추어') endDirect(s, n);
  // 학교를 떠나기 전에 올해 아마추어 성적을 기록으로 남긴다
  closeAll(s, '아마추어');
  const pool = new Set(Object.values(s.players).filter((p) => eligible(p, s.year))), d = depths(s), picks: DraftPick[] = [];
  let mine = 0; const rep0 = s.agency.reputation, r2 = (v: number) => Math.round(v * 100) / 100;
  const form = new Map([...pool].map((p) => [p.id, clamp(stageForm(p) ?? 0, -2, 2)]));
  // 성장 가능성은 구단마다 자기 스카우트의 보고서로 판단한다. 조사하지 않은 선수는 공개된 사실로만 짐작한다
  const seen = Object.fromEntries(order.map((t) => [t, new Map([...pool].map((p) => [p.id, potSeen(s, t, p)]))]));
  for (let r = 1; r <= RULES.rounds; r++) {
    order.forEach((tid, i) => {
      let best: Player | null = null, bv = -1e9;
      for (const p of pool) {
        const v = seen[tid].get(p.id)! * 0.58 + p.ovr * 0.55 + form.get(p.id)! * 1.1 + recoBoost(s, p, tid) + want(d[tid], p.pos) * (r <= 2 ? 0.9 : 2.3) + gauss(s, 0, 1.4);
        if (v > bv) { bv = v; best = p; }
      }
      if (!best) return;
      const p = best as Player, ex = expectAt(rank.get(p.id) ?? 99);
      pool.delete(p);
      d[tid][p.pos].n++; d[tid][p.pos].gap = 0;
      picks.push({ r, n: i + 1, t: tid, id: p.id, name: p.name, pos: p.pos, from: fromOf(p), ovr: p.ovr, ex, ...(p.agencyId ? { by: p.agencyId } : {}), ...(p.early === s.year ? { early: true as const } : {}) });
      if (p.status === '무소속') { closeYouth(s, p); keepTeam(s, p); p.status = '아마추어'; delete p.indie; delete p.releasedYear; for (const n of s.negotiations) if (n.playerId === p.id && n.status === '진행') n.status = '종료'; s.inbox = s.inbox.filter((x) => !(x.playerId === p.id && x.negId)); }
      delete p.retry;
      p.draft = { year: s.year, round: r, pick: i + 1, teamId: tid, ...(p.agencyId ? { by: p.agencyId } : {}) };
      p.fame = Math.round(clamp(p.fame + (r === 1 ? 16 - i : r <= 3 ? 4 : 1), 0, 50));
      if (r === 1 && !i && p.agencyId === 'me') recordFirstPick(s, p);
      if (p.agencyId === 'me') {
        const up = r < ex[0], down = r > ex[1], told = recoTo(s, p)[tid] ?? 0;
        if (told > 1) remember(s, tid, `추천받은 ${p.name} 지명`, 0.6);
        note(s, 'drafted', p, `${teamName(tid)} ${r}라운드 ${i + 1}순위`);
        const was = s.agency.reputation;
        addReputation(s, (r === 1 ? 2.5 : r <= 3 ? 1.2 : 0.5) * rookieFade(mine++));
        if (s.agency.reputation > was) picks.at(-1)!.up = r2(s.agency.reputation - was);
        if (up) { addTrust(p, 3); p.fame = Math.min(50, p.fame + 2); } else if (down) addTrust(p, -1);
        addNews(s, '드래프트', `${p.name}, ${r}라운드 ${i + 1}순위로 ${teamName(tid)} 지명`, `${up ? `예상(${expectText(ex)})보다 일찍 이름이 불렸습니다. ` : down ? `예상(${expectText(ex)})보다 늦게 이름이 불렸습니다. ` : ''}${told > 1 ? '우리가 추천했던 구단입니다. ' : ''}구단의 제안이 도착했습니다. 10월 31일까지 계약 협상에서 신인 계약을 맺을 수 있습니다.${p.trip?.k === 'direct' && !p.trip.back ? ' 해외 직행 선수라 계약금 없이 첫해 최저 연봉을 받습니다.' : ''}`, { playerId: p.id, teamId: tid });
      }
    });
  }
  const one = picks.filter((x) => x.r === 1), jump = picks.filter((x) => x.r <= 3).sort((a, b) => b.ex[0] - b.r - (a.ex[0] - a.r))[0];
  addNews(s, '드래프트', `${s.year} 신인 드래프트, 전체 1순위 ${one[0] ? `${one[0].name}(${teamName(one[0].t)})` : '-'}`, `1라운드: ${one.map((x) => `${x.n}. ${x.name}(${teamName(x.t)})`).join(', ')}.${jump && jump.ex[0] > jump.r ? ` ${teamName(jump.t)}의 ${jump.name} ${jump.r}라운드 지명은 예상을 앞지른 선택으로 꼽힌다.` : ''}`, { teamId: one[0]?.t });
  s.draft = { year: s.year, picks, out: [], rep: r2(s.agency.reputation - rep0), left: [...pool].map((p) => ({ id: p.id, name: p.name, pos: p.pos, from: fromOf(p), ovr: p.ovr, ...(p.agencyId ? { by: p.agencyId } : {}) })) };
  // 지명이 끝나면 구단마다 지명받지 못한 선수 가운데 둘까지 육성선수로 데려간다. 우리 선수의 진로는 사용자와 선수가 정한다
  const dev = new Map<Player, string>(), full = devCount(s);
  // 고교생 가운데 일부는 육성선수 제안보다 대학(30%)이나 독립리그(15%)를 먼저 택한다
  const way = (p: Player) => { const x = p.school?.level === '고교' ? hash01(`${p.id}${s.year}way`) : 1; return x < 0.3 ? 'college' : x < 0.45 ? 'indie' : null; };
  for (let k = 0; k < 2; k++) for (const tid of order) {
    if ((full[tid] ?? 0) >= DEV_MAX) continue;
    let best: Player | null = null, bv = -1e9;
    for (const p of pool) {
      if (p.agencyId === 'me' || p.early === s.year || dev.has(p) || way(p)) continue;
      const v = seen[tid].get(p.id)! * 0.58 + p.ovr * 0.55 + want(d[tid], p.pos) * 2.3 + hash01(`${p.id}${tid}dev`) * 5;
      if (v > bv) { bv = v; best = p; }
    }
    if (best) { dev.set(best, tid); full[tid] = (full[tid] ?? 0) + 1; }
  }
  if (dev.size) addNews(s, '드래프트', `지명받지 못한 ${dev.size}명, 육성선수로 입단`, `${[...dev].slice(0, 8).map(([p, t]) => `${p.name}(${teamName(t)})`).join(', ')}${dev.size > 8 ? ' 등' : ''}. 육성선수 계약은 1년이며 정식 선수로 전환해야 1군 경기에 나설 수 있다.`);
  const went = [0, 0];
  for (const p of pool) {
    // 드래프트에 다시 나와 지명받지 못하면 입단을 거부한 기록은 사라지고, 해외파는 드래프트 의무를 마친다
    delete p.turned; const os = p.status === '무소속' && !!p.trip && !p.trip.back; if (os) p.trip!.free = true;
    const to = dev.get(p);
    if (to) { signTrainee(s, p, to, s.year + 1); continue; }
    const back = p.early === s.year;
    if (p.agencyId === 'me') s.draft.out.push({ id: p.id, name: p.name, ...(back ? { back: true as const } : {}) });
    if (back) {
      delete p.early;
      if (p.agencyId === 'me') { addTrust(p, -2); addNews(s, '드래프트', `${p.name}, 얼리 드래프트 미지명`, `${p.school!.name}에 남아 4학년에 다시 드래프트에 나간다.`, { playerId: p.id }); }
      continue;
    }
    if (p.status === '무소속') {
      delete p.retry;
      if (p.agencyId === 'me') addNews(s, '드래프트', `${p.name}, 드래프트 재도전 실패`, os ? '해외에서 돌아와 드래프트에 나섰지만 이름이 불리지 않았다. 의무를 마쳐 이제 국내 구단과 육성선수나 입단 계약을 맺을 수 있다.' : `독립리그 ${p.indie ?? ''}에 남아 구단의 입단 제안을 기다린다.`, { playerId: p.id });
    } else if (p.agencyId === 'me') askPath(s, p);
    else {
      // 고교생은 모두 대학이나 독립리그로 간다. 독립리그 선수의 절반은 내년 드래프트에 다시 나온다
      const hs = p.school?.level === '고교', w = way(p);
      if (hs && (w ? w === 'college' : chance(s, 0.6))) { keepTeam(s, p); p.school = { name: pick(s, COLLEGES), level: '대학', grade: 0 }; went[0]++; }
      else if (hs || (p.pot >= 62 && chance(s, 0.5))) { toFree(s, p); p.indie = pick(s, INDIE); if (hash01(`${p.id}${s.year}again`) < 0.5) p.retry = s.year + 1; if (hs) went[1]++; }
      else delete s.players[p.id];
    }
  }
  if (went[0] + went[1]) addNews(s, '드래프트', `지명받지 못한 고교생, 대학과 독립리그로`, `${went[0]}명이 대학에 진학하고 ${went[1]}명이 독립리그에 입단한다. 대학에 간 선수는 4학년에, 독립리그 선수 일부는 내년에 다시 드래프트에 나온다.`);
}
/** 드래프트 전까지 해외 구단과 계약하지 않으면 국내 드래프트에 나간다 */
export function endDirect(s: GameState, n: Negotiation) {
  const p = s.players[n.playerId];
  n.status = '종료'; n.log.unshift({ date: s.date, text: '해외 직행 협상 기한이 끝나 신인 드래프트에 나갑니다.' });
  s.inbox = s.inbox.filter((i) => i.negId !== n.id);
  addNews(s, '드래프트', `${p.name}, 해외 직행 대신 신인 드래프트로`, '해외 구단과 계약하지 않고 국내 구단의 지명을 기다린다.', { playerId: p.id });
}
export function toFree(s: GameState, p: Player) {
  keepTeam(s, p);
  p.status = '무소속'; p.teamId = null; p.contract = null; p.nextContract = null; p.releasedYear = s.year;
  delete p.school; delete p.minor;
}

/* ---------- 미지명 선수의 진로 ---------- */
type Path = 'college' | 'indie' | 'test' | 'stay';
const PATH: Record<Path, { label: string; hint: string }> = {
  college: { label: '대학 진학', hint: '4학년에 다시 드래프트에 나갑니다' },
  stay: { label: '독립리그 입단', hint: '경기에 뛰며 프로 구단의 입단 제안을 기다립니다' },
  indie: { label: '독립리그에서 드래프트 재도전', hint: '내년 신인 드래프트에 다시 나갑니다' },
  test: { label: '육성선수 입단 도전', hint: '육성 계약을 줄 구단을 찾습니다' },
};
/** 소속 선수의 진로를 묻는다. 신인 계약이 결렬된 고교생(refused)은 대학이나 독립리그 가운데 고른다 */
export function askPath(s: GameState, p: Player, refused = false) {
  const hs = p.school?.level === '고교', ways: Path[] = refused ? ['college', 'indie'] : [...(hs ? ['college' as const] : []), 'stay', 'indie', 'test'];
  const calm = p.personality === '신중' || p.personality === '성실' || p.ovr < 42, bold = p.personality === '야심' || p.personality === '다혈질';
  const wish: Path = bold && !refused ? 'test' : hs && calm ? 'college' : 'indie';
  const college = pick(s, COLLEGES), club = pick(s, INDIE), at = (id: Path) => (id === 'college' ? `${college}. ` : id === 'test' ? '' : `${club}. `);
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'path', blocking: true, date: s.date, playerId: p.id, title: `${p.name}, ${refused ? '신인 계약 결렬 뒤 진로' : '드래프트 미지명'}`, data: { wish, college, club, ...(refused ? { refused: 1 } : {}) },
    body: `${refused ? '지명 구단과 계약하지 않았습니다.' : '아쉽게 이름이 불리지 않았습니다.'} 어디로 갈지 정해 주세요. 선수는 ${josa(PATH[wish].label, '을/를')} 먼저 생각하고 있으며, 다른 길을 고르면 신뢰도가 조금 내려갑니다.`,
    options: ways.map((id) => ({ id, label: PATH[id].label, hint: at(id) + PATH[id].hint, ...(id === wish ? { primary: true } : {}) })),
  });
}
/** 고른 길로 간다. 사용자가 고른 대로 정해진다 */
export function resolvePath(s: GameState, it: InboxItem, opt: string): string {
  const p = s.players[it.playerId!], go = opt as Path, club = String(it.data?.club ?? '');
  if (go === 'college') { keepTeam(s, p); p.school = { name: String(it.data?.college ?? '') || pick(s, COLLEGES), level: '대학', grade: 0 }; p.college = true; } else {
    toFree(s, p);
    // 그사이 로스터 패치로 구단 이름이 바뀌었으면 지금 있는 구단에서 고른다
    if (go !== 'test') p.indie = INDIE.includes(club) ? club : pick(s, INDIE);
    if (go === 'indie') p.retry = s.year + 1;
  }
  addTrust(p, go === it.data?.wish ? 3 : -2);
  const text = go === 'college' ? `${josa(p.school!.name, '으로/로')} 진학해 다음 기회를 준비합니다.` : go === 'indie' ? `독립리그 ${p.indie}에서 뛰며 내년 드래프트에 다시 도전합니다.` : go === 'stay' ? `독립리그 ${p.indie}에서 뛰며 구단의 입단 제안을 기다립니다.` : '계약 협상에서 입단 테스트를 볼 구단을 찾습니다.';
  addNews(s, '드래프트', `${p.name}, ${it.data?.refused ? '신인 계약 결렬' : '미지명'} 뒤 새 출발`, text, { playerId: p.id });
  return text;
}

/** 입단식을 마치면 언론 기사가 나간다 */
export function closeJoin(s: GameState) {
  const q = s.legacy.queue[0];
  if (q?.type !== 'join') return;
  s.legacy.queue.shift();
  const [pid, team, bonus, round, no] = q.id.split('|'), p = s.players[pid];
  if (p) addNews(s, '계약', `${p.name}, ${teamName(team)} 입단식`, `${p.draft?.year ?? s.year} 신인 드래프트 ${round}라운드 ${no}순위로 지명된 ${josa(p.name, '이/가')} 새 유니폼을 들고 첫인사를 했다. 계약금은 ${won(Number(bonus))}이며 ${s.agency.name} 소속이다.`, { playerId: p.id, teamId: team, mine: true, ev: 'rookie_signing' });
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
