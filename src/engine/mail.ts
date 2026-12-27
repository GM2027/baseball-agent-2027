/** 수신함: 분류, 읽음 표시, 처리한 기록. 결정은 advance.ts의 resolveInbox만 한다 */
import type { GameState, InboxItem } from './types';

export type Box = 'all' | 'need' | 'request' | 'event' | 'deal' | 'ad' | 'notice' | 'done';
export const BOXES: [Box, string][] = [['all', '전체'], ['need', '승인 필요'], ['request', '선수 요청'], ['event', '상담·초청'], ['deal', '구단·계약'], ['ad', '광고'], ['notice', '알림'], ['done', '처리한 기록']];
const DEAL = ['aq', 'long', 'negDeadline', 'option', 'convert', 'faDeclare', 'agentExpiry'];
export const MAIL_MAX = 80;

export const boxOf = (i: InboxItem): Box => (i.blocking ? 'need' : i.type === 'request' ? 'request' : i.type === 'event' ? 'event' : i.type === 'sponsor' ? 'ad' : i.negId || DEAL.includes(i.type) ? 'deal' : 'notice');
export const unread = (s: GameState) => s.inbox.filter((i) => !i.seen).length;
export function markSeen(s: GameState, id: string) { const i = s.inbox.find((x) => x.id === id); if (i) i.seen = true; }

/** 처리했거나 기한이 지난 항목을 기록으로 남긴다. 오래된 것부터 지운다 */
export function file(s: GameState, it: InboxItem, how: string, msg = '') {
  const { id, type, title, body, date, playerId } = it;
  s.mail = [{ id, type, title, body, date, done: s.date, how, ...(msg ? { msg } : {}), ...(playerId ? { playerId } : {}), ...(type === 'sponsor' && it.data?.brand ? { brand: String(it.data.brand) } : {}) }, ...(s.mail ?? []).filter((x) => x.id !== id)].slice(0, MAIL_MAX);
}
/** 읽고 확인만 하면 되는 알림. 구단 제안처럼 이어서 할 일이 있는 것은 뺀다 */
export const isPlain = (i: InboxItem) => i.type === 'notice' && !i.blocking && !i.negId && i.options.some((o) => o.id === 'ok');
export function confirmNotices(s: GameState): number {
  const l = s.inbox.filter(isPlain);
  s.inbox = s.inbox.filter((i) => !l.includes(i));
  for (const i of [...l].reverse()) file(s, i, '확인');
  return l.length;
}
