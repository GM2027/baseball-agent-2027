/**
 * 해외파의 국내 복귀 업무. 의사 확인 → 자격 검토 → 구단 조사 → 결정 → 신분별 절차 → 계약 협상 → 완료.
 * 해외에 있는 동안의 단계만 저장하고, 소속팀이 없어진 뒤의 단계는 진출 유형과 날짜로 그때그때 정한다.
 * 신청, 요청, 결정은 모두 사용자가 눌러야 진행되고, 계약은 협상 화면에서 승인해야 맺어진다.
 */
import type { ClubOffer, GameState, HomeCase, Negotiation, Player } from './types';
import { TEAMS, teamName } from './data/teams';
import { leagueOf } from './data/overseas';
import { event, task, type Pic } from './data/visuals';
import { comeHome, homeBlock } from './bridge';
import { isNative } from './foreign';
import { activeNeg, annual, availableKind, clubInterest, clubRoom, createNegotiation, depthOf, makeOffer, negoPower, roleOf } from './negotiation';
import { addClubRel, addSat, clubRel } from './relations';
import type { Result } from './recruiting';
import { addDays, addNews, addTrust, ageOf, chance, clamp, clients, diffDays, fmtDate, fmtShort, josa, nextId, won } from './util';
import { APPLY, COMP, compOf, DRAFT, draftReady, homeEdge, homeRule, pioneer, TRIPS, tripOf } from './trip';

const no = (msg: string): Result => ({ ok: false, msg });
/** 밸런스 설정값: 의뢰가 오는 날, 다시 상의할 수 있는 간격, 결렬 뒤 다시 협상·보류권 포기를 요청하는 간격, 관심 구단 기준 */
export const HOME = { ask: ['08-05', '09-05', '10-05'], again: 60, retry: 14, waive: 14, floor: 32, /** 해외로 바로 나간 선수가 도전을 이어 가는 시즌 수와 나이 */ stay: 4, young: 24, /** 계약이 끝난 뒤 해외 재계약을 먼저 찾는 날수 */ seek: 130 };
export type HomeStage = '신규 의뢰' | '자격 검토' | '구단 조사' | '결정 대기' | '계약 만료 대기' | '유예기간 대기' | '복귀 신청' | '원소속 협상' | '협상 결렬' | '드래프트 신청' | '드래프트 대기' | '구단 협상' | '복귀 완료' | '해외 잔류' | '종료';
export const HOME_STEPS = ['의사 확인', '자격 검토', '구단 조사', '복귀 결정', '신분 절차', '계약 협상', '완료'];
const AT: Record<HomeStage, number> = { '신규 의뢰': 0, '자격 검토': 1, '구단 조사': 2, '결정 대기': 3, '계약 만료 대기': 4, '유예기간 대기': 4, '복귀 신청': 4, '드래프트 신청': 4, '드래프트 대기': 4, '원소속 협상': 5, '협상 결렬': 5, '구단 협상': 5, '복귀 완료': 6, '해외 잔류': 6, 종료: 6 };
export const homeStep = (st: HomeStage) => AT[st];

export const openHomes = (s: GameState) => (s.homes ?? []).filter((c) => !c.end && s.players[c.pid]);
export const homeOf = (s: GameState, pid: string) => s.homes?.find((c) => c.pid === pid && !c.end);
const abroadKr = (p: Player) => p.status === '해외' && p.nationality === '대한민국' && !isNative(p);

/** 선수가 지금 돌아오고 싶은 정도. 화면에는 이유만 보여 준다 */
export function wishOf(s: GameState, p: Player): { v: number; why: string[] } {
  const why: string[] = [], age = ageOf(s, p), a = p.adapt?.v ?? 60, t = tripOf(s, p); let v = 0.22;
  const add = (ok: boolean, n: number, text: string) => { if (ok) { v += n; why.push(text); } };
  // 아마추어에서 바로 나간 선수는 몇 해 동안 낯선 생활과 하부리그를 견디며 도전한다. 처음의 낮은 적응도는 복귀 이유가 되지 않는다
  const years = new Set(p.career.filter((c) => c.overseas).map((c) => c.year)).size, early = !!t && (t.k === 'direct' || t.k === 'undrafted') && !t.free && t.go !== 'home' && (years < HOME.stay || age < HOME.young);
  if (early) { if (years >= 2 && a < 30) return { v: 0.45, why: ['여러 해가 지나도 적응하기 어려운 현지 생활'] }; return { v: 0.1, why: ['해외 무대에 대한 도전 의지'] }; }
  add(age >= 31, 0.2, '선수 생활 후반을 국내에서 보내고 싶은 마음'); add(a < 45, 0.22, '현지 생활의 어려움'); add(a >= 75, -0.12, '익숙해진 현지 생활');
  add(!!p.minor?.at && age >= 25, 0.2, '길어지는 하부리그 생활'); add(!p.minor?.at && age <= 30, -0.12, '1군에서 더 뛰고 싶은 마음'); add((p.contract?.endYear ?? 0) <= s.year, 0.1, '올해 끝나는 계약');
  add(p.personality === '의리', 0.15, '국내 팬과 가족에 대한 애정'); add(p.personality === '야심', -0.15, '해외 무대에 대한 도전 의지'); add(!!p.overseas && p.rel?.exit === p.overseas, 0.15, '현 구단에 대한 불만');
  add(t?.k === 'direct' && !t.free, -0.2, '2년 유예기간에 대한 부담');
  return { v: clamp(v, 0, 1), why };
}
/** 돌아오겠다는 뜻이 분명한지 */
const willing = (s: GameState, p: Player) => tripOf(s, p)?.go === 'home' || wishOf(s, p).v >= 0.42;

/* ---------- 단계 ---------- */
export function homeStage(s: GameState, c: HomeCase): HomeStage {
  if (c.end) return c.res ?? '종료';
  const p = s.players[c.pid], r = p && homeRule(s, p); if (!r) return '종료';
  if (r.status === '해외 계약 진행 중') return c.st;
  if (r.picked) return '구단 협상';
  if (r.status === '복귀 유예기간') return '유예기간 대기';
  if (r.holder) return !r.t.req ? '복귀 신청' : c.fail ? '협상 결렬' : '원소속 협상';
  return r.draft ? (p.retry === s.year ? '드래프트 대기' : '드래프트 신청') : '구단 협상';
}
const inWindow = (s: GameState) => { const md = s.date.slice(5); return md >= APPLY[0] && md <= APPLY[1]; };
/** 우리가 답하거나 신청할 차례인지 */
export function homeMine(s: GameState, c: HomeCase): boolean {
  const st = homeStage(s, c);
  return st === '드래프트 신청' ? inWindow(s) && draftReady(s, s.players[c.pid]) : ['신규 의뢰', '자격 검토', '구단 조사', '결정 대기', '복귀 신청', '협상 결렬'].includes(st);
}
export const homeWait = (s: GameState, c: HomeCase) => !c.end && !homeMine(s, c);
export function homeDue(s: GameState, c: HomeCase): string | null {
  const st = homeStage(s, c), r = homeRule(s, s.players[c.pid]);
  return st === '신규 의뢰' ? c.due : st === '드래프트 신청' ? (inWindow(s) ? `${s.year}-${APPLY[1]}` : null) : st === '드래프트 대기' ? `${s.year}-${DRAFT}` : (st === '유예기간 대기' || st === '계약 만료 대기') && r ? (st === '계약 만료 대기' ? r.end : r.open) : null;
}
export function homeNote(s: GameState, c: HomeCase): string {
  if (c.end) return c.out ?? '';
  const p = s.players[c.pid], r = homeRule(s, p), n = activeNeg(s, p.id), k = n?.offers.filter((o) => !leagueOf(o.teamId)).length ?? 0;
  const text: Partial<Record<HomeStage, string>> = {
    '신규 의뢰': '국내로 돌아가고 싶다는 뜻을 전해 왔습니다', '자격 검토': '진출 유형에 맞는 복귀 규정을 확인할 차례', '구단 조사': '관심을 보이는 국내 구단을 알아볼 차례', '결정 대기': '복귀할지 해외에 남을지 정할 차례',
    '계약 만료 대기': `해외 계약이 ${r ? fmtDate(r.end) : ''}에 끝납니다`, '유예기간 대기': r ? `${fmtDate(r.open)}부터 국내 계약 절차 가능` : '', '복귀 신청': '임의해지 복귀 신청서를 낼 수 있습니다',
    '원소속 협상': r?.holder ? `${teamName(r.holder)}의 제안을 검토하는 중` : '', '협상 결렬': r?.holder ? `${josa(teamName(r.holder), '과/와')}의 협상이 멈췄습니다` : '',
    '드래프트 신청': draftReady(s, p) ? (inWindow(s) ? '올해 신인 드래프트 참가 신청 가능' : '7월 6일부터 8월 14일 사이에 신청') : '다음 신인 드래프트를 준비하는 중', '드래프트 대기': '9월 13일 신인 드래프트를 기다리는 중',
    '구단 협상': r?.picked ? `지명한 ${josa(teamName(r.picked), '과/와')} 신인 계약 협상 중` : k ? `국내 구단 ${k}곳의 제안을 받음` : '국내 구단의 제안을 기다리는 중',
  };
  return text[homeStage(s, c)] ?? '';
}
export function homePic(s: GameState, c: HomeCase): Pic {
  const st = homeStage(s, c);
  return c.end ? (c.res === '복귀 완료' ? event('contract_success') : c.res === '해외 잔류' ? event('overseas_arrival') : task('overseas'))
    : st === '협상 결렬' ? event('negotiation_failed') : st === '원소속 협상' || st === '구단 협상' ? event('phone_negotiation') : st === '드래프트 신청' || st === '드래프트 대기' ? event('rookie_signing') : st === '신규 의뢰' ? task('counseling') : st === '결정 대기' || st === '계약 만료 대기' ? event('international_meeting') : task('overseas');
}

/* ---------- 구단 조사 ---------- */
export interface HomeClub { id: string; v: number; want: '높음' | '보통' | '낮음'; role: string; room: string; comp: string }
/** 나이, OVR, 해외 성적, 부상, 시장 가치, 포지션 수요를 함께 본 구단별 관심. 자격에 맞는 구단만 나온다 */
export function homeClubs(s: GameState, p: Player): HomeClub[] {
  const r = homeRule(s, p); if (!r) return [];
  const edge = p.status === '해외' ? homeEdge(s, p) : 0;
  return TEAMS.filter((t) => (r.holder ? t.id === r.holder : r.picked ? t.id === r.picked : true)).map((t) => {
    // 소속팀이 없는 선수의 관심도에는 해외 성적과 부상 이력이 이미 들어 있다
    const g = compOf(s, p, t.id), v = Math.round(clamp(clubInterest(s, p, t.id) + edge - (g ? COMP[g].cool : 0), 0, 98)), need = depthOf(s, p, t.id);
    return { id: t.id, v, want: (v >= 58 ? '높음' : v >= HOME.floor ? '보통' : '낮음') as HomeClub['want'], role: roleOf(s, p, t.id), room: clubRoom(s, t.id), comp: g ? `${g}등급 보상 필요` : p.pos && need.depth < 48 ? `${p.pos} 자원 부족` : '' };
  }).sort((a, b) => b.v - a.v);
}
export const compText = (s: GameState, p: Player, teamId: string): string | null => {
  const g = compOf(s, p, teamId), pay = tripOf(s, p)?.pay ?? p.fa?.pay ?? 0; if (!g) return null;
  const C = COMP[g], x = (k: number) => (pay ? won(pay * k) : `직전 연봉 ${k * 100}% 금액`);
  return C.keep ? `FA ${g}등급: 영입 구단이 ${josa(x(C.with), '과/와')} 보호 선수 ${C.keep}명 밖의 1명, 또는 ${josa(x(C.cash), '을/를')} 원소속 구단에 보상` : `FA ${g}등급: 영입 구단이 ${josa(x(C.cash), '을/를')} 원소속 구단에 보상`;
};

/* ---------- 업무 만들기와 끝내기 ---------- */
const log = (s: GameState, c: HomeCase, t: string) => { c.log.unshift({ d: s.date, t }); if (c.log.length > 14) c.log.length = 14; return t; };
function make(s: GameState, p: Player, st: HomeCase['st'], text: string, x: string, own = false): HomeCase {
  const c: HomeCase = { id: nextId(s, 'h'), pid: p.id, d: s.date, due: addDays(s.date, 30), st, x, log: [], ...(own ? { own: true as const } : {}) };
  log(s, c, text); (s.homes ??= []).unshift(c);
  // 끝난 업무는 최근 30건만 남긴다
  let kept = 0; s.homes = s.homes.filter((y) => !y.end || ++kept <= 30);
  return c;
}
function finish(s: GameState, c: HomeCase, res: NonNullable<HomeCase['res']>, out: string) { c.end = s.date; c.res = res; c.out = out; delete c.fail; log(s, c, out); }
/** 해외에 있는 선수에게 먼저 복귀 의사를 물을 수 없는 까닭 */
export function askHomeBlock(s: GameState, p: Player): string | null {
  if (p.agencyId !== 'me' || !abroadKr(p) || !p.contract) return '해외에서 뛰는 선수만 가능';
  if (homeOf(s, p.id)) return '진행 중인 업무 있음';
  const last = s.done[`home:${p.id}:${s.year}`] && s.homes?.find((c) => c.pid === p.id)?.d;
  return last && diffDays(last, s.date) < HOME.again ? `${fmtShort(addDays(last, HOME.again))}부터` : s.agency.ap < 1 ? '활동력 부족' : null;
}
/** 복귀 의사를 묻는다. 활동력 1. 선수가 원하지 않으면 해외에 남는다 */
export function askHome(s: GameState, pid: string): Result & { id?: string } {
  const p = s.players[pid], b = p ? askHomeBlock(s, p) : '선수를 찾을 수 없습니다.'; if (b) return no(b);
  s.agency.ap--; s.done[`home:${p.id}:${s.year}`] = true;
  const w = wishOf(s, p), c = make(s, p, '자격 검토', `${p.name} 선수와 국내 복귀를 상의했습니다.`, w.why.join(', '), true);
  if (willing(s, p) || p.trust >= 70) { const t = `${josa(p.name, '이/가')} 국내 복귀를 함께 알아보자고 했습니다.`; log(s, c, t); return { ok: true, msg: t, id: c.id }; }
  finish(s, c, '해외 잔류', `${josa(p.name, '은/는')} 아직 해외에서 더 뛰고 싶다고 했습니다.`); tripOf(s, p)!.go = 'stay'; addTrust(p, 0.5);
  return { ok: true, msg: c.out! };
}

/* ---------- 할 수 있는 일 ---------- */
export interface HomeAct { id: string; label: string; hint: string; block: string | null; primary?: true; danger?: true; confirm?: { title: string; body: string; yes: string } }
const gap = (s: GameState, d: string | undefined, n: number) => (d && diffDays(d, s.date) < n ? `${fmtShort(addDays(d, n))}부터 가능` : null);
const tired = (s: GameState, n: number) => (s.agency.ap < n ? '활동력 부족' : null);
export function homeActs(s: GameState, c: HomeCase): HomeAct[] {
  if (c.end) return [];
  const p = s.players[c.pid], r = homeRule(s, p), st = homeStage(s, c); if (!r) return [];
  const stay: HomeAct = { id: 'stay', label: '해외 잔류 결정', hint: '국내 복귀를 접고 해외에서 계속 뜁니다', block: null, confirm: { title: `${josa(p.name, '이/가')} 해외에 남는 것으로 정할까요?`, body: '복귀 업무를 끝냅니다. 해외 계약이 끝나면 다시 정할 수 있습니다.', yes: '해외 잔류' } };
  switch (st) {
    case '신규 의뢰': return [{ id: 'take', label: '의뢰 받기', hint: '선수의 뜻을 확인하고 복귀 자격부터 살펴봅니다', block: null, primary: true }, { id: 'pass', label: '지금은 어렵다고 답하기', hint: '해외에서 더 뛰도록 설득합니다. 신뢰도가 조금 내려갑니다', block: null }];
    case '자격 검토': return [{ id: 'check', label: '복귀 자격 검토', hint: '진출 유형, 보류권, 유예기간, 드래프트 여부를 정리합니다', block: null, primary: true }, stay];
    case '구단 조사': return [{ id: 'scan', label: '관심 구단 확인', hint: '활동력 1. 자격에 맞는 구단에 전력 구상을 묻습니다', block: tired(s, 1), primary: true }, stay];
    case '결정 대기': return [{ id: 'go', label: '국내 복귀 선언', hint: '복귀 뜻을 공개합니다. 계약은 아직 맺지 않습니다', block: null, primary: true, confirm: { title: `${josa(p.name, '이/가')} 국내 복귀를 선언할까요?`, body: `언론에 알려집니다. 해외 계약은 ${fmtDate(r.end)}까지 이어지고, 국내 계약은 협상 화면에서 따로 승인합니다.`, yes: '복귀 선언' } }, stay];
    case '계약 만료 대기': return [{ id: 'cut', label: '해외 계약 조기 종료', hint: '남은 연봉을 포기하고 지금 계약을 끝냅니다', block: homeBlock(s, p), danger: true, confirm: { title: `${p.name}의 해외 계약을 끝낼까요?`, body: `${p.contract!.endYear}년까지 남은 연봉 ${won(p.contract!.salary)}씩을 받지 못합니다. 되돌릴 수 없습니다.`, yes: '계약 해지' } }, stay];
    case '복귀 신청': return [{ id: 'file', label: '복귀 신청서 제출', hint: `활동력 1. 임의해지를 풀고 ${josa(teamName(r.holder), '과/와')} 협상을 시작합니다`, block: tired(s, 1), primary: true }];
    case '협상 결렬': return [
      { id: 'again', label: '다시 협상 요청', hint: `활동력 1. ${teamName(r.holder)}에 새 제안을 요청합니다`, block: gap(s, c.fail, HOME.retry) ?? tired(s, 1), primary: true },
      { id: 'waive', label: '보류권 포기 요청', hint: `활동력 2. 받아들여지면 자유계약선수로 모든 구단과 협상합니다. 가능성 ${waiveOdds(s, p) >= 0.55 ? '높음' : waiveOdds(s, p) >= 0.3 ? '보통' : '낮음'}`, block: gap(s, r.t.waive, HOME.waive) ?? tired(s, 2) }];
    case '드래프트 신청': return [{ id: 'apply', label: '신인 드래프트 참가 신청', hint: '활동력 1. 지명한 구단하고만 계약할 수 있습니다', block: !draftReady(s, p) ? `${fmtDate(r.open)} 유예기간이 끝난 뒤 드래프트부터` : !inWindow(s) ? '7월 6일~8월 14일에 신청' : tired(s, 1), primary: true }];
    case '드래프트 대기': return inWindow(s) ? [{ id: 'undo', label: '참가 신청 취소', hint: '8월 14일까지 취소할 수 있습니다', block: null }] : [];
    default: return [];
  }
}
const waiveOdds = (s: GameState, p: Player) => { const r = homeRule(s, p)!; return clamp(0.3 + (clubRel(s, r.holder!) - 50) / 120 + (60 - clubInterest(s, p, r.holder!)) / 110 + (ageOf(s, p) >= 33 ? 0.12 : 0), 0.08, 0.85); };
const negOf = (s: GameState, p: Player): Negotiation => { const a = availableKind(s, p)!; return activeNeg(s, p.id) ?? createNegotiation(s, p, a.kind, a.startYear); };
function hear(s: GameState, p: Player, c: HomeCase, t: string): ClubOffer | null {
  const n = negOf(s, p); n.no = n.no?.filter((x) => x !== t);
  let o = n.offers.find((x) => x.teamId === t) ?? null;
  if (!o && (o = makeOffer(s, p, n.kind, t, negoPower(s)))) { n.offers.push(o); n.log.unshift({ date: s.date, text: `${josa(teamName(t), '이/가')} 복귀 조건을 제시했습니다. (연평균 ${won(annual(o))})` }); }
  delete c.fail; if (o) c.offer = true;
  return o;
}
export function actHome(s: GameState, id: string, act: string): Result {
  const c = s.homes?.find((x) => x.id === id), a = c && homeActs(s, c).find((x) => x.id === act); if (!c || !a) return no('이미 끝난 업무입니다.');
  if (a.block) return no(a.block);
  const p = s.players[c.pid], r = homeRule(s, p)!, done = (t: string): Result => ({ ok: true, msg: log(s, c, t) });
  p.trip = r.t;
  switch (act) {
    case 'take': c.st = '자격 검토'; addTrust(p, 1.5); return done('의뢰를 받아들였습니다. 복귀 자격부터 확인합니다.');
    case 'pass': addTrust(p, -2); r.t.go = 'stay'; finish(s, c, '해외 잔류', `${josa(p.name, '은/는')} 해외에서 조금 더 도전하기로 했습니다.`); return { ok: true, msg: c.out! };
    case 'check': c.st = '구단 조사'; return done(`${TRIPS[r.t.k].name} 선수입니다. ${TRIPS[r.t.k].rule}`);
    case 'scan': {
      s.agency.ap--; const l = homeClubs(s, p), hot = l.filter((x) => x.want !== '낮음');
      c.clubs = l.slice(0, 5).map((x) => ({ id: x.id, want: x.want, role: x.role })); c.st = '결정 대기';
      return done(hot.length ? `${hot.slice(0, 3).map((x) => teamName(x.id)).join(', ')}${hot.length > 3 ? ` 등 ${hot.length}곳` : ''}에서 관심을 보였습니다.${r.draft ? ' 다만 신인 드래프트를 거쳐야 합니다.' : ''}` : '지금 적극적으로 나서는 구단은 없습니다. 성적과 전력 구상에 따라 달라질 수 있습니다.');
    }
    case 'go': {
      const like = willing(s, p); c.st = '계약 만료 대기'; r.t.go = 'home'; addTrust(p, like ? 2 : -2); addSat(p, 'career', like ? 3 : -3);
      addNews(s, '선수', `${p.name}, 국내 복귀 선언`, `${teamName(p.overseas)}에서 뛰고 있는 ${josa(p.name, '이/가')} 해외 생활을 마치고 국내 무대로 돌아오겠다고 밝혔다. 해외 계약은 ${fmtDate(r.end)}까지다.`, { playerId: p.id, mine: true, ev: 'press_conference' });
      return done(`국내 복귀를 선언했습니다. 해외 계약이 끝나면 ${r.holder ? `${teamName(r.holder)}에 복귀 신청서를 낼 수 있습니다.` : r.draft ? '신인 드래프트 절차를 밟습니다.' : '국내 구단과 협상합니다.'}`);
    }
    case 'stay': {
      const like = !willing(s, p); r.t.go = 'stay'; addTrust(p, like ? 1.5 : -2.5);
      addNews(s, '선수', `${p.name}, 해외 잔류 결정`, `국내 복귀설이 돌던 ${josa(p.name, '이/가')} ${teamName(p.overseas)}에서 도전을 이어가기로 했다.`, { playerId: p.id, mine: true, ev: 'overseas_arrival' });
      finish(s, c, '해외 잔류', '국내 복귀 대신 해외 잔류를 택했습니다.'); return { ok: true, msg: c.out! };
    }
    case 'cut': { const x = comeHome(s, p.id); if (x.ok) log(s, c, '해외 계약을 일찍 끝냈습니다.'); return x; }
    case 'file': {
      const t = r.holder!; s.agency.ap--; r.t.req = s.date;
      addNews(s, '계약', `${p.name}, ${josa(teamName(t), '과/와')} 복귀 협상 시작`, `임의해지 신분이던 ${josa(p.name, '이/가')} 복귀 신청서를 냈다. 보류권을 가진 ${teamName(t)}하고만 국내 계약을 맺을 수 있다.`, { playerId: p.id, teamId: t, mine: true, ev: 'phone_negotiation' });
      return done(hear(s, p, c, t) ? `${josa(teamName(t), '이/가')} 복귀 조건을 보내 왔습니다. 협상 화면에서 확인하세요.` : `${josa(teamName(t), '이/가')} 조건을 검토하고 있습니다.`);
    }
    case 'again': s.agency.ap--; addClubRel(s, r.holder!, -0.5, `${p.name} 복귀 재협상 요청`); return done(hear(s, p, c, r.holder!) ? `${josa(teamName(r.holder), '이/가')} 다시 협상에 나섰습니다. 협상 화면에서 확인하세요.` : '구단이 조금 더 시간을 달라고 했습니다.');
    case 'waive': {
      const t = r.holder!, win = chance(s, waiveOdds(s, p)); s.agency.ap -= 2; r.t.waive = s.date;
      if (!win) { addClubRel(s, t, -1, `${p.name} 보류권 포기 요청`); return { ok: false, msg: log(s, c, `${josa(teamName(t), '은/는')} 보류권을 내려놓을 뜻이 없다고 답했습니다.`) }; }
      r.t.free = true; delete c.fail; delete c.offer;
      addNews(s, '계약', `${teamName(t)}, ${p.name} 보류권 포기`, `${josa(p.name, '이/가')} 자유계약선수로 공시됐다. 이제 모든 국내 구단과 협상할 수 있다.`, { playerId: p.id, teamId: t, mine: true, ev: 'player_release' });
      return done('보류권이 풀려 모든 국내 구단과 협상할 수 있습니다.');
    }
    case 'apply':
      s.agency.ap--; p.retry = s.year;
      addNews(s, '드래프트', `해외파 ${p.name}, 신인 드래프트 참가`, `${lastClub(p)} 출신 ${josa(p.name, '이/가')} 9월 13일 신인 드래프트에 나간다. ${r.t.k === 'direct' ? '해외 계약이 끝난 뒤 2년의 유예기간을 채웠다. 지명돼도 계약금은 없고 첫해 연봉은 최저 연봉이다.' : '지명받지 못하고 해외로 떠났던 선수라 유예기간이 없다.'}`, { playerId: p.id, mine: true, ev: 'rookie_signing' });
      return done('신인 드래프트 참가를 신청했습니다. 8월부터 구단에 선수를 추천할 수 있습니다.');
    case 'undo': delete p.retry; return done('드래프트 참가 신청을 취소했습니다.');
    default: return no('선택할 수 없는 일입니다.');
  }
}
export const lastClub = (p: Player) => teamName([...p.career].reverse().find((x) => x.overseas)?.overseas ?? p.overseas) || '해외 구단';

/* ---------- 매일 ---------- */
/** 새 의뢰, 단계 변화, 경쟁과 결렬을 살핀다. 멈춰서 알려야 할 일을 돌려준다 */
export function homeDay(s: GameState): string[] {
  const md = s.date.slice(5), out: string[] = [];
  for (const p of clients(s)) {
    if (p.nationality !== '대한민국' || isNative(p) || !tripOf(s, p)) continue;
    let c = homeOf(s, p.id);
    if (abroadKr(p)) {
      const key = `home:${p.id}:${s.year}`, w = wishOf(s, p);
      if (!c && HOME.ask.includes(md) && !s.done[key] && tripOf(s, p)!.go !== 'home' && w.v >= 0.42 && chance(s, w.v * 0.7)) {
        s.done[key] = true; c = make(s, p, '신규 의뢰', `${josa(p.name, '이/가')} 국내 복귀를 알아봐 달라고 했습니다.`, w.why.filter((x) => !/도전 의지|부담|1군에서|익숙해진/.test(x)).join(', '));
        out.push(`국내 복귀 의뢰: ${p.name}`);
      } else if (c?.st === '신규 의뢰' && c.due < s.date) { addTrust(p, -2); finish(s, c, '종료', '답하지 않아 선수가 의뢰를 거둬들였습니다.'); }
      continue;
    }
    // 해외 계약이 끝난 선수는 복귀든 다른 해외 구단이든 길을 찾아야 한다
    // 해외로 바로 나간 젊은 선수는 해외에서 다음 팀을 먼저 찾는다
    if (!c && pioneer(p) && ageOf(s, p) <= 26 && p.trip!.end && diffDays(p.trip!.end, s.date) < HOME.seek) continue;
    if (!c) { c = make(s, p, '계약 만료 대기', `해외 계약이 끝났습니다. ${TRIPS[tripOf(s, p)!.k].rule}`, '해외 계약 종료'); out.push(`국내 복귀 절차: ${p.name}`); }
    const r = homeRule(s, p)!, n = activeNeg(s, p.id), st = homeStage(s, c);
    if (st === '원소속 협상') {
      if (n?.offers.some((o) => o.teamId === r.holder)) c.offer = true;
      else if (c.offer) {
        c.fail = s.date; delete c.offer; log(s, c, `${josa(teamName(r.holder), '과/와')}의 협상이 결렬됐습니다.`);
        addNews(s, '계약', `${p.name}, ${teamName(r.holder)} 복귀 협상 결렬`, `조건 차이를 좁히지 못했다. 보류권이 풀리지 않는 한 다른 국내 구단과는 계약할 수 없다.`, { playerId: p.id, teamId: r.holder!, mine: true, ev: 'negotiation_failed' });
        out.push(`복귀 협상 결렬: ${p.name}`);
      } else if (!n?.no?.includes(r.holder!)) hear(s, p, c, r.holder!);
    }
    const k = n?.offers.filter((o) => !leagueOf(o.teamId)).length ?? 0;
    if (st === '구단 협상' && !r.picked && k >= 2 && !c.race) {
      c.race = true; log(s, c, `국내 구단 ${k}곳이 영입 경쟁에 나섰습니다.`);
      addNews(s, '계약', `${p.name} 복귀 경쟁, 국내 구단 ${k}곳 참전`, `${josa(n!.offers.filter((o) => !leagueOf(o.teamId)).map((o) => teamName(o.teamId)).join(', '), '이/가')} 해외에서 돌아오는 ${josa(p.name, '을/를')} 잡으려고 나섰다.`, { playerId: p.id, mine: true, ev: 'fa_introduction' });
    }
    if (c.seen !== homeStage(s, c)) {
      const now = homeStage(s, c); if (c.seen && now !== '협상 결렬') { log(s, c, `${now} 단계로 넘어갔습니다. ${homeNote(s, c)}.`); if (homeMine(s, c)) out.push(`${now}: ${p.name}`); }
      c.seen = now;
    }
    if (st === '드래프트 신청' && md === APPLY[0] && draftReady(s, p)) { log(s, c, '신인 드래프트 참가 신청이 시작됐습니다. 8월 14일까지입니다.'); out.push(`드래프트 참가 신청 시작: ${p.name}`); }
  }
  for (const c of s.homes ?? []) if (!c.end && s.players[c.pid]?.agencyId !== 'me') finish(s, c, '종료', '선수가 회사를 떠나 업무를 끝냈습니다.');
  others(s, md);
  return out;
}
/** 다른 에이전시 선수의 복귀 절차 */
function others(s: GameState, md: string) {
  if (md === APPLY[0]) for (const p of Object.values(s.players)) if (p.agencyId !== 'me' && ageOf(s, p) <= 32 && draftReady(s, p)) p.retry = s.year;
  if (md === '08-15') {
    const l = Object.values(s.players).filter((p) => p.agencyId !== 'me' && p.trip && !p.trip.back && p.status === '무소속' && p.retry === s.year).sort((a, b) => b.ovr - a.ovr);
    if (l.length) addNews(s, '드래프트', `해외파 ${l.length}명, 신인 드래프트 참가 신청`, `${l.slice(0, 6).map((p) => `${p.name}(${lastClub(p)})`).join(', ')}${l.length > 6 ? ' 등' : ''} 해외파 선수가 9월 13일 드래프트에 나간다.`, { ev: 'rookie_signing' });
  }
  // 개막이 다가와도 원소속 구단과 계약하지 못한 선수는 보류권이 풀린다
  if (md === '02-01') for (const p of Object.values(s.players)) if (p.agencyId !== 'me' && p.status === '무소속' && p.trip?.k === 'posting' && !p.trip.back && !p.trip.free && homeRule(s, p)?.status !== '복귀 유예기간') p.trip.free = true;
}
/** 복귀 업무를 맡고 있거나 해외에서 뛰는 우리 선수 */
export const homeMen = (s: GameState) => clients(s).filter((p) => p.nationality === '대한민국' && !isNative(p) && !!homeRule(s, p)).sort((a, b) => Number(!!homeOf(s, b.id)) - Number(!!homeOf(s, a.id)) || b.ovr - a.ovr);
