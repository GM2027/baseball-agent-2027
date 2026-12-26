/** 다른 에이전시의 인수와 창립 기념일. 인수는 실사와 최종 승인을 거치고, 선수마다 동의해야 우리 소속이 된다 */
import type { Anniv, GameState, Player, RivalAgency } from './types';
import { branchLv, landOf, type Seat, seatOf, seatRoom } from './branch';
import { BRANCHES } from './data/config';
import { canPay, feeOf, post } from './finance';
import { bestPerson, recordClient } from './legacy';
import type { Result } from './recruiting';
import { note } from './report';
import { startRelation } from './relations';
import { storyClient } from './story';
import { agencyDemand } from './value';
import { addNews, addReputation, addTrust, clamp, clients, hash01, josa, tidy, won } from './util';

const no = (msg: string): Result => ({ ok: false, msg });
/** 이보다 이름난 회사는 팔지 않고, 국내 회사가 이보다 적으면 더 사들일 수 없다 */
export const MERGE = { grade: 3, rep: 45, gap: 5, least: 22, ap: 2 };

export interface MergeView { men: { p: Player; yes: boolean }[]; value: number; cash: number; debt: number; gross: number; net: number }
const members = (s: GameState, r: RivalAgency) => Object.values(s.players).filter((p) => p.agencyId === r.id && p.status !== '은퇴').sort((a, b) => b.ovr - a.ovr);
/** 새 회사를 받아들일 가능성: 우리 명성, 선수가 바라는 회사 수준, 지금 회사와의 정 */
const consent = (s: GameState, r: RivalAgency, p: Player) => clamp(0.55 + (s.agency.reputation - r.reputation) / 110 - Math.max(0, agencyDemand(p) - s.agency.reputation) / 60 - (p.trust - 55) / 250 + (p.personality === '의리' ? -0.15 : p.personality === '야심' ? 0.08 : 0), 0.08, 0.94);
/** 지사가 없는 나라의 현지 선수는 맡을 수 없어 함께 오지 않는다 */
const canHold = (s: GameState, p: Player) => { const k = landOf(p); return !k || branchLv(s, k) > 0; };
export function mergeView(s: GameState, r: RivalAgency): MergeView {
  const men = members(s, r).map((p) => ({ p, yes: canHold(s, p) && hash01(`${p.id}${r.id}${s.year}merge`) < consent(s, r, p) }));
  const fees = men.reduce((n, { p }) => n + (p.contract && p.agent ? feeOf(p.contract.salary, p.agent.fee) : 0), 0);
  const value = tidy(5000 + r.reputation * 260 + fees * 3 + men.reduce((n, { p }) => n + Math.max(0, p.ovr - 60) * 150, 0)), cash = Math.round(r.cash * 0.12), debt = tidy((r.trouble ?? 0) * 1500 + Math.max(0, 30 - r.reputation) * 60);
  return { men, value, cash, debt, gross: value, net: value + debt - cash };
}
export const looked = (s: GameState, r: RivalAgency) => !!s.done[`dd:${r.id}:${s.year}`];
export function mergeBlock(s: GameState, r: RivalAgency): string | null {
  if (s.legacy.grade < MERGE.grade) return '중견 에이전시부터 인수할 수 있습니다';
  if (s.done[`merge:${s.year}`]) return '인수는 한 해에 한 번만 할 수 있습니다';
  if (r.reputation >= MERGE.rep || r.reputation > s.agency.reputation - MERGE.gap) return '우리보다 규모가 작은 회사만 인수할 수 있습니다';
  return s.rivals.length <= MERGE.least ? '남은 회사가 적어 업계가 인수를 승인하지 않습니다' : null;
}
/** 1단계: 활동력을 들여 재정과 선수의 뜻을 확인한다 */
export function lookInto(s: GameState, id: string): Result {
  const r = s.rivals.find((x) => x.id === id), why = r ? mergeBlock(s, r) : '회사를 찾을 수 없습니다.';
  if (!r || why) return no(why!);
  if (looked(s, r)) return no('이미 실사를 마쳤습니다.');
  if (s.agency.ap < MERGE.ap) return no('활동력이 부족합니다.');
  s.agency.ap -= MERGE.ap; s.done[`dd:${id}:${s.year}`] = true;
  return { ok: true, msg: `${r.name}의 재정과 선수들의 뜻을 확인했습니다.` };
}
/** 2단계: 최종 승인. 대금, 부채, 남은 자금을 한 번씩만 정산한다 */
export function takeOver(s: GameState, id: string): Result {
  const r = s.rivals.find((x) => x.id === id), why = r ? mergeBlock(s, r) : '회사를 찾을 수 없습니다.';
  if (!r || why) return no(why!);
  if (!looked(s, r)) return no('먼저 실사를 하세요.');
  const v = mergeView(s, r), yes = v.men.filter((x) => x.yes);
  // 본사와 해외 지사는 정원을 따로 센다
  for (const at of new Set<Seat>(yes.map((x) => seatOf(s, x.p)))) {
    const n = yes.filter((x) => seatOf(s, x.p) === at).length, over = n - Math.max(0, seatRoom(s, at));
    if (over > 0) return no(at === 'home' ? `동의한 선수 ${n}명을 맡을 자리가 ${over}명 모자랍니다. 사무실을 먼저 넓히세요.` : `동의한 현지 선수 ${n}명을 맡을 ${BRANCHES[at].land} 지사의 자리가 ${over}명 모자랍니다. 지사를 먼저 넓히세요.`);
  }
  if (!canPay(s, v.value + v.debt)) return no(`자금이 ${won(v.value + v.debt - s.agency.cash)} 부족합니다.`);
  s.done[`merge:${s.year}`] = true;
  post(s, `merge:${id}`, '인수·합병', -v.value, `${r.name} 인수 대금`);
  if (v.debt) post(s, `merged:${id}`, '인수·합병', -v.debt, `${r.name} 부채 정리`);
  if (v.cash) post(s, `mergec:${id}`, '인수·합병', v.cash, `${r.name} 남은 자금`);
  s.rivals = s.rivals.filter((x) => x !== r);
  for (const p of Object.values(s.players)) {
    if (p.rivalBid?.agencyId === id) delete p.rivalBid;
    if (p.rel?.suitor?.agencyId === id) delete p.rel.suitor;
    if (p.rel?.raid?.agencyId === id) delete p.rel.raid;
  }
  for (const { p, yes: ok } of v.men) {
    delete p.rivalBid; delete p.promised;
    if (!ok) { p.agencyId = null; p.agent = null; delete p.joined; continue; }
    p.agencyId = 'me'; p.joined = s.date; p.scout = 100; p.trust = 48; p.lastMeeting = s.date; p.shortlist = false; delete p.tie; delete p.tieAt; delete p.recruitCooldown; delete p.refused;
    startRelation(s, p); storyClient(s, p); recordClient(s, p); note(s, 'joined', p, `${r.name} 인수`);
  }
  addReputation(s, 1 + r.reputation * 0.03);
  s.legacy.timeline.push({ date: s.date, text: `${r.name} 인수, 선수 ${yes.length}명 합류` });
  (s.merged ??= []).push({ d: s.date, name: r.name, n: yes.length, v: v.net });
  addNews(s, '업계', `${s.agency.name}, ${r.name} 인수`, `소속 선수 ${v.men.length}명 가운데 ${yes.length}명이 함께하기로 했고, ${v.men.length - yes.length}명은 새 에이전시를 찾는다.`, { mine: true });
  return { ok: true, msg: `${josa(r.name, '을/를')} 인수했습니다. 선수 ${yes.length}명이 합류했습니다.` };
}

/* ---------- 창립 기념일 ---------- */
export const ANNIV = [5, 10, 20, 30];
/** 창립일마다 확인해 5, 10, 20, 30주년을 기념한다 */
export function dailyAnniv(s: GameState) {
  if (s.date.slice(5) !== s.startDate.slice(5)) return;
  const y = s.year - Number(s.startDate.slice(0, 4));
  if (!ANNIV.includes(y) || s.annivs?.some((x) => x.y === y)) return;
  const L = s.legacy, best = bestPerson(s), a: Anniv = { y, d: s.date, people: L.people.length, pros: L.ids.debut.length, abroad: L.ids.abroad.length, total: L.feats.total, awards: L.feats.mvp + L.feats.roy + L.feats.titles + L.feats.best, rank: L.ranks.at(-1)?.domestic ?? 0, grade: L.grade, ...(best ? { best: { id: best.id, name: best.name } } : {}) };
  (s.annivs ??= []).push(a);
  L.timeline.push({ date: s.date, text: `창립 ${y}주년` });
  L.queue.push({ type: 'anniv', id: `${y}` });
  addReputation(s, 1); for (const p of clients(s)) addTrust(p, 1);
  addNews(s, '에이전시', `${s.agency.name}, 창립 ${y}주년`, `선수 ${a.people}명과 함께했고 ${a.pros}명이 프로에 입단했다. 누적 계약 총액은 ${won(a.total)}이다.${best ? ` ${josa(best.name, '이/가')} 회사를 대표하는 선수로 꼽혔다.` : ''}`, { mine: true });
}
