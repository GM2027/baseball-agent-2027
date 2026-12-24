/**
 * 구단 전용 스카우트. 우리 회사의 스카우팅(recruiting.ts)과는 별개로, 10개 구단이 저마다 선수를 조사해 드래프트와 영입에 쓴다.
 * 조사를 마친 선수만 예상 POT이 나오고, 스카우트의 능력과 조사 기간에 따라 오차가 달라진다. 조사하지 않은 선수는 공개된 사실로만 짐작한다.
 * 보고서는 구단 내부 자료다. 우리와 계약한 선수의 보고서만, 사이가 좋은 구단에 직접 요청해 볼 수 있다.
 * 난수는 hash01만 써서 다른 결과의 순서를 바꾸지 않는다.
 */
import type { ClubFile, GameState, Player, ScoutOrg } from './types';
import { TEAMS, teamName } from './data/teams';
import { board, clubPlans } from './draft';
import { stageForm, strengths } from './gems';
import { clubRel } from './relations';
import { marketValue } from './value';
import { addDays, ageOf, clamp, clients, diffDays, hash01, josa } from './util';
import type { Result } from './recruiting';

/** 밸런스 설정값: 보관하는 보고서 수, 보고서의 유효 기간(일), 보고서를 요청할 수 있는 관계 */
export const SCOUTS = { files: 60, keep: 420, rel: 58 };

/** 평균 0, 표준편차 1. 같은 열쇠에는 언제나 같은 값이 나온다 */
const noise = (k: string) => Math.sqrt(-2 * Math.log(Math.max(1e-9, hash01(k + 'a')))) * Math.cos(2 * Math.PI * hash01(k + 'b'));
const active = (o: ScoutOrg) => Object.values(o.f).filter((x) => x.e === undefined);
const org = (s: GameState, t: string) => s.clubScout?.[t];

/** 공개된 사실로 짐작한 잠재력: 나이마다 평균 성장 폭에 올해 성적을 더한다. 실제 pot은 읽지 않는다 */
const GAP: [number, number][] = [[17, 22], [19, 19.5], [22, 15], [25, 8], [28, 3]];
export const guessPot = (s: GameState, p: Player) => { const a = ageOf(s, p), g = GAP.find(([x]) => a <= x)?.[1] ?? 0; return clamp(p.ovr + g + (g ? clamp(stageForm(p) ?? 0, -2, 2) * 1.2 : 0), p.ovr, 95); };
/** 구단이 보는 성장 가능성. 자기 선수는 날마다 보므로 정확하다 */
export function potSeen(s: GameState, t: string, p: Player): number {
  if (p.teamId === t) return p.pot;
  const e = org(s, t)?.f[p.id]?.e;
  return e === undefined ? guessPot(s, p) : Math.max(p.ovr, e);
}
/** 예상 POT의 오차(표준편차). 스카우트가 뛰어나고 오래 볼수록 줄어든다 */
export const errorOf = (skill: number, days: number) => clamp(9.6 - skill * 0.07 - (days / 7) * 0.5, 2, 8);

function finish(s: GameState, t: string, o: ScoutOrg, p: Player, f: ClubFile) {
  f.o = p.ovr; f.end = addDays(f.d, f.n);
  f.e = Math.round(clamp(p.pot + noise(`${p.id}${t}${f.d}`) * errorOf(o.skill, f.n), p.ovr, 97));
}
/** 구단이 지금 살펴볼 후보. 3월부터 드래프트까지는 신인, 그 밖에는 소속 구단이 없는 선수와 해외파, 내년 신인을 본다 */
function targets(s: GameState, t: string, needs: string[], list: Player[]): { p: Player; k: ClubFile['k']; v: number }[] {
  const md = s.date.slice(5), young = md >= '03-01' && md < '09-13', like = (p: Player) => (needs.includes(p.pos) ? 4 : 0) + hash01(`${t}${p.id}${s.year}s`) * 9, out: { p: Player; k: ClubFile['k']; v: number }[] = [];
  if (young) list.slice(0, 170).forEach((p, i) => out.push({ p, k: '신인', v: 20 - i * 0.09 + like(p) }));
  else for (const p of Object.values(s.players)) {
    const a = ageOf(s, p);
    if (p.nationality !== '대한민국' || p.status === '은퇴' || p.promised) continue;
    if (p.status === '무소속' && p.ovr >= 44 && a <= 34) out.push({ p, k: '국내', v: (p.ovr - 50) * 0.8 + (a <= 25 ? 5 : 0) + like(p) });
    else if (p.status === '해외' && p.ovr >= 52) out.push({ p, k: '해외', v: (p.ovr - 58) * 0.6 + like(p) });
    else if (p.status === '아마추어' && !p.draft && p.school && ((p.school.level === '고교' && p.school.grade === 2) || (p.school.level === '대학' && p.school.grade === 3))) out.push({ p, k: '신인', v: (p.ovr - 38) * 0.7 + like(p) });
  }
  return out.sort((a, b) => b.v - a.v);
}
/** 매주 월요일: 끝난 조사를 보고서로 정리하고, 빈 스카우트에게 새 선수를 맡긴다 */
export function scoutWeek(s: GameState) {
  if (!s.clubScout) return;
  const list = board(s), plans = new Map(clubPlans(s, list).map((x) => [x.id, x.needs]));
  for (const { id: t } of TEAMS) {
    const o = s.clubScout[t]; if (!o) continue;
    for (const [pid, f] of Object.entries(o.f)) {
      const p = s.players[pid];
      if (!p || p.status === '은퇴' || p.teamId === t || (f.end && diffDays(f.end, s.date) > SCOUTS.keep)) { delete o.f[pid]; continue; }
      if (f.e === undefined && addDays(f.d, f.n) <= s.date) finish(s, t, o, p, f);
    }
    let free = o.men - active(o).length; if (free <= 0) continue;
    for (const { p, k } of targets(s, t, plans.get(t) ?? [], list)) {
      if (free <= 0) break;
      const old = o.f[p.id]; if (old && (!old.end || diffDays(old.end, s.date) < 200)) continue;
      o.f[p.id] = { d: s.date, n: 21 + Math.floor(hash01(`${p.id}${t}${s.date}n`) * 4) * 7, k }; free--;
    }
    const over = Object.entries(o.f).filter(([, f]) => f.end).sort((a, b) => (a[1].end! < b[1].end! ? -1 : 1)); for (const [pid] of over.slice(0, Math.max(0, over.length - SCOUTS.files))) delete o.f[pid];
  }
}
/** 해마다 스카우트 조직의 능력이 조금씩 달라진다 */
export function scoutYear(s: GameState) { for (const t of TEAMS) { const o = org(s, t.id); if (o) o.skill = Math.round(clamp(o.skill + (hash01(`${t.id}${s.year}sk`) - 0.5) * 10 + (62 - o.skill) * 0.06, 35, 92)); } }
/** 새 게임과 이전 저장: 조직을 만들고, 이미 시즌 중이면 그동안 본 것으로 치는 신인을 채운다 */
export function ensureScouts(s: GameState) {
  if (s.clubScout) return;
  s.clubScout = Object.fromEntries(TEAMS.map((t) => [t.id, { skill: Math.round(42 + hash01(`${t.id}${Object.values(s.players)[0]?.name ?? ''}org`) * 44), men: 4 + Math.floor(hash01(t.id + 'men') * 4), f: {} }]));
  const md = s.date.slice(5), weeks = md >= '03-01' && md < '09-13' ? Math.floor(diffDays(`${s.year}-03-01`, s.date) / 7) : 0; if (!weeks) return;
  const list = board(s), plans = new Map(clubPlans(s, list).map((x) => [x.id, x.needs]));
  for (const { id: t } of TEAMS) { const o = s.clubScout[t]; for (const { p } of targets(s, t, plans.get(t) ?? [], list).slice(0, Math.floor((weeks * o.men) / 5))) { const f: ClubFile = { d: addDays(s.date, -42), n: 35, k: '신인' }; o.f[p.id] = f; finish(s, t, o, p, f); } }
}

/* ---------- 우리에게 보이는 것 ---------- */
export const skillText = (v: number) => (v >= 78 ? '최상위' : v >= 66 ? '우수' : v >= 54 ? '보통' : '보강 필요');
export interface OrgRow { id: string; skill: string; men: number; now: number; done: number; needs: string[] }
/** 구단별 조직 현황. 후보 명단과 평가는 알려 주지 않는다 */
export const scoutOrgs = (s: GameState): OrgRow[] => clubPlans(s).map(({ id, needs }) => { const o = org(s, id), n = o ? active(o).length : 0; return { id, skill: skillText(o?.skill ?? 50), men: o?.men ?? 0, now: n, done: o ? Object.keys(o.f).length - n : 0, needs }; });
/** 우리 선수를 살펴본 구단 */
export const eyesOn = (s: GameState): { p: Player; t: string; f: ClubFile; block: string | null }[] => clients(s).flatMap((p) => TEAMS.flatMap((t) => { const f = org(s, t.id)?.f[p.id]; return f ? [{ p, t: t.id, f, block: reportBlock(s, p, t.id) }] : []; }));
export function reportBlock(s: GameState, p: Player, t: string): string | null {
  const f = org(s, t)?.f[p.id];
  return p.agencyId !== 'me' ? '우리와 계약한 선수만 요청할 수 있음' : !f ? '조사한 적 없음' : f.e === undefined ? '조사 중' : f.see ? '이미 받음' : clubRel(s, t) < SCOUTS.rel ? `구단 관계 ${SCOUTS.rel} 필요` : s.agency.ap < 1 ? '활동력 부족' : null;
}
/** 구단에 우리 선수의 보고서를 보여 달라고 요청한다. 활동력 1 */
export function askReport(s: GameState, pid: string, t: string): Result {
  const p = s.players[pid], b = p ? reportBlock(s, p, t) : '선수를 찾을 수 없습니다.'; if (b) return { ok: false, msg: b };
  s.agency.ap--; org(s, t)!.f[pid].see = true;
  return { ok: true, msg: `${josa(teamName(t), '이/가')} ${p.name} 선수의 스카우트 보고서를 보여 주었습니다.` };
}
export interface ClubReport { ovr: number; /** 구단의 추정치 */ guess: number; err: number; grow: '매우 높음' | '높음' | '보통' | '낮음'; good: string[]; bad: string[]; value: number; days: number; end: string }
/** 구단의 보고서. 받은 적이 있고 지금도 우리 선수일 때만 돌려준다 */
export function clubReport(s: GameState, p: Player, t: string): ClubReport | null {
  const o = org(s, t), f = o?.f[p.id]; if (!o || !f?.see || f.e === undefined || p.agencyId !== 'me') return null;
  const up = f.e - f.o!;
  return { ovr: f.o!, guess: f.e, err: Math.max(1, Math.round(errorOf(o.skill, f.n))), grow: up >= 18 ? '매우 높음' : up >= 10 ? '높음' : up >= 4 ? '보통' : '낮음', ...strengths(p), value: marketValue(s, p), days: f.n, end: f.end! };
}
/** 드래프트 추천 화면에 붙이는 한마디 */
export const scoutHint = (s: GameState, p: Player, t: string): { v: number; text: string } | null => { const f = org(s, t)?.f[p.id]; if (!f) return null; if (f.e === undefined) return { v: 0.03, text: '스카우트가 조사 중' }; const d = f.e - guessPot(s, p); return { v: clamp(d * 0.012, -0.1, 0.12), text: d >= 4 ? '스카우트 평가가 좋음' : d <= -4 ? '스카우트 평가가 엇갈림' : '스카우트 조사 완료' }; };
