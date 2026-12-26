/**
 * 이적 희망: 출전, 연봉·계약, 구단에 대한 불만이 쌓이면 선수가 팀을 옮기고 싶어 한다.
 * 불만이 풀리면 마음도 돌아온다. 실제 이적은 언제나 트레이드 승인이나 계약 승인을 거쳐야 이뤄진다.
 */
import type { GameState, Personality, Player } from './types';
import { teamName } from './data/teams';
import { addNews, addTrust, ageOf, clamp, diffDays, josa } from './util';

/** 밸런스 설정값: 불만으로 보는 만족도, 크게 불만인 만족도, 이적을 원하는 기준과 마음을 거두는 기준, 신인의 불만이 쌓이는 속도 */
export const RESTLESS = { low: 40, bad: 28, want: 8, calm: 4, rookie: 0.45, top: 14 } as const;
const HEAT: Record<Personality, number> = { 야심: 1.25, 다혈질: 1.25, 낙천: 0.8, 성실: 0.85, 신중: 0.95, 의리: 0.7 };
/** 입단 초기의 선수. 1군 경력 2시즌 이하이면서 24세 이하 */
export const isRookie = (s: GameState, p: Player) => p.service <= 2 && ageOf(s, p) <= 24;
export type Gripe = 'play' | 'deal' | 'club';
export const GRIPE: Record<Gripe, string> = { play: '출전 기회', deal: '연봉·계약', club: '구단' };
const val = (p: Player, k: Gripe) => Math.round((k === 'play' ? p.rel!.play : p.rel![k]) ?? 50);
/** 지금 품고 있는 불만. 신인은 기준이 낮아 웬만한 일은 불만으로 여기지 않는다 */
export function gripes(s: GameState, p: Player): Gripe[] {
  if (!p.rel || p.status !== '프로') return [];
  const low = RESTLESS.low - (isRookie(s, p) ? 8 : 0);
  return (Object.keys(GRIPE) as Gripe[]).filter((k) => val(p, k) < low);
}
export const gripeText = (s: GameState, p: Player) => gripes(s, p).map((k) => `${GRIPE[k]} 만족도 ${val(p, k)}`).join(', ');
/** 매월 1일: 불만이 쌓이거나 풀린다. 시즌 밖에는 절반만 움직인다 */
export function monthlyWoe(s: GameState, p: Player) {
  const r = p.rel!;
  if (p.status !== '프로' || p.injury) { if (p.status !== '프로') { delete r.woe; delete r.want; delete r.at; } return; }
  if (r.at !== p.teamId) { if (r.at) { delete r.woe; delete r.want; r.play = 50; } r.at = p.teamId!; }
  const l = gripes(s, p), m = Number(s.date.slice(5, 7)), pace = m >= 4 && m <= 10 ? 1 : 0.5, was = r.woe ?? 0;
  const up = l.reduce((n, k) => n + (val(p, k) < RESTLESS.bad ? 2 : 1), 0) * HEAT[p.personality] * (isRookie(s, p) ? RESTLESS.rookie : 1);
  const v = Math.round(clamp(was + (l.length ? up : -2) * pace, 0, RESTLESS.top) * 100) / 100;
  if (v) r.woe = v; else delete r.woe;
  if (!r.want && v >= RESTLESS.want && l.length) {
    r.want = s.date;
    addNews(s, '선수', `${p.name}, 이적을 원하는 마음`, `${josa(teamName(p.teamId), '을/를')} 떠나고 싶다는 뜻을 전했다. 불만은 ${l.map((k) => GRIPE[k]).join(', ')}.`, { playerId: p.id });
  } else if (r.want && v < RESTLESS.calm) {
    delete r.want; addTrust(p, 1);
    addNews(s, '선수', `${p.name}, 이적 희망 철회`, `${teamName(p.teamId)}에서 다시 해 보겠다고 했다.`, { playerId: p.id });
  } else if (r.want && r.exit !== p.teamId && !s.inbox.some((i) => i.playerId === p.id && i.type === 'request')) addTrust(p, -0.6);
}
/** 다른 팀과 계약하면 전 구단에 품었던 불만은 거기서 끝난다 */
export function freshStart(p: Player, to: string) {
  const r = p.rel; if (!r || (r.at ?? p.teamId ?? p.formerTeam) === to) return;
  delete r.woe; delete r.want; r.play = 50; r.at = to;
}
/** 답을 듣고 마음이 누그러진다. 충분히 풀리면 이적 희망을 거둔다 */
export function soothe(p: Player, n: number) {
  const r = p.rel; if (!r) return;
  r.woe = Math.max(0, Math.round(((r.woe ?? 0) - n) * 100) / 100); if (r.woe < RESTLESS.calm) delete r.want; if (!r.woe) delete r.woe;
}
/** 화면에 쓰는 상태. 불만이 쌓이는 중이면 미리 알려 준다 */
export function mood(s: GameState, p: Player): { want: boolean; text: string } | null {
  const r = p.rel; if (!r || p.status !== '프로' || p.duty?.until) return null;
  const why = gripeText(s, p);
  if (r.want) return { want: true, text: `${josa(teamName(p.teamId), '을/를')} 떠나고 싶어 합니다.${why ? ` 이유: ${why}.` : ''}` };
  return (r.woe ?? 0) >= RESTLESS.want / 2 && why ? { want: false, text: `불만이 쌓이고 있습니다. ${why}. 이대로면 이적을 원할 수 있습니다.` } : null;
}
export const wantDays = (s: GameState, p: Player) => (p.rel?.want ? diffDays(p.rel.want, s.date) : 0);
