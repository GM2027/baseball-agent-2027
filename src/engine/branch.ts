/**
 * 해외 지사. 프리미엄 사옥에 입주하고 글로벌 에이전시까지 성장하면 미국, 일본, 대만에 지사를 열어 현지 선수를 영입할 수 있다.
 * 지사마다 정원이 따로 있어 본사(한국 선수)의 정원을 쓰지 않는다. 한국 선수는 해외에서 뛰어도 본사가 맡는다.
 */
import type { GameState, Player } from './types';
import { BRANCH_GRADE as TOP, BRANCHES, HQ, OFFICES } from './data/config';
import { OPEN, type OpenId } from './data/overseas';
import { branchCost, canPay, post } from './finance';
import { fillNatives } from './foreign';
import { assignFaces } from './faces';
import { checkLegacy, GRADES } from './legacy';
import type { Result } from './recruiting';
import { addNews, clients, diffDays, nextId, won } from './util';

const no = (msg: string): Result => ({ ok: false, msg });
/** 글로벌 에이전시에 한 번 오르면 나중에 단계가 내려가도 해외 사업은 막히지 않는다 */
export const branchNeeds = (s: GameState) => [
  { name: `${OFFICES[HQ].name} 입주`, ok: s.agency.office >= HQ, now: `지금은 ${OFFICES[s.agency.office].name}` },
  { name: `${GRADES[TOP].name}로 성장`, ok: Math.max(s.legacy.grade, s.legacy.top ?? 0) >= TOP, now: `지금은 ${GRADES[s.legacy.grade].name}` },
];
export const branchReady = (s: GameState) => branchNeeds(s).every((x) => x.ok);
export type Seat = 'home' | OpenId;
const LAND: Record<string, OpenId> = { 미국: 'AMB', 일본: 'JPL', 대만: 'TWL' };
/** 이 선수의 나라를 맡는 지사. 한국 선수와 지금 열지 않는 나라의 선수는 null */
export const landOf = (p: Pick<Player, 'nationality'>): OpenId | null => LAND[p.nationality] ?? null;
export const branchLv = (s: GameState, k: OpenId) => s.agency.branch?.[k]?.lv ?? 0;
export const hasBranch = (s: GameState) => OPEN.some((k) => branchLv(s, k) > 0);
/** 선수를 맡는 곳. 지사가 없는 나라의 선수를 이미 맡고 있으면 본사 정원에 넣는다 */
export const seatOf = (s: GameState, p: Player): Seat => { const k = landOf(p); return k && branchLv(s, k) ? k : 'home'; };
export const seated = (s: GameState, at: Seat) => clients(s).filter((p) => seatOf(s, p) === at);
export const seatMax = (s: GameState, at: Seat): number => (at === 'home' ? OFFICES[s.agency.office].clients : branchLv(s, at) ? BRANCHES[at].lv[branchLv(s, at) - 1].clients : 0);
export const seatRoom = (s: GameState, at: Seat) => seatMax(s, at) - seated(s, at).length;

/** 현지 기반: 갓 연 지사는 이름이 알려지지 않아 영입이 어렵다. 맡은 현지 선수가 늘고 해가 지나면 사라진다 */
export const rooted = (s: GameState, k: OpenId) => { const b = s.agency.branch?.[k]; return b ? Math.min(0, (k === 'AMB' ? -22 : k === 'JPL' ? -16 : -10) + Math.min(8, seated(s, k).length * 1.5) + Math.min(14, (diffDays(b.since, s.date) / 365) * 4)) : 0; };

/** 지사를 열거나 넓힐 수 없는 이유 */
export function branchBlock(s: GameState, k: OpenId): string | null {
  const next = BRANCHES[k].lv[branchLv(s, k)];
  if (!next) return '더 넓힐 수 없습니다.';
  if (!branchReady(s)) return `${OFFICES[HQ].name}에 입주하고 ${GRADES[TOP].name}까지 성장해야 열 수 있습니다.`;
  if (s.agency.rehab || s.agency.overdue) return '밀린 운영비를 먼저 정리해야 합니다.';
  return canPay(s, next.price) ? null : `자금이 ${won(next.price - s.agency.cash)} 부족합니다.`;
}
export function openBranch(s: GameState, k: OpenId): Result {
  const b = branchBlock(s, k); if (b) return no(b);
  const B = BRANCHES[k], lv = branchLv(s, k), next = B.lv[lv], key = `branch-${k}-${lv + 1}`, name = `${B.land} 지사`;
  post(s, `branch-open:${nextId(s, 'b')}`, '해외 지사', -next.price, `${name} ${lv ? '확장' : '개설'}`);
  s.agency.branch = { ...s.agency.branch, [k]: { ...s.agency.branch?.[k], since: s.agency.branch?.[k]?.since ?? s.date, lv: lv + 1 } };
  // 명성은 단계마다 처음 한 번만 오른다
  if (!s.done[key]) { s.done[key] = true; s.agency.reputation = Math.round(Math.min(100, s.agency.reputation + B.rep) * 10) / 10; }
  if (!lv) { fillNatives(s); assignFaces(s); }
  s.legacy.timeline.push({ date: s.date, text: `${name} ${lv ? '확장' : '개설'}` });
  addNews(s, '에이전시', `${s.agency.name}, ${name} ${lv ? '확장 이전' : '개설'}`, `${B.city} 지사에서 현지 선수를 ${next.clients}명까지 관리한다. 월 운영비는 ${won(branchCost(s, k))}이다.`, { mine: true });
  checkLegacy(s);
  return { ok: true, msg: `${name}를 ${lv ? '넓혔습니다' : '열었습니다'}. 현지 선수를 ${next.clients}명까지 맡을 수 있습니다.` };
}
/** 철수하면 맡던 선수는 본사로 옮긴다. 본사에 자리가 모자라면 철수할 수 없다 */
export function closeBlock(s: GameState, k: OpenId): string | null {
  if (!branchLv(s, k)) return '열려 있는 지사가 아닙니다.';
  const over = seated(s, k).length - seatRoom(s, 'home');
  return seated(s, k).length && over > 0 ? `지사 선수를 옮길 본사 자리가 ${over}명 모자랍니다.` : null;
}
export function closeBranch(s: GameState, k: OpenId): Result {
  const b = closeBlock(s, k); if (b) return no(b);
  const n = seated(s, k).length, rest = { ...s.agency.branch }; delete rest[k];
  if (Object.keys(rest).length) s.agency.branch = rest; else delete s.agency.branch;
  const name = `${BRANCHES[k].land} 지사`;
  s.legacy.timeline.push({ date: s.date, text: `${name} 철수` });
  addNews(s, '에이전시', `${s.agency.name}, ${name} 철수`, n ? `지사에서 맡던 선수 ${n}명은 본사가 이어서 관리한다.` : '다음 달부터 지사 운영비가 나가지 않는다.', { mine: true });
  return { ok: true, msg: `${name}에서 철수했습니다.` };
}
