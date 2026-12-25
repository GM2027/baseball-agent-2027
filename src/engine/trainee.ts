/**
 * 육성선수: 정식 선수로 등록되지 않아 1군 경기에 나설 수 없다.
 * 정식 전환은 공개된 능력치와 2군 성적으로 구단이 판단하고, 새 조건은 사용자가 승인해야 확정된다.
 */
import type { GameState, InboxItem, Player } from './types';
import { storyRelease } from './story';
import { MIN_SALARY } from './data/config';
import { TEAMS, teamName } from './data/teams';
import { addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, clients, diffDays, fmtShort, hash01, josa, nextId, tidy, won } from './util';
import { marketOvr, marketSalary } from './value';
import { activeContract, activeNeg, depthOf, signTrainee } from './negotiation';
import { stageForm, stageText } from './gems';
import { addClubSat, clubRel } from './relations';
import { note } from './report';
import { toFree } from './draft';
import type { Result } from './recruiting';

const no = (msg: string): Result => ({ ok: false, msg });
export const isTrainee = (p: Player) => p.status === '프로' && !!p.contract?.trainee;
/** 육성선수로 입단한 해와 구단. 기록을 남기기 전에 입단한 선수는 지금 계약과 전환 소식에서 찾는다 */
export function devOf(s: GameState, p: Player): { year: number; teamId: string } | null {
  if (p.draft || p.entry) return p.entry ?? null;
  if (p.contract?.trainee || p.contract?.prep) return { year: Number(p.contract.signedOn.slice(0, 4)), teamId: p.contract.teamId };
  const n = s.news.find((x) => x.playerId === p.id && x.title.endsWith('정식 선수로 전환')), at = p.story?.find((x) => x.k === 'pro')?.d ?? n?.date;
  return n?.teamId && at ? { year: Number(at.slice(0, 4)), teamId: n.teamId } : null;
}
export const TRAINEE_DAYS = 60, ASK_GAP = 30;
/** 밸런스 설정값: 구단이 함께 데리고 있는 육성선수(우리 선수 제외)의 최대 수 */
export const DEV_MAX = 5;
const npcDev = (p: Player) => p.agencyId !== 'me' && isTrainee(p);
export function devCount(s: GameState): Record<string, number> {
  const n: Record<string, number> = {};
  for (const p of Object.values(s.players)) if (npcDev(p)) n[p.teamId!] = (n[p.teamId!] ?? 0) + 1;
  return n;
}
const FORM_OK = 0.3;

const gapOf = (s: GameState, p: Player) => marketOvr(p) - depthOf(s, p, p.teamId!).depth;
/** 구단이 보는 기준. 모두 화면에 보이는 정보다 */
export function convertChecks(s: GameState, p: Player): { name: string; ok: boolean; text: string }[] {
  const bar = depthOf(s, p, p.teamId!).depth, f = stageForm(p), days = diffDays(p.contract!.signedOn, s.date);
  return [
    { name: '1군 후보 수준의 실력', ok: gapOf(s, p) >= 0, text: `OVR ${p.ovr}, 구단의 같은 포지션 후보 기준 ${Math.round(bar)}` },
    { name: '2군 성적', ok: f !== null && f >= FORM_OK, text: stageText(p) || '올해 기록이 아직 없습니다' },
    { name: `입단 후 ${TRAINEE_DAYS}일`, ok: days >= TRAINEE_DAYS, text: days >= TRAINEE_DAYS ? '채웠습니다' : `${fmtShort(addDays(p.contract!.signedOn, TRAINEE_DAYS))}부터` },
  ];
}
/** 구단이 정식 전환에 동의할 확률 */
export const convertOdds = (s: GameState, p: Player) => clamp(0.4 + gapOf(s, p) * 0.07 + clamp(stageForm(p) ?? -0.4, -1.5, 1.5) * 0.16 + (clubRel(s, p.teamId!) - 50) / 250, 0.03, 0.95);
const waiting = (s: GameState, p: Player) => s.inbox.some((i) => i.type === 'convert' && i.playerId === p.id);
export function convertBlock(s: GameState, p: Player): string | null {
  if (p.agencyId !== 'me' || !isTrainee(p)) return '육성선수만 가능';
  if (waiting(s, p)) return '구단의 답이 도착함';
  if (p.duty?.until) return '군 복무 중';
  if (!activeContract(s, p)) return '계약 기간이 아님';
  if (diffDays(p.contract!.signedOn, s.date) < TRAINEE_DAYS) return `${fmtShort(addDays(p.contract!.signedOn, TRAINEE_DAYS))}부터`;
  if (p.convertAt && diffDays(p.convertAt, s.date) < ASK_GAP) return `${fmtShort(addDays(p.convertAt, ASK_GAP))}부터`;
  return p.injury ? '부상 중' : s.agency.ap < 2 ? '활동력 부족' : null;
}
/** 정식 선수가 되면 받을 연봉 */
const newSalary = (s: GameState, p: Player) => Math.max(MIN_SALARY + 300, tidy(marketSalary(s, p) * 0.6), p.contract!.salary);
function offer(s: GameState, p: Player) {
  const salary = newSalary(s, p), it: InboxItem = {
    id: nextId(s, 'i'), type: 'convert', blocking: false, date: s.date, expires: addDays(s.date, 30), playerId: p.id, amount: salary, title: `${teamName(p.teamId)}, ${p.name} 정식 선수 전환 제안`,
    body: `연봉을 ${won(p.contract!.salary)}에서 ${won(salary)}으로 바꾸고 정식 선수로 등록합니다. 계약은 ${p.contract!.endYear}년까지 그대로입니다. 전환하면 1군 경기에 나설 수 있습니다.`,
    options: [{ id: 'accept', label: '전환 승인', primary: true }, { id: 'decline', label: '거절' }],
  };
  s.inbox.unshift(it);
}
/** 구단에 정식 전환을 요청한다. 활동력 2 */
export function askConvert(s: GameState, pid: string): Result {
  const p = s.players[pid], b = p ? convertBlock(s, p) : '선수를 찾을 수 없습니다.';
  if (b) return no(b);
  s.agency.ap -= 2; p.convertAt = s.date;
  if (chance(s, convertOdds(s, p))) { offer(s, p); return { ok: true, msg: `${josa(teamName(p.teamId), '이/가')} 정식 전환에 동의했습니다. 처리할 일에서 새 연봉을 확인하고 승인하세요.` }; }
  const miss = convertChecks(s, p).filter((x) => !x.ok).map((x) => x.name);
  return { ok: true, msg: `${josa(teamName(p.teamId), '은/는')} 아직 이르다고 답했습니다. ${miss.length ? `더 보여 줄 것: ${miss.join(', ')}` : '한 달 뒤 다시 요청할 수 있습니다.'}` };
}
function formal(p: Player, salary: number) {
  const c = p.contract!; c.salary = salary; delete c.trainee; delete p.convertAt;
  if (c.type === '육성') c.type = '입단';
}
export function resolveConvert(s: GameState, p: Player, it: InboxItem, opt: string): string {
  if (!isTrainee(p) || !activeContract(s, p)) return '그사이 계약 상태가 바뀌어 제안이 사라졌습니다.';
  if (opt !== 'accept') return '정식 전환 제안을 거절했습니다.';
  const dev = devOf(s, p); if (dev) p.entry = dev;
  formal(p, it.amount!);
  addTrust(p, 7); addClubSat(p, 6); addReputation(s, 0.5);
  addNews(s, '계약', `${p.name}, ${teamName(p.teamId)} 정식 선수로 전환`, `육성선수로 입단해 정식 선수가 됐다. 연봉은 ${won(it.amount!)}이다.`, { playerId: p.id, teamId: p.teamId!, mine: true, ev: 'contract_success' });
  return `${josa(p.name, '이/가')} 정식 선수가 됐습니다. 이제 1군 경기에 나설 수 있습니다.`;
}

/** 우리 소속이 아닌 육성선수: 시즌 중에는 같은 기준으로 정식 선수가 되고, 육성선수가 없는 구단은 소속팀 없는 어린 선수를 한 달에 둘까지 데려간다 */
function othersMonthly(s: GameState, m: number) {
  if (m >= 3 && m <= 9) for (const p of Object.values(s.players)) {
    if (!npcDev(p) || p.injury || p.duty?.until || !activeContract(s, p) || !convertChecks(s, p).every((x) => x.ok) || !chance(s, 0.5)) continue;
    formal(p, newSalary(s, p));
    addNews(s, '계약', `${p.name}, ${teamName(p.teamId)} 정식 선수로 전환`, `육성선수로 입단해 정식 선수가 됐다. 연봉은 ${won(p.contract!.salary)}이다.`, { playerId: p.id, teamId: p.teamId! });
  }
  if (m > 10) return;
  const n = devCount(s), clubs = TEAMS.filter((t) => !n[t.id]).slice(0, 2);
  if (!clubs.length) return;
  const seen = new Set(s.finds.map((f) => f.pid));
  // 사용자가 발굴했거나 지켜보는 선수, 드래프트에 다시 나가는 선수는 건드리지 않는다
  const free = Object.values(s.players).filter((p) => p.status === '무소속' && p.agencyId !== 'me' && p.nationality === '대한민국' && !p.draft && !p.service && !p.career.length && !p.faMarket && !p.retry && !p.trip && !p.promised && !p.shortlist && !seen.has(p.id) && ageOf(s, p) <= 25).sort((a, b) => b.ovr - a.ovr);
  for (const t of clubs) { const p = free.shift(); if (p) signTrainee(s, p, t.id, m >= 8 ? s.year + 1 : s.year); }
}
/** 매달 1일: 기준을 채운 육성선수에게 구단이 먼저 제안하고, 10월에는 방출 대상을 알린다 */
export function monthlyTrainees(s: GameState) {
  const m = Number(s.date.slice(5, 7));
  othersMonthly(s, m);
  for (const p of clients(s)) {
    if (!isTrainee(p) || !activeContract(s, p) || p.duty?.until) continue;
    if (m >= 3 && m <= 9 && !waiting(s, p) && !p.injury && convertChecks(s, p).every((x) => x.ok) && chance(s, 0.5)) offer(s, p);
    if (m === 10 && p.contract!.endYear === s.year && gapOf(s, p) < -4 && (stageForm(p) ?? 0) < FORM_OK) {
      s.done[`cut:${p.id}:${s.year}`] = true;
      s.inbox.unshift({
        id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: `${s.year}-11-06`, playerId: p.id, title: `${p.name}, 재계약 불투명`,
        body: `${josa(teamName(p.teamId), '이/가')} 육성선수 계약을 이어갈지 고민하고 있습니다. 11월 6일에 방출될 수 있습니다. 방출되면 새 팀을 찾을 수 있습니다.`,
        options: [{ id: 'open', label: '선수 화면 열기', primary: true }, { id: 'ok', label: '확인' }],
      });
    }
  }
}
function release(s: GameState, p: Player, title: string, body: string) {
  const club = p.teamId!;
  for (const n of s.negotiations) if (n.playerId === p.id && n.status === '진행') n.status = '종료';
  s.inbox = s.inbox.filter((i) => !(i.playerId === p.id && (i.negId || i.type === 'convert')));
  toFree(s, p); delete p.convertAt; delete p.job; p.regDays = 0;
  note(s, 'released', p, teamName(club));
  addNews(s, '계약', title, body, { playerId: p.id, teamId: club, mine: true });
}
/** 11월 6일: 10월에 알린 육성선수를 방출한다. 그사이 전환되거나 재계약했으면 남는다 */
export function cutTrainees(s: GameState) {
  for (const p of clients(s)) if (s.done[`cut:${p.id}:${s.year}`] && isTrainee(p) && !p.duty?.until && p.contract!.endYear === s.year && !p.nextContract)
    release(s, p, `${teamName(p.teamId)}, ${p.name} 방출`, '육성선수 계약을 연장하지 않기로 했다. 선수 화면에서 새 팀을 찾을 수 있다.');
  // 다른 육성선수도 세 해 안에 자리를 잡지 못하거나 나이가 차면 팀을 떠난다
  for (const p of Object.values(s.players)) if (npcDev(p) && !p.duty?.until && p.contract!.startYear <= s.year && p.contract!.endYear === s.year && !p.nextContract && (ageOf(s, p) >= 25 || s.year - (p.entry?.year ?? s.year) >= 3 || hash01(`${p.id}${s.year}cut`) < 0.4)) { storyRelease(s, p); toFree(s, p); }
}

/* ---------- 우리가 요청하는 방출 ---------- */
/** 구단이 놓아줄 확률. 육성선수는 언제나 받아들인다 */
export const releaseOdds = (s: GameState, p: Player) => (isTrainee(p) ? 1 : clamp(0.45 - gapOf(s, p) * 0.05, 0.1, 0.85));
export function releaseBlock(s: GameState, p: Player): string | null {
  if (p.agencyId !== 'me' || p.status !== '프로' || p.nationality !== '대한민국' || !p.contract || !activeContract(s, p)) return '구단과 계약 중인 선수만 가능';
  if (p.duty?.until) return '군 복무 중';
  if (p.squad !== '2군') return '2군 선수만 가능';
  if (p.bat || p.pit) return '올해 1군 기록이 있어 시즌 뒤에 가능';
  if (p.nextContract || activeNeg(s, p.id)) return '진행 중인 계약이 있음';
  if (p.releaseAt && diffDays(p.releaseAt, s.date) < 60) return `${fmtShort(addDays(p.releaseAt, 60))}부터`;
  return s.agency.ap < 1 ? '활동력 부족' : null;
}
/** 구단에 방출을 요청한다. 활동력 1. 화면에서 한 번 더 확인한 뒤에만 부른다 */
export function askRelease(s: GameState, pid: string): Result {
  const p = s.players[pid], b = p ? releaseBlock(s, p) : '선수를 찾을 수 없습니다.';
  if (b) return no(b);
  s.agency.ap--; p.releaseAt = s.date;
  const club = teamName(p.teamId);
  if (!chance(s, releaseOdds(s, p))) return { ok: true, msg: `${josa(club, '은/는')} ${josa(p.name, '을/를')} 놓아줄 수 없다고 답했습니다. 60일 뒤 다시 요청할 수 있습니다.` };
  release(s, p, `${club}, ${p.name} 방출`, '에이전시의 요청으로 계약을 끝냈다. 새 구단을 찾는다.');
  delete p.releaseAt;
  return { ok: true, msg: `${josa(p.name, '이/가')} 방출돼 무소속이 됐습니다. 선수 화면의 재취업에서 새 팀을 찾으세요.` };
}
