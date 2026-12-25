/**
 * FA 시장: 11월 8일 자격 공시 → 신청 → 11월 10일 승인 명단 → 11월 11일 개장 → 계약 또는 미계약.
 * 자격 연수는 value.ts, 등급과 보상은 trip.ts, 제안과 협상은 negotiation.ts가 맡고, 여기서는 시장의 진행과 구단의 판단을 다룬다.
 * 우리 선수의 신청, 전략, 계약은 모두 사용자가 눌러야 진행된다. 화면에는 숨은 성장 값을 쓰지 않는다.
 */
import type { FaDeal, FaEntry, FaMarket, GameState, NegotiationKind, Player } from './types';
import { TEAMS, teamName } from './data/teams';
import { leagueOf } from './data/overseas';
import { activeNeg, annual, BIG_FA, clubInterest, clubLimit, clubRank, depthOf, makeOffer, negoPower, softOdds, totalOf, type Terms } from './negotiation';
import { canSign, COMP, compOf, gradeOf, pay3, tripOf } from './trip';
import { estimate, faLeft, faYears, hurtDays, marketOvr, marketSalary } from './value';
import { addDays, addNews, ageOf, chance, clamp, clients, fmtShort, josa, nextId, pick, weekday, won } from './util';
import { canDeclareFa, declareFa, endCareer } from './offseason';
import { onRetire } from './legacy';
import type { Result } from './recruiting';

/** 밸런스 설정값: 승인 뒤 계약이 열리는 날, 보상 권리가 남는 해, 전략을 다시 제안하는 간격, 보관할 역대 계약 수 */
export const FA = { list: '11-08', approve: '11-10', open: '11-11', keep: 3, cool: 7, log: 40, eye: 46 };
const no = (msg: string): Result => ({ ok: false, msg });
const seasonOf = (s: GameState) => (s.date.slice(5) >= FA.list ? s.year : s.year - 1);

/** 지금 살펴보는 FA 시장. 다음 공시 전날까지 이어진다 */
export const faNow = (s: GameState): FaMarket | undefined => (s.fa && s.date < `${s.fa.y + 1}-${FA.list}` ? s.fa : undefined);
export const faEntry = (s: GameState, pid: string): FaEntry | undefined => faNow(s)?.list.find((e) => e.pid === pid);
/** 승인은 났지만 아직 시장이 열리지 않아 협상할 수 없는 기간 */
export const faWait = (s: GameState, p: Player) => !!p.fa && faNow(s)?.y === p.fa.y && s.date < `${p.fa.y}-${FA.open}` && !!faEntry(s, p.id);

const note = (s: GameState, e: FaEntry, t: string) => { e.log.unshift({ d: s.date, t }); if (e.log.length > 12) e.log.length = 12; };

/* ---------- 규정 ---------- */
/** 승인 인원에 따른 구단별 외부 FA 영입 한도. 원소속 선수와의 계약은 세지 않는다 */
export const faQuota = (n: number) => (n <= 10 ? 1 : n <= 20 ? 2 : n <= 30 ? 3 : 4);
export const faLimit = (s: GameState) => { const f = faNow(s); return faQuota(f?.n ?? f?.list.length ?? 0); };
export const faTaken = (s: GameState, teamId: string) => faNow(s)?.list.filter((e) => e.deal?.t === teamId && e.from !== teamId && !e.trip) ?? [];
export function quotaBlock(s: GameState, p: Player, teamId: string): string | null {
  if (!p.fa || p.fa.from === teamId || faNow(s)?.y !== p.fa.y) return null;
  const n = faLimit(s);
  return faTaken(s, teamId).length >= n ? `외부 FA 영입 한도 ${n}명을 모두 채움` : null;
}

/** FA를 신청한 선수의 등급, 직전 연봉, 원소속 구단을 적어 둔다. 소속팀을 떠나기 직전에 부른다 */
export function markFa(s: GameState, p: Player) {
  const from = p.teamId ?? undefined; if (!from) return;
  p.fa = { y: seasonOf(s), grade: gradeOf(s, p, from, pay3(s, p), p.hadFa), pay: p.contract?.salary ?? 0, from };
}
function entryOf(s: GameState, p: Player, st: FaEntry['st']): FaEntry {
  const t = tripOf(s, p), away = !p.fa && t?.k === 'fa', from = p.fa?.from ?? p.teamId ?? t?.from ?? p.formerTeam ?? null;
  const grade = p.fa?.grade ?? (away ? t!.grade : p.teamId ? gradeOf(s, p, p.teamId, pay3(s, p), p.hadFa) : undefined);
  return { pid: p.id, name: p.name, pos: p.pos, from, ...(grade ? { grade } : {}), pay: p.fa?.pay ?? (away ? t!.pay : undefined) ?? p.contract?.salary ?? 0, est: estimate(s, p), years: faYears(s, p), ...(p.hadFa ? { again: true as const } : {}), ...(away ? { trip: true as const } : {}), st, log: [] };
}
/** 시장이 열려 있는 동안 FA가 된 선수를 명단에 올린다 */
export function enroll(s: GameState, p: Player, st: FaEntry['st'] = '협상') {
  const f = faNow(s); if (!f) return;
  const old = f.list.find((e) => e.pid === p.id), e = entryOf(s, p, st);
  if (old) Object.assign(old, { ...e, log: old.log, ...(old.tag ? { tag: old.tag } : {}) }); else f.list.push(e);
}

/* ---------- 구단의 판단 ---------- */
export type ClubPlan = '우승 도전' | '전력 유지' | '재건';
export const clubPlan = (s: GameState, teamId: string): ClubPlan => { const r = clubRank(s, teamId); return r === null ? '전력 유지' : r <= 4 ? '우승 도전' : r >= 8 ? '재건' : '전력 유지'; };
/** FA에게만 더하는 평가: 부상 이력, 이미 데려온 같은 포지션, 보상 선수를 내줘야 하는 재건 구단의 부담 */
export function faEdge(s: GameState, p: Player, teamId: string): { v: number; text: string }[] {
  if (!p.fa || p.status !== '무소속') return [];
  const out: { v: number; text: string }[] = [], hurt = hurtDays(s, p), plan = clubPlan(s, teamId), arm = p.pos === 'SP' || p.pos === 'RP';
  if (hurt >= 40) out.push({ v: -Math.round(clamp(hurt / 22, 2, 9)), text: '부상 이력 우려' });
  const same = faNow(s)?.list.filter((e) => e.deal?.t === teamId && e.pos === p.pos && e.pid !== p.id).length ?? 0;
  if (same) out.push({ v: -same * (arm ? 5 : 14), text: `이미 ${p.pos} FA와 계약` });
  if (plan === '재건' && ageOf(s, p) >= 31) out.push({ v: -5, text: '젊은 선수 위주로 재건 중' });
  if (plan === '재건' && p.fa.from !== teamId && p.fa.grade !== 'C') out.push({ v: -4, text: '유망주를 보상 선수로 내줄 부담' });
  return out;
}
export interface FaClub { id: string; v: number; why: string[]; block: string | null }
/** 구단마다 이 선수를 얼마나 원하는지와 그 까닭 */
export function faClubs(s: GameState, p: Player): FaClub[] {
  const market = marketSalary(s, p), entry = faEntry(s, p.id);
  return TEAMS.map((t) => {
    const comp = compOf(s, p, t.id), edge = faEdge(s, p, t.id), limit = clubLimit(s, p, t.id), d = depthOf(s, p, t.id), v = marketOvr(p), why: string[] = [];
    const own = (p.fa?.from ?? p.formerTeam) === t.id, short = market > 8000 && limit < market * 0.55 && !own;
    if (own) why.push('원소속 구단'); if (v >= d.starter) why.push(`${p.pos} 주전감`); else if (v <= d.depth) why.push(`${p.pos} 자원이 충분`);
    why.push(clubPlan(s, t.id)); if (short) why.push('샐러리캡 여유 부족');
    if (comp && comp !== 'C') why.push(`${comp}등급 보상 부담`);
    why.push(...edge.map((x) => x.text));
    const barred = !canSign(s, p, t.id) ? quotaBlock(s, p, t.id) ?? '계약 자격 없음' : entry?.no?.includes(t.id) ? '영입 철회' : short ? '샐러리캡 여유 부족' : null;
    return { id: t.id, v: Math.round(clamp(clubInterest(s, p, t.id) - (comp ? COMP[comp].cool : 0), 0, 98)), why: [...new Set(why)], block: barred };
  }).sort((a, b) => Number(!!a.block) - Number(!!b.block) || b.v - a.v);
}
const watching = (s: GameState, p: Player) => faClubs(s, p).filter((x) => !x.block && x.v >= FA.eye).slice(0, 5).map((x) => x.id);
const live = (s: GameState, e: FaEntry) => { const p = s.players[e.pid]; return p && p.status === '무소속' && (e.st === '협상' || e.st === '미계약') ? p : null; };
/** 실제 상태를 반영한 진행 상황 */
export function faState(s: GameState, e: FaEntry): string {
  if (e.st !== '협상' && e.st !== '미계약') return e.st;
  const p = s.players[e.pid]; if (!p || p.status === '은퇴') return '은퇴';
  if (faNow(s) && s.date < `${s.fa!.y}-${FA.open}`) return '승인, 개장 대기';
  const n = p.agencyId === 'me' ? activeNeg(s, p.id)?.offers.length ?? 0 : 0;
  return n ? `제안 ${n}건` : e.st === '미계약' ? '미계약' : (e.eye?.length ?? 0) >= 3 ? '영입 경쟁' : e.eye?.length ? '협상 중' : '관심 구단 없음';
}

/* ---------- 일정 ---------- */
/** 11월 8일: 자격 선수 공시. 다른 회사 선수는 신청 여부를 정하고, 우리 선수는 사용자에게 묻는다 */
export function listFa(s: GameState) {
  for (const p of Object.values(s.players)) if (p.fa && p.fa.y <= s.year - FA.keep) { delete p.fa; if (p.agencyId === 'me' && p.status === '무소속') addNews(s, '계약', `${p.name}, 보상 없이 계약 가능`, `FA 시장에 나온 지 ${FA.keep}년이 지나 어느 구단이든 보상 없이 계약할 수 있다.`, { playerId: p.id }); }
  const f: FaMarket = (s.fa = { y: s.year, list: [] }), mine: string[] = [];
  for (const p of Object.values(s.players)) if (p.status === '무소속' && p.faMarket && p.nationality === '대한민국' && (p.fa?.y === s.year || tripOf(s, p)?.k === 'fa')) f.list.push(entryOf(s, p, '신청'));
  for (const p of Object.values(s.players)) {
    if (!canDeclareFa(s, p)) continue;
    const e = entryOf(s, p, '공시'); f.list.push(e);
    if (p.agencyId === 'me') {
      mine.push(p.name);
      if (s.done[askKey(s, p)]) { delete s.done[askKey(s, p)]; e.st = '신청'; note(s, e, 'FA 권리 행사를 신청'); continue; }
      s.inbox.unshift({
        id: nextId(s, 'i'), type: 'faDeclare', blocking: true, date: s.date, playerId: p.id, title: `${p.name}, FA 자격 취득`,
        body: `${e.grade}등급 FA 자격을 얻었습니다. ${e.grade === 'C' ? `다른 구단은 직전 연봉의 ${COMP.C.cash * 100}%만 보상하면 데려갈 수 있습니다.` : `다른 구단은 보호 선수 ${COMP[e.grade!].keep}명 밖의 1명과 직전 연봉의 ${COMP[e.grade!].with * 100}%, 또는 직전 연봉의 ${COMP[e.grade!].cash * 100}%를 보상해야 합니다.`} 신청하면 11월 10일에 승인되고 11월 11일부터 모든 구단과 협상합니다. 신청하지 않으면 12월에 원소속구단과 연봉 협상을 합니다.`,
        options: [{ id: 'declare', label: 'FA 신청', primary: true }, { id: 'stay', label: '신청하지 않음' }],
      });
    } else if (p.ovr >= 62 || chance(s, 0.35)) { e.st = '신청'; note(s, e, 'FA 권리 행사를 신청'); } else { e.st = '포기'; note(s, e, 'FA 권리를 행사하지 않고 잔류'); }
  }
  const n = (g: string) => f.list.filter((e) => e.grade === g).length;
  if (f.list.length) addNews(s, '리그', `FA 자격 선수 ${f.list.length}명 공시`, `A등급 ${n('A')}명, B등급 ${n('B')}명, C등급 ${n('C')}명이다. 신청한 선수는 11월 10일에 승인 명단으로 발표된다.${mine.length ? ` 우리 회사에서는 ${josa(mine.join(', '), '이/가')} 자격을 얻었다.` : ''}`, { ev: 'fa_introduction' });
}
/* ---------- 선수 화면의 FA 신청 ---------- */
const askKey = (s: GameState, p: Player) => `faAsk:${p.id}:${s.year}`;
/** 지금 FA를 신청할 수 없는 이유. 신청할 수 있으면 null */
export function faBlock(s: GameState, p: Player): string | null {
  if (p.agencyId !== 'me') return '소속 선수만 가능';
  if (p.status !== '프로' || p.nationality !== '대한민국' || !p.contract) return '국내 구단 소속 선수만 가능';
  const left = faLeft(p), end = p.contract.endYear;
  if (left) return `1군 ${left}시즌 더 필요`;
  if (p.nextContract) return '다음 시즌 계약을 이미 체결함';
  if (end > s.year) return `계약이 끝나는 ${end}년에 가능`;
  if (end < s.year) return '올해 구단 계약부터 필요';
  return s.date.slice(5) >= FA.approve ? '올해 신청 기간이 끝남' : null;
}
/** 신청서를 냈는지. 11월 8일 공시 전에 낸 신청도 포함한다 */
export const faAsked = (s: GameState, p: Player) => { const e = faEntry(s, p.id); return e && s.fa!.y === s.year ? e.st === '신청' : !!s.done[askKey(s, p)]; };
/** 신청하거나 취소한다. 공시 전에 내면 11월 8일에 접수되고, 승인 전날까지 바꿀 수 있다 */
export function applyFa(s: GameState, pid: string, yes: boolean): { ok: boolean; msg: string } {
  const p = s.players[pid], why = p ? faBlock(s, p) : '선수를 찾을 수 없음';
  if (why) return { ok: false, msg: `지금은 FA를 신청할 수 없습니다. (${why})` };
  if (faAsked(s, p) === yes) return { ok: false, msg: yes ? '이미 신청했습니다.' : '신청한 내용이 없습니다.' };
  if (s.fa?.y === s.year && faEntry(s, pid)) { answerFa(s, p, yes); s.inbox = s.inbox.filter((i) => !(i.type === 'faDeclare' && i.playerId === pid)); }
  else if (yes) s.done[askKey(s, p)] = true; else delete s.done[askKey(s, p)];
  return { ok: true, msg: yes ? `${p.name}의 FA 신청서를 냈습니다. 11월 10일에 승인되고 11월 11일부터 협상합니다.` : `${p.name}의 FA 신청을 취소했습니다.` };
}
export function answerFa(s: GameState, p: Player, yes: boolean) { const e = faEntry(s, p.id); if (e) { e.st = yes ? '신청' : '포기'; note(s, e, yes ? 'FA 권리 행사를 신청' : 'FA 권리를 행사하지 않고 잔류'); } return !!e; }

/** 11월 10일: 승인 명단. 이때부터 소속 구단이 없는 신분이 된다 */
export function approveFa(s: GameState) {
  const f = faNow(s); if (!f || f.n !== undefined || f.y !== s.year) return;
  for (const e of f.list) {
    const p = s.players[e.pid];
    if (e.st === '신청' && p && p.status === '프로') { if (canDeclareFa(s, p)) declareFa(s, p); else e.st = '포기'; }
    if (e.st === '공시') e.st = '포기';
    if ((e.st === '신청' || e.st === '협상') && p?.status === '무소속') { e.st = '협상'; e.est = estimate(s, p); note(s, e, 'FA 승인'); }
  }
  const ok = f.list.filter((e) => e.st === '협상'); f.n = ok.filter((e) => !e.trip).length;
  const top = [...ok].sort((a, b) => b.est - a.est), hot = top.filter((e) => e.est >= 400000).slice(0, 3); for (const e of hot) e.tag = '최대어';
  // 몸값과 보상 부담에 견줘 실력이 좋은 선수
  const cheap = (e: FaEntry) => { const p = s.players[e.pid]; return marketOvr(p) - ({ A: 5, B: 2.5, C: 0 }[e.grade ?? 'C']) - e.est / e.years / 4000; };
  for (const e of ok.filter((x) => !x.tag && ageOf(s, s.players[x.pid]) <= 35).sort((a, b) => cheap(b) - cheap(a)).slice(0, 3)) e.tag = '가성비';
  if (!ok.length) { addNews(s, '리그', 'FA 신청 선수 없음', '올해는 시장에 나온 선수가 없다.'); return; }
  addNews(s, '리그', `FA 승인 선수 ${ok.length}명 발표`, `${top.slice(0, 8).map((e) => e.name).join(', ')} 등이 시장에 나온다. 구단마다 다른 팀 FA를 ${faQuota(f.n)}명까지 데려올 수 있고, 계약은 11월 11일부터 가능하다.`, { ev: 'fa_introduction' });
  if (hot.length) addNews(s, '리그', `올겨울 FA 최대어는 ${hot[0].name}`, `${teamName(hot[0].from)}에서 나온 ${hot[0].pos}. 예상 규모는 ${won(hot[0].est)} 안팎이다.${hot.length > 1 ? ` ${hot.slice(1).map((e) => e.name).join(', ')}도 큰 계약이 기대된다.` : ''}`, { playerId: hot[0].pid, ev: 'press_conference' });
}
/** 11월 11일: 개장 */
export function openFa(s: GameState): boolean {
  const f = faNow(s); if (!f || f.y !== s.year || f.told) return false;
  f.told = true; lookFa(s);
  const n = f.list.filter((e) => live(s, e)).length;
  if (n) addNews(s, '리그', 'FA 시장 개장', `선수 ${n}명이 모든 구단과 협상을 시작했다. 관심이 가장 많은 선수는 ${[...f.list].sort((a, b) => (b.eye?.length ?? 0) - (a.eye?.length ?? 0) || b.est - a.est)[0].name}이다.`, { ev: 'phone_negotiation' });
  return n > 0;
}
/** 관심 구단을 새로 살핀다 */
export function lookFa(s: GameState) { for (const e of faNow(s)?.list ?? []) { const p = live(s, e); if (p) e.eye = watching(s, p); else delete e.eye; } }

/** 매주 월요일: 관심 구단 갱신, 영입 경쟁 소식, 구단의 철수 */
function weekFa(s: GameState, f: FaMarket) {
  lookFa(s);
  if (s.date > `${f.y + 1}-01-31`) return;
  const l = f.list.filter((e) => e.st === '협상' && live(s, e)).sort((a, b) => b.est - a.est);
  const hot = l.find((e) => !e.hot && (e.eye?.length ?? 0) >= 3);
  if (hot) { hot.hot = true; note(s, hot, `구단 ${hot.eye!.length}곳이 영입 경쟁`); addNews(s, '계약', `${hot.name} 영입전, 구단 ${hot.eye!.length}곳 경쟁`, `${hot.eye!.map((t) => teamName(t)).join(', ')} 등이 관심을 보인다. 예상 규모는 ${won(hot.est)} 안팎이다.`, { playerId: hot.pid, ev: 'phone_negotiation' }); }
  for (const e of l) {
    const p = s.players[e.pid];
    if (p.agencyId === 'me' || (e.eye?.length ?? 0) < 2 || (e.no?.length ?? 0) >= 3 || !chance(s, 0.12)) continue;
    const t = pick(s, e.eye!.slice(1)); (e.no ??= []).push(t); e.eye = e.eye!.filter((x) => x !== t);
    const own = e.from === t; note(s, e, `${teamName(t)}, ${own ? '재계약 협상 결렬' : '영입 철회'}`);
    if (e.est >= 200000) addNews(s, '계약', own ? `${teamName(t)}, ${josa(e.name, '과/와')} 협상 결렬` : `${teamName(t)}, ${e.name} 영입전에서 철수`, own ? '원소속 구단과 금액 차이를 좁히지 못했다. 다른 구단으로 옮길 가능성이 커졌다.' : '요구 조건이 예산을 넘는다고 판단했다. 남은 구단끼리 경쟁을 이어간다.', { playerId: e.pid, teamId: t, ev: 'negotiation_failed' });
  }
}
/** 매일: 시장의 단계를 진행한다. 우리 선수의 계약은 맺지 않는다. 진행을 멈출 날이면 까닭을 돌려준다 */
export function faDay(s: GameState): string | null {
  const f = faNow(s); if (!f) return null;
  const md = s.date.slice(5);
  if (f.told && weekday(s.date) === 1) weekFa(s, f);
  if (md === '02-01') {
    const left = f.list.filter((e) => e.st === '협상' && live(s, e)); for (const e of left) { e.st = '미계약'; note(s, e, '계약하지 못한 채 스프링캠프 시작'); }
    const top = left.filter((e) => s.players[e.pid].agencyId !== 'me').sort((a, b) => b.est - a.est)[0];
    if (top) addNews(s, '리그', `FA ${left.length}명, 팀 없이 스프링캠프 맞아`, `${top.name} 등이 아직 계약하지 못했다. 보상 권리는 ${FA.keep}년 동안 남고, 구단들의 예산이 줄어 단기 계약이 늘어날 전망이다.`, { playerId: top.pid, ev: 'negotiation_failed' });
  }
  if (md === '02-15') for (const e of f.list) {
    const p = live(s, e); if (!p || p.agencyId === 'me' || ageOf(s, p) < 36 || !chance(s, 0.4)) continue;
    addNews(s, '선수', `FA ${p.name}, 현역 은퇴`, `${ageOf(s, p)}세. 새 팀을 찾지 못해 유니폼을 벗기로 했다.`, { playerId: p.id, ev: 'retirement_ceremony' });
    if (p.service >= 7 && p.fame >= 45) onRetire(s, p, false);
    endCareer(p); e.st = '은퇴'; note(s, e, '현역 은퇴');
  }
  return md === FA.open && f.y === s.year && openFa(s) ? 'FA 시장이 열렸습니다' : null;
}

/* ---------- 계약 뒤 ---------- */
const keepLog = (s: GameState) => { const l = (s.faLog ??= []).sort((a, b) => b.total - a.total), top = new Set(l.slice(0, FA.log)); let own = 0; s.faLog = l.filter((x) => top.has(x) || (x.by === 'me' && ++own <= FA.log)); };
export const faRecord = (s: GameState) => Math.max(0, ...(s.faLog ?? []).map((x) => x.total));
/** 계약이 맺어질 때 한 번. 명단을 고치고 역대 계약에 남긴 뒤 보상 권리를 지운다 */
export function faSigned(s: GameState, p: Player, kind: NegotiationKind, teamId: string, t: Terms) {
  const e = faEntry(s, p.id), L = leagueOf(teamId), total = totalOf(t), from = p.fa?.from ?? p.formerTeam ?? e?.from ?? null;
  if (e && p.status === '무소속') {
    e.st = L ? '해외' : '계약'; e.deal = { t: teamId, y: t.years, bonus: t.bonus, salary: t.salary, inc: t.incentive + (t.perf ?? 0), total, d: s.date }; if (p.agencyId) e.by = p.agencyId; delete e.eye;
    note(s, e, `${josa(teamName(teamId), '과/와')} ${t.years}년 ${won(total)}에 계약`);
  }
  if (kind === 'FA' && !L) {
    const was = faRecord(s), grade = p.fa?.grade ?? e?.grade, row: FaDeal = { pid: p.id, name: p.name, pos: p.pos, from, t: teamId, d: s.date, years: t.years, bonus: t.bonus, salary: t.salary, total, ...(grade ? { grade } : {}), ...(p.agencyId ? { by: p.agencyId } : {}) };
    (s.faLog ??= []).push(row); keepLog(s);
    if (was && total > was && total >= BIG_FA) addNews(s, '리그', `역대 최대 FA 계약, ${p.name} ${won(total)}`, `종전 기록은 ${won(was)}이었다. 계약금 ${won(t.bonus)}, 연봉 ${won(t.salary)}, ${t.years}년 계약이다.`, { playerId: p.id, teamId, ev: 'mega_deal' });
  }
  if (kind === 'FA') { if (p.fa && !p.faN) p.faG = p.fa.grade; p.faN = (p.faN ?? (p.hadFa ? 1 : 0)) + 1; }
}
/** 관심을 드러내지 않던 구단이 데려간 계약인지 */
export const faShock = (s: GameState, pid: string, teamId: string) => { const e = faEntry(s, pid); return !!e?.eye?.length && !e.eye.includes(teamId) && e.from !== teamId; };

/** 우리 선수의 협상에서 나온 큰 소식. 선수마다 한 번씩만 알린다 */
export function faOffers(s: GameState) {
  for (const p of clients(s)) {
    const e = faEntry(s, p.id), n = e && activeNeg(s, p.id); if (!e || !n || n.kind !== 'FA') continue;
    const home = n.offers.filter((o) => !leagueOf(o.teamId)), best = home.sort((a, b) => totalOf(b) - totalOf(a))[0], bar = Math.max(BIG_FA, faRecord(s) * 0.95);
    if (best && !e.huge && totalOf(best) >= bar) { e.huge = true; addNews(s, '계약', `${teamName(best.teamId)}, ${p.name}에게 역대급 제안`, `${best.years}년 총액 ${won(totalOf(best))}. 아직 계약한 것은 아니며 선수 측이 검토하고 있다.`, { playerId: p.id, teamId: best.teamId, ev: 'mega_deal' }); }
    if (!e.hot && home.length >= 3) { e.hot = true; addNews(s, '계약', `${p.name} 영입전, 구단 ${home.length}곳이 제안`, `${home.map((o) => teamName(o.teamId)).join(', ')}의 제안이 들어왔다.`, { playerId: p.id, ev: 'phone_negotiation' }); }
  }
}

/* ---------- 미계약 선수의 새 전략 ---------- */
export type Strat = 'cut' | 'short' | 'home';
export const STRATS: Record<Strat, { label: string; hint: string }> = {
  cut: { label: '요구 금액 조정', hint: '선수와 상의해 희망 금액을 8% 낮춥니다' },
  short: { label: '단기 계약 전략', hint: '1~2년 계약으로 가치를 다시 증명합니다. 구단의 부담이 줄어 관심이 커집니다' },
  home: { label: '원소속 구단과 재협상', hint: '보상이 필요 없는 원소속 구단에 다시 대화를 요청합니다' },
};
export function stratBlock(s: GameState, p: Player, k: Strat): string | null {
  const e = faEntry(s, p.id), n = activeNeg(s, p.id), md = s.date.slice(5);
  if (p.agencyId !== 'me' || !e || !live(s, e)) return '계약하지 않은 소속 FA만 가능';
  if (md >= FA.list && md < '12-01') return '12월 1일부터 가능';
  if (!n || n.kind !== 'FA') return '진행 중인 협상이 없음';
  if (k === 'short' && e.short) return '이미 단기 계약으로 전환함';
  if (k === 'home' && (!e.from || !canSign(s, p, e.from))) return '원소속 구단과 계약할 수 없음';
  if (k === 'home' && n.offers.some((o) => o.teamId === e.from)) return '이미 제안을 받음';
  return e.cool && addDays(e.cool, FA.cool) > s.date ? `${fmtShort(addDays(e.cool, FA.cool))}부터 가능` : s.agency.ap < 1 ? '활동력 부족' : null;
}
/** 전략을 바꿔 보자고 제안한다. 활동력 1. 계약은 체결되지 않는다 */
export function strategy(s: GameState, pid: string, k: Strat): Result {
  const p = s.players[pid], b = p ? stratBlock(s, p, k) : '선수를 찾을 수 없습니다.'; if (b) return no(b);
  const e = faEntry(s, pid)!, n = activeNeg(s, pid)!; s.agency.ap--; e.cool = s.date;
  const done = (ok: boolean, msg: string): Result => { note(s, e, msg); n.log.unshift({ date: s.date, text: msg }); return { ok, msg }; };
  if (k === 'home') {
    const t = e.from!, o = makeOffer(s, p, 'FA', t, negoPower(s));
    if (!o || !chance(s, clamp(0.3 + o.interest / 160, 0.3, 0.85))) return done(false, `${josa(teamName(t), '은/는')} 지금은 다시 협상할 뜻이 없다고 답했습니다.`);
    n.no = n.no?.filter((x) => x !== t); n.offers.push(o);
    return done(true, `${josa(teamName(t), '이/가')} 협상에 다시 나섰습니다. ${o.years}년, 연평균 ${won(annual(o))}을 제안했습니다.`);
  }
  if (!chance(s, clamp(softOdds(p) + (k === 'short' ? 0.1 : 0), 0.1, 0.95))) return done(false, `${josa(p.name, '은/는')} ${k === 'cut' ? '요구 금액을 낮추고' : '단기 계약을 받아들이고'} 싶지 않다고 합니다.`);
  if (k === 'cut') { n.want = Math.round(n.want * 0.92); n.floor = Math.round(n.floor * 0.92); return done(true, `${josa(p.name, '이/가')} 희망 금액을 연평균 ${won(n.want)}으로 낮췄습니다.`); }
  e.short = true; n.wantYears = 1;
  return done(true, `${josa(p.name, '이/가')} 단기 계약으로 가치를 다시 증명하기로 했습니다. 구단들이 새 조건으로 검토합니다.`);
}

/** 이전 저장: 이미 시장에 나와 있는 선수와 지금의 큰 FA 계약으로 명단과 기록을 만든다 */
export function ensureFa(s: GameState) {
  if (!s.faLog) {
    s.faLog = [];
    for (const p of Object.values(s.players)) { const c = p.contract; if (c?.type === 'FA' && p.teamId && p.nationality === '대한민국') { const years = c.endYear - c.startYear + 1; s.faLog.push({ pid: p.id, name: p.name, pos: p.pos, from: null, t: c.teamId, d: c.signedOn, years, bonus: c.bonus, salary: c.salary, total: (c.salary + c.incentive + (c.perf ?? 0)) * years + c.bonus }); } }
    s.faLog = s.faLog.sort((a, b) => b.total - a.total).slice(0, 15);
  }
  if (s.fa) return;
  const y = seasonOf(s), l = Object.values(s.players).filter((p) => p.status === '무소속' && p.faMarket && p.nationality === '대한민국'); if (!l.length) return;
  s.fa = { y, list: [], told: true };
  for (const p of l) {
    const pay = [...p.career].reverse().find((c) => c.teamId)?.salary ?? 0;
    if (!p.fa && !tripOf(s, p) && p.formerTeam && p.releasedYear === y) p.fa = { y, from: p.formerTeam, pay, grade: gradeOf(s, p, p.formerTeam, pay3(s, p), p.hadFa) };
    if (p.fa || tripOf(s, p)?.k === 'fa') s.fa.list.push(entryOf(s, p, s.date.slice(5) >= '02-01' && s.date.slice(5) < FA.list ? '미계약' : '협상'));
  }
  s.fa.n = s.fa.list.filter((e) => !e.trip).length; lookFa(s);
}
/** 자격까지 남은 시즌. 화면 안내용 */
export const faSoon = (s: GameState) => clients(s).filter((p) => p.status === '프로' && p.nationality === '대한민국' && faLeft(p) <= 1 && !p.nextContract && !!p.contract && p.contract.endYear <= s.year + 1);
