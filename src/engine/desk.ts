/**
 * 구단별 협상 창구: 관계도, 상호 신뢰도, 협상 이력, 담당자의 성향.
 * 국내 구단의 관계도는 예전처럼 s.teams의 rel에 두고, 해외 구단과 나머지 기록은 s.desk에 둔다.
 */
import { gain, levelOf } from './skill';
import type { ClubDesk, GameState, NegotiationKind } from './types';
import { OVERSEAS_CLUBS, isOpen, leagueOf } from './data/overseas';
import { TEAMS, teamName, teamShort } from './data/teams';
import { koreanName } from './data/names';
import { gmOf, STYLES, type Style } from './gm';
import { recruitScope } from './recruiting';
import { addDays, addNews, chance, clamp, diffDays, fmtShort, hash01, josa, pick } from './util';

/** 밸런스 설정값: 관계 단계, 한 달에 내려갈 수 있는 최대 폭, 면담 간격, 해마다 단장이 바뀔 확률 */
export const CLUB_LEVELS: [number, string][] = [[80, '긴밀한 협력'], [60, '우호적'], [40, '보통'], [20, '냉담함'], [0, '적대적']];
export const DESK = { monthLoss: 8, meetGap: 30, change: 0.07, keep: 12 };
export const clubLevel = (v: number) => CLUB_LEVELS.find(([min]) => v >= min)![1];

const r1 = (v: number) => Math.round(clamp(v, 0, 100) * 10) / 10;
const BLANK: ClubDesk = { bond: 50, ok: 0, fail: 0, cases: 0, log: [] };
export const deskOf = (s: GameState, id: string): ClubDesk => s.desk?.[id] ?? BLANK;
const open = (s: GameState, id: string) => ((s.desk ??= {})[id] ??= { ...BLANK, log: [] });
export const clubRel = (s: GameState, id: string | null | undefined) => (id ? s.teams[id]?.rel ?? s.desk?.[id]?.rel : undefined) ?? 50;
const known = (s: GameState, id: string) => !!s.teams[id] || isOpen(leagueOf(id)?.id ?? '');
/** 관계도를 바꾼다. why를 주면 변화 사유로 남긴다. 한 달에 8 넘게 떨어지지 않는다 */
export function addClubRel(s: GameState, id: string | null | undefined, v: number, why?: string) {
  if (!id || !v || !known(s, id)) return;
  const D = open(s, id);
  if (v < 0) {
    const k = s.date.slice(0, 7); if (D.m?.k !== k) D.m = { k, v: 0 };
    v = -Math.min(-v, Math.max(0, DESK.monthLoss - D.m!.v)); D.m!.v = r1(D.m!.v - v);
    if (!v) return;
  } else if (clubRel(s, id) > 75) v *= 0.6;
  const next = r1(clubRel(s, id) + v);
  if (s.teams[id]) s.teams[id].rel = next; else D.rel = next;
  if (why) D.log = [{ d: s.date, t: why, v: Math.round(v * 10) / 10 }, ...D.log].slice(0, DESK.keep);
}
export function addBond(s: GameState, id: string | null | undefined, v: number) { if (id && known(s, id)) { const D = open(s, id); D.bond = r1(D.bond + v); } }
/** 협상이 끝났을 때 이력을 센다. 정상적인 거절은 신뢰도를 깎지 않는다 */
export function countDeal(s: GameState, id: string, how: 'ok' | 'fail' | 'pass') { if (!known(s, id)) return; const D = open(s, id); if (how === 'ok') { D.ok++; addBond(s, id, 2); } else { D.fail++; if (how === 'fail') addBond(s, id, -1.5); } }
export function countCase(s: GameState, id: string | null | undefined) { if (id && known(s, id)) open(s, id).cases++; }
/** 매월 1일: 오래 만나지 않으면 관계가 보통으로 천천히 돌아간다 */
export function monthlyDesk(s: GameState) {
  for (const t of Object.values(s.teams)) if (t.rel !== undefined) t.rel = r1(t.rel + (50 - t.rel) * 0.04);
  for (const D of Object.values(s.desk ?? {})) if (D.rel !== undefined) D.rel = r1(D.rel + (50 - D.rel) * 0.04);
}

/* ---------- 담당자 성향 ---------- */
export type Tag = '적극적인 영입형' | '재정 절약형' | '장기계약 선호형' | '단기계약 선호형' | '데이터 중심형' | '선수 친화형' | '강경 협상형' | '유연한 협상형';
/** pay: 계약 종류별 예산 배수, talk: 업무 협의가 통할 확률에 더하는 값 */
export const TAGS: Record<Tag, { hint: string; pay: (k: NegotiationKind) => number; talk: number }> = {
  '적극적인 영입형': { hint: '새 선수를 데려올 때 조금 더 씁니다', pay: (k) => (k === '연봉' || k === '신인' ? 1 : 1.015), talk: 0.02 },
  '재정 절약형': { hint: '어떤 계약이든 예산을 조금 아낍니다', pay: () => 0.985, talk: -0.02 },
  '장기계약 선호형': { hint: '여러 해 계약에 조금 더 후합니다', pay: (k) => (k === '다년' || k === 'FA' ? 1.01 : 1), talk: 0 },
  '단기계약 선호형': { hint: '1년 계약에 후하고 긴 계약에는 인색합니다', pay: (k) => (k === '연봉' ? 1.01 : k === 'FA' || k === '다년' ? 0.99 : 1), talk: 0 },
  '데이터 중심형': { hint: '자료를 준비해 가면 이야기가 잘 통합니다', pay: () => 1, talk: 0.01 },
  '선수 친화형': { hint: '선수의 고민을 잘 들어 줍니다', pay: () => 1, talk: 0.06 },
  '강경 협상형': { hint: '요구를 쉽게 들어주지 않습니다', pay: () => 0.995, talk: -0.05 },
  '유연한 협상형': { hint: '절충안을 잘 냅니다', pay: () => 1.005, talk: 0.04 },
};
const MAIN: Record<Style, Tag> = { 원칙: '강경 협상형', 승부: '적극적인 영입형', 분석: '데이터 중심형', 의리: '선수 친화형', 실리: '유연한 협상형' };
const SIDE: Tag[] = ['재정 절약형', '장기계약 선호형', '단기계약 선호형'], ALL = Object.keys(TAGS) as Tag[];
const US = ['앤드루 콜', '마커스 베일', '데이나 워커', '스콧 하트먼', '리사 모건', '폴 그린', '제이슨 리드', '케이트 도슨'], JP = ['다카미 료', '오가와 신', '모리타 겐', '하야시 유이', '니시다 고', '아라이 준', '구보 미나', '이와타 쇼'], TW = ['린 야팅', '천 관위', '황 수펀', '우 밍더', '차이 원지', '쉬 즈창'];
/** 구단의 협상 담당자. 국내는 단장, 해외는 국제 담당이다 */
export function staffOf(s: GameState, id: string): { name: string; role: string; tags: Tag[] } {
  const g = gmOf(id, s);
  if (g) { const key = id + g.name; return { name: g.name, role: '단장', tags: hash01(key) < 0.75 ? [MAIN[g.style], SIDE[Math.floor(hash01(key + 's') * SIDE.length)]] : [MAIN[g.style]] }; }
  const l = leagueOf(id)?.id === 'JPL' ? JP : leagueOf(id)?.id === 'TWL' ? TW : US, a = ALL[Math.floor(hash01(id + 'a') * ALL.length)], b = ALL[Math.floor(hash01(id + 'b') * ALL.length)], anti = (x: Tag, y: Tag) => (x.startsWith('장기') && y.startsWith('단기')) || (x.startsWith('강경') && y.startsWith('유연')) || (x.startsWith('적극') && y.startsWith('재정'));
  return { name: l[Math.floor(hash01(id + 'n') * l.length)], role: '국제 담당', tags: a === b || anti(a, b) || anti(b, a) ? [a] : [a, b] };
}
export const tagPay = (s: GameState, id: string, k: NegotiationKind) => staffOf(s, id).tags.reduce((n, t) => n * TAGS[t].pay(k), 1);
export const tagTalk = (s: GameState, id: string) => staffOf(s, id).tags.reduce((n, t) => n + TAGS[t].talk, 0);

/** 12월 초: 구단이 단장을 바꾸기도 한다. 개인적인 기억은 흐려지고 구단과 쌓은 이력은 남는다 */
export function changeGms(s: GameState) {
  for (const t of TEAMS) {
    if (!chance(s, DESK.change)) continue;
    const old = gmOf(t.id, s)!, name = koreanName(s, new Set([old.name])), style = pick(s, (Object.keys(STYLES) as Style[]).filter((x) => x !== old.style));
    (s.gms ??= {})[t.id] = { name, style, since: s.date };
    const T = s.teams[t.id]; if (T.rel !== undefined) T.rel = r1(50 + (T.rel - 50) * 0.6);
    if (T.memo) T.memo = T.memo.map((m) => ({ ...m, v: Math.round(m.v * 40) / 100 }));
    if (s.desk?.[t.id]) s.desk[t.id].log = [{ d: s.date, t: `${name} 단장 부임, 개인적인 관계를 다시 쌓는 중`, v: 0 }, ...s.desk[t.id].log].slice(0, DESK.keep);
    addNews(s, '리그', `${teamName(t.id)}, 새 단장에 ${name}`, `${old.name} 단장이 물러났다. 새 단장은 ${STYLES[style].name} 성향으로 알려졌다.`, { teamId: t.id });
  }
}

/* ---------- 정기 면담 ---------- */
export const meetOdds = (s: GameState, id: string) => clamp(0.5 + (clubRel(s, id) - 50) / 90 + s.agency.reputation / 300 + levelOf(s, 'club') * 0.02 - (leagueOf(id) ? 0.1 : 0), 0.15, 0.97);
export function meetBlock(s: GameState, id: string): string | null {
  const at = s.desk?.[id]?.asked;
  return leagueOf(id) && recruitScope(s) < 2 ? '회사가 더 성장하면 가능' : at && diffDays(at, s.date) < DESK.meetGap ? `${fmtShort(addDays(at, DESK.meetGap))}부터` : s.agency.ap < 1 ? '활동력 부족' : null;
}
export function meetClub(s: GameState, id: string): { ok: boolean; msg: string } {
  const b = meetBlock(s, id), who = staffOf(s, id); if (b) return { ok: false, msg: b };
  const D = open(s, id); s.agency.ap--; D.asked = s.date;
  if (!chance(s, meetOdds(s, id))) return { ok: true, msg: `${teamName(id)}에서 이번에는 시간을 내기 어렵다고 답했습니다. 관계는 그대로입니다.` };
  D.last = s.date; gain(s, 'club', 2); addBond(s, id, 2); addClubRel(s, id, 2, `${who.name} ${who.role}과 면담`);
  return { ok: true, msg: `${josa(`${who.name} ${who.role}`, '과/와')} 만나 서로의 계획을 나눴습니다. 관계 ${Math.round(clubRel(s, id))}, ${clubLevel(clubRel(s, id))}` };
}
/** 고른 구단에 차례로 면담을 요청한다. 구단마다 활동력 1이 들고, 만날 수 없는 구단은 건너뛴다 */
export function meetClubs(s: GameState, ids: string[]): { ok: boolean; msg: string } {
  const met: string[] = [], busy: string[] = [];
  for (const id of new Set(ids)) { if (!meetClub(s, id).ok) continue; (s.desk![id].last === s.date ? met : busy).push(teamShort(id)); }
  if (!met.length && !busy.length) return { ok: false, msg: '면담을 요청할 수 있는 구단이 없습니다.' };
  return { ok: true, msg: [met.length && `${met.length}곳과 만났습니다: ${met.join(', ')}.`, busy.length && `${busy.length}곳은 시간이 맞지 않았고 관계는 그대로입니다: ${busy.join(', ')}.`].filter(Boolean).join(' ') };
}
export const DESK_CLUBS = [...TEAMS.map((t) => t.id), ...OVERSEAS_CLUBS.filter((c) => isOpen(c.league)).map((c) => c.id)];
