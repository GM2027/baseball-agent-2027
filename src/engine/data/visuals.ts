/**
 * 상황 그림의 등록부와 연결 규칙. 제목의 글자를 찾지 않고 업무의 종류와 진행 상태로만 고른다.
 * 사람은 특정 선수가 아니라 상황을 나타내므로, 선수와 구단은 언제나 따로 표시한다.
 */
import type { CaseKind, Dispute, GameState, InboxItem, Mail, Negotiation, NegotiationKind, Press, RequestKind, TaskImg, Work } from '../types';
import { leagueOf } from './overseas';
import { TASKS } from './workdef';
import { WORKS } from './works';

export const TASK_IMGS = Object.keys(TASKS) as TaskImg[];
export const EVENT_IMGS = [
  'contract_success', 'negotiation_failed', 'fa_introduction', 'rookie_signing', 'slump_consultation', 'player_release', 'overseas_departure', 'contract_renewal',
  'new_client', 'contract_revision', 'phone_negotiation', 'mega_deal', 'brand_photoshoot', 'fan_signing', 'broadcast_interview', 'merchandise_meeting',
  'legal_consultation', 'press_conference', 'contract_mediation', 'international_meeting', 'family_consultation', 'rehabilitation', 'overseas_arrival', 'retirement_ceremony',
  'jersey_reveal', 'deal_handshake',
] as const;
export type EventImg = (typeof EVENT_IMGS)[number];
/** public 폴더 안의 경로. 확장자는 webp */
export type Pic = `task/task_${TaskImg}` | `event/${EventImg}` | 'annual/annual_reception';
export const task = (k: TaskImg): Pic => `task/task_${k}`, event = (k: EventImg): Pic => `event/${k}`;

/* ---------- 업무 ---------- */
const IMG = new Map(WORKS.map((w) => [w.id, w.img]));
/** 업무마다 접수할 때 쓰는 그림. 없으면 업무 종류의 그림 */
const OPEN: Record<string, EventImg> = {
  slumpPath: 'slump_consultation', mind: 'slump_consultation', gripe: 'slump_consultation', rival: 'slump_consultation', renewal: 'contract_renewal', newbie: 'new_client',
  shoot: 'brand_photoshoot', fanMeet: 'fan_signing', charity: 'fan_signing', starWeek: 'fan_signing', goods: 'merchandise_meeting', gearDeal: 'merchandise_meeting', collab: 'merchandise_meeting',
  interview: 'broadcast_interview', feature: 'broadcast_interview', channel: 'broadcast_interview', debutNews: 'broadcast_interview', statement: 'press_conference', pressDay: 'press_conference', dealNews: 'press_conference',
  rehabPlan: 'rehabilitation', rehabPlace: 'rehabilitation', rehabCheck: 'rehabilitation', bizDay: 'merchandise_meeting',
};
/** 답을 기다릴 때와 조건을 맞추는 동안의 그림 */
const WAIT: Partial<Record<TaskImg, EventImg>> = { contract: 'phone_negotiation', club_meeting: 'phone_negotiation', sponsorship: 'phone_negotiation', legal: 'legal_consultation', overseas: 'international_meeting', family: 'family_consultation' };
const TALK: Partial<Record<TaskImg, EventImg>> = { contract: 'contract_revision', sponsorship: 'contract_revision', legal: 'contract_mediation', overseas: 'contract_revision', family: 'family_consultation' };
const LOST: TaskImg[] = ['contract', 'legal', 'sponsorship', 'club_meeting', 'overseas'];
export function workPic(w: Pick<Work, 'k' | 'st' | 'win' | 'mid' | 'end' | 'ways'>): Pic {
  const img = IMG.get(w.k) ?? 'management', own = OPEN[w.k];
  if (w.end) return w.st === '해결 실패' && w.ways?.length && LOST.includes(img) ? event('negotiation_failed') : own ? event(own) : task(img);
  if (w.st === '답변 대기' && WAIT[img] && !own) return event(WAIT[img]!);
  if ((w.win || w.mid) && TALK[img]) return event(TALK[img]!);
  return own ? event(own) : task(img);
}

/* ---------- 구단 계약 ---------- */
export function negoPic(n: Pick<Negotiation, 'kind' | 'status' | 'offers' | 'talk' | 'arb'>): Pic {
  if (n.status === '종료') return event('negotiation_failed');
  if (n.status === '타결') return event(n.kind === '연봉' || n.kind === '다년' ? 'contract_renewal' : 'contract_success');
  if (n.arb && !n.arb.res) return event('contract_mediation');
  if (n.talk?.hold) return event('phone_negotiation');
  if (n.offers.some((o) => o.agreed || o.final)) return event('contract_revision');
  if (n.kind === '해외' || n.offers.some((o) => leagueOf(o.teamId))) return event('international_meeting');
  return n.offers.length ? task(n.kind === '연봉' || n.kind === '다년' ? 'contract' : 'club_meeting') : event('phone_negotiation');
}
/** 계약이 성사된 소식의 그림 */
export const dealPic = (kind: NegotiationKind, x: { abroad: boolean; big: boolean; moved: boolean; first?: boolean }): EventImg =>
  (kind === '신인' ? 'rookie_signing' : x.abroad ? (x.moved ? 'overseas_departure' : 'contract_renewal') : x.big ? (x.moved ? 'jersey_reveal' : 'mega_deal') : kind === 'FA' ? (x.moved ? 'fa_introduction' : 'contract_renewal') : kind === '연봉' || kind === '다년' ? 'contract_renewal' : 'contract_success');

/* ---------- 분쟁과 언론 ---------- */
const CASE_OPEN: Partial<Record<CaseKind, EventImg>> = { ad: 'legal_consultation' };
export function casePic(c: Pick<Dispute, 'st' | 'end' | 'res' | 'k'>): Pic {
  if (c.end) return event(c.res === '신청 철회' || c.res === '기존 계약 유지' ? 'negotiation_failed' : c.res === '조정 결정' ? 'contract_mediation' : 'contract_success');
  return c.st === '답변 대기' ? event('legal_consultation') : c.st === '합의안 도착' || c.st === '중재 중' || c.st === '결정 도착' ? event('contract_mediation') : CASE_OPEN[c.k] ? event(CASE_OPEN[c.k]!) : task('legal');
}
export const pressPic = (y: Pick<Press, 'big' | 'conf'>): Pic => event(y.big || y.conf ? 'press_conference' : 'broadcast_interview');

/* ---------- 수신함 ---------- */
const REQ: Record<RequestKind, Pic> = {
  play: task('club_meeting'), salary: task('contract'), club: task('club_meeting'), renew: event('contract_renewal'), transfer: task('club_meeting'), trade: task('club_meeting'), abroad: event('international_meeting'), rehab: event('rehabilitation'), national: task('counseling'),
  ad: task('sponsorship'), doubt: task('counseling'), retire: task('retirement'), poach: task('counseling'), crisis: event('slump_consultation'), first: event('new_client'), breakout: task('player_analysis'), award: event('broadcast_interview'), family: event('family_consultation'),
  fans: event('fan_signing'), slump: event('slump_consultation'), move: task('club_meeting'), raid: task('counseling'), cup: event('international_meeting'), duty: task('counseling'),
};
/** 상담과 초청의 그림. 없으면 선수 상담 또는 회사 운영 */
const TALKS: Record<string, Pic> = {
  amParents: event('family_consultation'), amPress: event('broadcast_interview'), amGear: event('merchandise_meeting'), amArm: task('medical'), amBody: task('medical'), amScout: task('player_analysis'), amHype: task('player_analysis'), farmForm: task('player_analysis'),
  farmDrop: event('slump_consultation'), farmLong: event('slump_consultation'), benchMeet: task('club_meeting'), benchMarket: event('phone_negotiation'), boo: event('slump_consultation'), tired: task('medical'), hidePain: task('medical'), backSoon: event('rehabilitation'), fear: event('rehabilitation'),
  contractYear: task('contract'), book: event('merchandise_meeting'), charity: event('fan_signing'), sns: task('media'), night: task('media'), goalTalk: task('player_analysis'), review: task('player_analysis'), osLang: task('overseas'), osHome: task('overseas'), osSick: event('family_consultation'),
  osPlay: event('international_meeting'), osBack: event('international_meeting'), english: task('overseas'), released: event('player_release'), lateRole: task('retirement'), introduce: event('new_client'), homeClub: event('phone_negotiation'),
  press: event('broadcast_interview'), docu: event('broadcast_interview'), radio: event('broadcast_interview'), clinic: event('fan_signing'), school: event('fan_signing'), lecture: event('fan_signing'), dinner: task('club_meeting'), ask: event('phone_negotiation'), rumor: task('media'), fake: task('legal'), union: event('legal_consultation'), gala: 'annual/annual_reception', after: task('retirement'), partner: task('medical'),
};
export function inboxPic(i: InboxItem | Mail): Pic {
  const d = 'data' in i ? i.data : undefined, kind = String(d?.kind ?? '');
  switch (i.type) {
    case 'sponsor': return task('sponsorship');
    case 'request': return REQ[kind as RequestKind] ?? task('counseling');
    case 'event': return TALKS[kind] ?? task(i.playerId ? 'counseling' : 'management');
    case 'agentExpiry': return event('contract_renewal');
    case 'option': return event('contract_revision');
    case 'negDeadline': case 'faDeclare': case 'convert': return task('contract');
    case 'path': return task('counseling');
    case 'long': return event('phone_negotiation');
    case 'notice': return 'negId' in i && i.negId ? event('phone_negotiation') : 'options' in i && i.options.some((o) => o.id === 'report') ? task('player_analysis') : 'options' in i && i.options.some((o) => o.id === 'draft') ? event('rookie_signing') : task(i.playerId ? 'counseling' : 'management');
    default: return task('management');
  }
}
/** 상담·초청에서 나온 소식의 그림 */
export function talkEvent(kind: string): EventImg | undefined { const p = TALKS[kind]; return p?.startsWith('event/') ? (p.slice(6) as EventImg) : undefined; }
/** 소식에 쓰는 그림이 실제로 등록된 것인지 */
export const isEvent = (x: unknown): x is EventImg => (EVENT_IMGS as readonly unknown[]).includes(x);

/* ---------- 결과 연출 ---------- */
export type SceneKind = 'fa' | 'abroad' | 'renew' | 'best' | 'retire' | 'release' | 'fail';
export const SCENES: Record<SceneKind, { title: string; img: EventImg; calm?: true }> = {
  fa: { title: 'MEGA DEAL', img: 'jersey_reveal' }, abroad: { title: '해외 진출 확정', img: 'overseas_departure' }, renew: { title: '장기 계약 체결', img: 'deal_handshake' }, best: { title: '우리 회사의 역대 최고 계약', img: 'deal_handshake' },
  retire: { title: '은퇴식', img: 'retirement_ceremony' }, release: { title: '구단에서 방출', img: 'player_release', calm: true }, fail: { title: '협상 결렬', img: 'negotiation_failed', calm: true },
};
/** 계약, 은퇴, 방출의 결과 화면을 하나 예약한다. total은 만원, fee는 오늘 받은 수수료 */
export function queueScene(s: GameState, kind: SceneKind, pid: string, x: { team?: string | null; years?: number; total?: number; from?: string | null; fee?: number; trust?: number; rep?: number; bonus?: number; salary?: number }) {
  // 같은 날 여러 선수가 방출되면 한 번만 보여 주고 나머지는 소식으로 알린다
  if (kind === 'release' && s.legacy.queue.some((q) => q.type === 'deal' && q.id.split('|')[5] === 'release')) return;
  const r = (v = 0) => Math.round(v * 10) / 10;
  s.legacy.queue.push({ type: 'deal', id: [pid, x.team ?? '', x.years ?? 0, x.total ?? 0, x.from ?? '', kind, x.fee ?? 0, r(x.trust), r(x.rep), x.bonus ?? 0, x.salary ?? 0].join('|') });
}
