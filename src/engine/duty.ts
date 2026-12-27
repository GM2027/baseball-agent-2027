/**
 * 병역: 상무 지원과 선발, 현역 입대, 복무, 전역.
 * 소속 선수는 사용자가 정한 대로만 움직인다. 다만 28세가 되는 해의 12월 1일에는 더 미룰 수 없어 입대한다.
 * 복무하는 동안 구단 계약은 멈추고, 전역하면 남은 기간이 이어진다. 난수는 쓰지 않고 선수와 연도로 정해지는 값만 쓴다.
 */
import type { GameState, InboxItem, Player } from './types';
import { teamName, teamShort } from './data/teams';
import { addDays, addNews, addTrust, ageOf, clients, fmtDate, hash01, isPitcher, josa, nextId } from './util';
import { valueOvr } from './value';
import { served } from './intl';
import { MIN_POS } from './draft';
import { push } from './requests';
import type { Result } from './recruiting';

/** 밸런스 설정값: 복무 일수, 상무 정원(투수·포수·야수), 상무 지원 나이, 입대를 미룰 수 있는 마지막 나이, 구단마다 한 해에 떠나는 다른 선수 */
export const MIL = { days: 548, seats: { p: 13, c: 3, f: 12 }, smAge: 27, last: 28, perClub: 5, ask: '10-20', pick: '11-20', go: '12-01' } as const;
type Group = keyof typeof MIL.seats;
const KR = '대한민국';
const groupOf = (p: Player): Group => (isPitcher(p) ? 'p' : p.pos === 'C' ? 'c' : 'f');
export const serving = (p: Player) => !!p.duty?.until;
const korean = (p: Player) => p.nationality === KR && p.status !== '은퇴';
/** 아직 병역이 남아 있는 선수 */
export const unserved = (s: GameState, p: Player) => korean(p) && !serving(p) && !served(s, p);
const no = (msg: string): Result => ({ ok: false, msg });

/* ---------- 시작 ---------- */
/** 이 제도가 처음 들어올 때 이미 복무를 마친 비율. 한꺼번에 입대하는 일이 없도록 나이에 맞춰 정한다 */
const DONE: Record<number, number> = { 20: 0.04, 21: 0.1, 22: 0.18, 23: 0.3, 24: 0.42, 25: 0.55, 26: 0.66, 27: 0.78 };
export function ensureDuty(s: GameState) {
  if (s.mil) return;
  s.mil = { from: s.year };
  for (const p of Object.values(s.players)) {
    if (!korean(p) || p.duty || p.status === '아마추어') continue;
    const a = ageOf(s, p);
    if (a >= MIL.last || hash01(`${s.id}${p.id}mil`) < (DONE[a] ?? 0)) p.duty = { done: true };
  }
}

/* ---------- 상무 ---------- */
/** 상무가 보는 점수: 기량, 1군 경험, 국가대표 경력 */
export const smScore = (p: Player) => valueOvr(p) + Math.min(4, p.service * 0.8) + Math.min(4, p.awards.filter((a) => a.endsWith('국가대표')).length * 2);
/** 지난해 합격선과 견준 전망. 정확한 결과는 알려 주지 않는다 */
export function smView(s: GameState, p: Player): string {
  const v = smScore(p) - (s.mil?.cut?.[groupOf(p)] ?? 58);
  return v >= 4 ? '유력' : v >= 0 ? '해 볼 만함' : v >= -4 ? '불확실' : '어려움';
}
export type Plan = 'SM' | 'army';
/** 입대를 신청할 수 없는 이유 */
export function planBlock(s: GameState, p: Player, k: Plan): string | null {
  if (p.agencyId !== 'me') return '소속 선수만 가능';
  if (p.nationality !== KR) return '대한민국 국적 선수만 가능';
  if (serving(p)) return '복무 중';
  if (served(s, p)) return '병역을 마침';
  if (p.status === '해외') return '해외 활동 중에는 연기';
  if (p.status !== '프로' && !(k === 'army' && p.status === '무소속')) return k === 'SM' ? '프로 구단 선수만 가능' : '프로 입단 뒤에 가능';
  if (p.faMarket) return 'FA 협상을 마친 뒤 가능';
  const md = s.date.slice(5);
  if (k === 'SM') return ageOf(s, p) > MIL.smAge ? `${MIL.smAge}세까지 가능` : md >= MIL.pick && md <= '12-31' && p.mil !== 'in' ? '올해 선발이 끝남' : null;
  return null;
}
/** 상무 지원이나 현역 입대를 신청하거나 취소한다 */
export function setPlan(s: GameState, pid: string, k: Plan | null): Result {
  const p = s.players[pid]; if (!p) return no('선수를 찾을 수 없습니다.');
  if (!k) { if (p.agencyId !== 'me' || !p.mil) return no('취소할 신청이 없습니다.'); delete p.mil; return { ok: true, msg: '입대 신청을 취소했습니다.' }; }
  const b = planBlock(s, p, k); if (b) return no(b);
  p.mil = k; drop(s, p, 'duty');
  return { ok: true, msg: k === 'SM' ? `상무에 지원했습니다. 11월 20일에 결과가 나오고, 합격하면 12월 1일에 입대합니다.` : `${josa(p.name, '이/가')} ${nextGo(s)} 현역으로 입대합니다. 그 전까지 취소할 수 있습니다.` };
}
export const nextGo = (s: GameState) => fmtDate(`${s.date.slice(5) < MIL.go ? s.year : s.year + 1}-${MIL.go}`);
const drop = (s: GameState, p: Player, kind?: string) => { s.inbox = s.inbox.filter((i) => i.playerId !== p.id || !(kind ? i.data?.kind === kind : i.negId || ['request', 'event', 'convert', 'option', 'faDeclare', 'path', 'long'].includes(i.type))); };

/** 구단에서 이 포지션을 맡는 선수가 모자라지 않는지 */
function depth(s: GameState) {
  const n = new Map<string, number>();
  for (const p of Object.values(s.players)) if (p.status === '프로' && p.nationality === KR && !serving(p) && !p.contract?.trainee) n.set(p.teamId! + p.pos, (n.get(p.teamId! + p.pos) ?? 0) + 1);
  return { free: (p: Player) => !!p.contract?.trainee || (n.get(p.teamId! + p.pos) ?? 0) > MIN_POS[p.pos], take: (p: Player) => { if (!p.contract?.trainee) n.set(p.teamId! + p.pos, (n.get(p.teamId! + p.pos) ?? 0) - 1); } };
}
const WISH: Record<number, number> = { 20: 0.08, 21: 0.15, 22: 0.2, 23: 0.24, 24: 0.28, 25: 0.32, 26: 0.4, 27: 0.6 };
/** 다른 선수의 결정. 자리를 잡은 선수일수록 미루고, 이듬해 메달 대회가 있으면 정상급 선수는 기다린다 */
function wants(s: GameState, p: Player): boolean {
  const a = ageOf(s, p), star = valueOvr(p) >= 70 && (s.year + 1) % 2 === 0;
  return hash01(`${s.id}${p.id}${s.year}go`) < (WISH[a] ?? 0) * (p.squad === '1군' ? 0.6 : 1.15) * (star ? 0.5 : 1);
}
/** 11월 20일: 상무 합격자를 발표한다 */
function pickSm(s: GameState) {
  const d = depth(s), club = new Map<string, number>(), can = (p: Player) => d.free(p) && (club.get(p.teamId!) ?? 0) < MIL.perClub;
  const mine = clients(s).filter((p) => p.mil === 'SM' && !planOff(s, p));
  const others = Object.values(s.players).filter((p) => p.status === '프로' && p.agencyId !== 'me' && p.contract && p.contract.startYear <= s.year && unserved(s, p) && ageOf(s, p) <= MIL.smAge && wants(s, p)).sort((a, b) => ageOf(s, b) - ageOf(s, a) || (a.id < b.id ? -1 : 1));
  const going = others.filter((p) => { if (!can(p)) return false; d.take(p); club.set(p.teamId!, (club.get(p.teamId!) ?? 0) + 1); return true; });
  const v = new Map([...mine, ...going].map((p) => [p.id, smScore(p) + (hash01(`${s.id}${p.id}${s.year}sm`) - 0.5) * 3])), pass: Player[] = [], cut = {} as Record<Group, number>;
  for (const k of Object.keys(MIL.seats) as Group[]) {
    const l = [...mine, ...going].filter((p) => groupOf(p) === k).sort((a, b) => v.get(b.id)! - v.get(a.id)!), ok = l.slice(0, MIL.seats[k]);
    pass.push(...ok); cut[k] = l.length > ok.length && ok.length ? Math.round(v.get(ok.at(-1)!.id)!) : 54;
  }
  s.mil = { ...s.mil!, cut, pass: { y: s.year, ids: pass.map((p) => p.id) } };
  for (const p of pass) p.mil = 'in';
  // 떨어진 선수 가운데 나이가 찼거나 자리를 잡지 못한 선수는 현역으로 간다
  for (const p of going) if (p.mil !== 'in' && (ageOf(s, p) >= 26 || (p.squad === '2군' && hash01(`${p.id}${s.year}army`) < 0.45))) p.mil = 'army';
  const top = [...pass].sort((a, b) => b.ovr - a.ovr).slice(0, 8);
  if (pass.length) addNews(s, '리그', `${teamShort('SM')}, ${s.year + 1}년 합격자 ${pass.length}명 발표`, `${top.map((p) => p.name).join(', ')}${pass.length > top.length ? ' 등' : ''}. 12월 1일에 입대해 퓨처스리그에서 뛴다.`);
  for (const p of mine) {
    const ok = p.mil === 'in'; if (!ok) delete p.mil;
    note(s, p, ok ? `${p.name}, 상무 합격` : `${p.name}, 상무 불합격`, ok ? '12월 1일에 입대합니다. 복무하는 동안 퓨처스리그에서 뛰며 실력을 이어 가고, 구단 계약은 멈췄다가 전역 뒤 이어집니다. 입대 전까지 선수 화면에서 취소할 수 있습니다.' : `지원자가 많아 이번에는 뽑히지 못했습니다. 11월 30일까지 현역 입대를 신청하거나 ${ageOf(s, p) < MIL.smAge ? '내년에 다시 지원할 수 있습니다' : '내년 12월 1일까지 미룰 수 있습니다. 상무 지원은 올해가 마지막이었습니다'}.`, true);
    addTrust(p, ok ? 2 : -0.5);
  }
}
/** 신청한 뒤에 신분이 바뀌어 상무에 갈 수 없게 된 경우 */
const planOff = (s: GameState, p: Player) => p.status !== '프로' || !p.contract || served(s, p) || serving(p) || ageOf(s, p) > MIL.smAge || !!p.faMarket;

/* ---------- 입대와 전역 ---------- */
export function enlist(s: GameState, p: Player, sm: boolean) {
  const until = addDays(s.date, MIL.days), c = p.nextContract ?? p.contract, back = Number(until.slice(0, 4));
  p.duty = { from: s.date, until, ...(sm ? { sm: true as const } : {}) };
  delete p.mil; delete p.called; delete p.favorUntil;
  if (p.status === '프로' && c) {
    p.squad = '2군'; p.contract = c; p.nextContract = null;
    // 계약이 남았으면 비우는 한 시즌만큼 미루고, 올해 끝나는 계약은 구단이 보류권을 가진 채 전역하는 해까지 같은 연봉으로 잇는다
    const was = c.endYear; c.endYear = was > s.year ? was + 1 : back; if (c.out) c.out = Math.max(back, c.out + 1);
  }
  for (const n of s.negotiations) if (n.playerId === p.id && n.status === '진행') n.status = '종료';
  drop(s, p);
  if (p.agencyId !== 'me') return;
  addNews(s, '선수', `${p.name}, ${sm ? `${teamShort('SM')} 입대` : '현역 입대'}`, `${fmtDate(until)}에 전역한다. ${sm ? '복무하는 동안 퓨처스리그에서 뛴다.' : '복무하는 동안 경기에는 나서지 않는다.'}${p.status === '프로' && p.contract ? ` ${josa(teamName(p.teamId), '과/와')} 맺은 계약은 멈췄다가 전역 뒤 ${p.contract.endYear}년까지 이어진다.` : ''}`, { playerId: p.id, mine: true });
}
/** 복무를 마친 선수를 돌려보낸다. 현역 복무로 떨어진 경기 감각은 몇 주에 걸쳐 돌아온다 */
export function discharge(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (!p.duty?.until || p.duty.until > s.date) continue;
    const sm = p.duty.sm; p.duty = { done: true, ...(sm ? { sm } : {}) };
    // 전역한 뒤의 성장은 새로 센다
    delete p.yr; if (!sm) p.form = -4;
    if (p.agencyId !== 'me') continue;
    addTrust(p, 2);
    addNews(s, '선수', `${p.name}, 군 복무를 마치고 복귀`, `${p.status === '프로' ? `${teamName(p.teamId)}에 합류한다. ` : ''}훈련과 경기 출전이 가능한 상태로 돌아왔다.`, { playerId: p.id });
    note(s, p, `${p.name}, 전역`, `병역을 마쳤습니다. ${p.status === '프로' && p.contract ? `${josa(teamName(p.teamId), '과/와')} 맺은 계약은 ${p.contract.endYear}년까지이고, 연봉과 수수료도 다시 들어옵니다.` : '이제 새 팀을 찾을 수 있습니다.'}`);
  }
}
function goArmy(s: GameState) {
  const d = depth(s); let n = 0;
  for (const p of Object.values(s.players)) {
    if (!unserved(s, p) || p.status === '아마추어') { if (p.mil) delete p.mil; continue; }
    const mine = p.agencyId === 'me', a = ageOf(s, p), last = a >= MIL.last, busy = !!p.faMarket || s.negotiations.some((x) => x.playerId === p.id && x.status === '진행' && x.kind === '해외');
    if (p.status === '해외') { delete p.mil; if (last) p.duty = { wait: true }; continue; }
    if (!p.mil && !last) continue;
    // 오래 미룬 선수는 전시근로역으로 넘어간다
    if (a >= 36) { p.duty = { done: true }; continue; }
    // FA나 해외 협상 중이면 한 해 늦춘다. 다른 구단이 그 포지션을 비울 수 없을 때도 같다
    if (busy || (!mine && a <= 30 && !p.mil && p.status === '프로' && !d.free(p))) { delete p.mil; if (last) p.duty = { wait: true }; continue; }
    if (!mine && p.status === '무소속') { if (last) p.duty = { done: true }; continue; }
    d.take(p); enlist(s, p, p.mil === 'in' && p.status === '프로'); n++;
  }
  s.inbox = s.inbox.filter((i) => i.data?.kind !== 'duty');
  if (n) addNews(s, '리그', `프로야구 선수 ${n}명 입대`, `상무와 현역을 합쳐 ${n}명이 병역을 시작했다. 2년 뒤 여름 소속 구단으로 돌아온다.`);
}
function note(s: GameState, p: Player, title: string, body: string, hi = false) {
  const it: InboxItem = { id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 40), playerId: p.id, title, body, ...(hi ? { data: { hi: 1 } } : {}), options: [{ id: 'open', label: '선수 화면 열기', primary: true }, { id: 'ok', label: '확인' }] };
  s.inbox.unshift(it);
}
/** 매일: 새해 안내, 가을 상담, 상무 발표, 입대 */
export function dutyDay(s: GameState) {
  ensureDuty(s);
  const md = s.date.slice(5), men = () => clients(s).filter((p) => unserved(s, p) && (p.status === '프로' || p.status === '무소속'));
  if (md === '01-02') for (const p of men()) if (ageOf(s, p) >= MIL.last) note(s, p, `${p.name}, 올해가 입대 마감`, `${ageOf(s, p)}세가 되어 더 미룰 수 없습니다. ${fmtDate(`${s.year}-${MIL.go}`)}에 현역으로 입대합니다. 그 전에 올림픽이나 아시안게임에서 병역 특례를 받으면 입대하지 않습니다.`, true);
  if (md === MIL.ask) for (const p of men()) if (!p.mil && !p.faMarket && ageOf(s, p) >= 22) push(s, p, 'duty', {});
  if (md === MIL.pick) pickSm(s);
  if (md === MIL.go) goArmy(s);
}
/** 상무에서 뛰고 있는 선수 */
export const smMen = (s: GameState) => Object.values(s.players).filter((p) => p.duty?.sm && serving(p)).sort((a, b) => b.ovr - a.ovr);
/** 선수 화면과 상담에 쓰는 병역 상태 */
export function dutyText(s: GameState, p: Player): string | null {
  if (p.nationality !== KR || p.status === '은퇴') return null;
  const d = p.duty;
  if (d?.until) return `${d.sm ? `${teamShort('SM')}에서 복무 중` : '현역 복무 중'}, ${fmtDate(d.until)} 전역`;
  if (d?.medal) return `병역 특례 (${d.medal})`;
  if (served(s, p)) return d?.sm ? `군필 (${teamShort('SM')})` : '군필';
  if (p.status === '해외') return '미필, 해외 활동으로 연기 중';
  if (p.mil) return p.mil === 'in' ? `${teamShort('SM')} 합격, 12월 1일 입대` : p.mil === 'SM' ? `${teamShort('SM')} 지원함` : `${nextGo(s)} 현역 입대 예정`;
  return `미필, ${Math.max(s.year, p.birthYear + MIL.last)}년 12월 1일까지 입대`;
}
