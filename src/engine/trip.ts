/**
 * 해외 진출 이력과 국내 복귀 자격. 계약을 다루는 모든 곳이 canSign 하나로 자격을 확인한다.
 * 포스팅: 원소속 구단이 보류권을 갖고, 임의해지 1년 뒤 복귀를 신청한다. FA·방출: 모든 구단과 협상한다.
 * 해외 직행: 해외 계약이 끝난 날부터 2년 동안 국내 계약 금지, 그 뒤 신인 드래프트, 계약금 없이 최저 연봉. 미지명: 유예 없이 드래프트.
 */
import { ENV, envOps } from './data/env';
import type { FaGrade, GameState, OsTrip, Player, TripKind } from './types';
import { teamName } from './data/teams';
import { leagueOf } from './data/overseas';
import { addDays, addNews, addYears, ageOf, clamp, diffDays, fmtDate, josa, onDuty, won } from './util';
import { era, ops } from './stats';
import { keepTeam } from './clubs';
import { MIN_SALARY } from './data/config';
import { quotaBlock } from './fa';

export const TRIPS: Record<TripKind, { name: string; rule: string }> = {
  posting: { name: '포스팅 진출', rule: '원소속 구단이 보류권을 갖고 있어 그 구단으로만 돌아올 수 있습니다. 돌아온 뒤 4시즌을 채우면 FA가 됩니다.' },
  fa: { name: 'FA 자격 진출', rule: '모든 국내 구단과 협상할 수 있고 계약금과 다년 계약도 가능합니다. 원소속이 아닌 구단은 FA 등급에 따라 보상합니다.' },
  direct: { name: '프로 입단 전 해외 직행', rule: '해외 계약이 끝난 날부터 2년 동안 국내 구단과 계약할 수 없습니다. 그 뒤 신인 드래프트에 나가며, 계약금 없이 첫해 최저 연봉을 받습니다.' },
  undrafted: { name: '드래프트 미지명 후 진출', rule: '유예기간 없이 다음 신인 드래프트에 나갈 수 있습니다.' },
  released: { name: '방출 후 진출', rule: '보류권이 사라진 자유계약선수라 모든 국내 구단과 바로 협상할 수 있습니다.' },
};
/** 해외 직행 선수의 유예 연수, 임의해지 뒤 복귀를 신청할 수 있는 연수, 드래프트 신청 기간, 해외 계약이 끝나는 날 */
export const BAN_YEARS = 2, FILE_YEARS = 1, APPLY = ['07-06', '08-14'] as const, EXPIRE = '11-08', DRAFT = '09-13';
/** 등급별 보상: 보호 선수 수, 보상 선수를 고를 때와 돈만 받을 때의 직전 연봉 배수 */
export const COMP: Record<FaGrade, { keep: number; with: number; cash: number; cool: number; pay: number }> = {
  A: { keep: 20, with: 2, cash: 3, cool: 8, pay: 0.92 }, B: { keep: 25, with: 1, cash: 2, cool: 4, pay: 0.96 }, C: { keep: 0, with: 0, cash: 1.5, cool: 2, pay: 0.98 },
};

/** 등급을 매기는 기준: 최근 3년 연봉의 평균 */
export const pay3 = (s: { year: number }, p: Player) => { const l = p.career.filter((c) => c.teamId && c.year > s.year - 3 && c.salary > 0).map((c) => c.salary); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : p.contract?.salary ?? 0; };
/**
 * 신규 FA는 떠나기 직전 구단 안과 리그 전체의 연봉 순위로 매기고, 만 35세 이상은 C다.
 * 두 번째 FA는 B, 세 번째부터는 C이며, 첫 FA가 C였던 선수는 두 번째에도 C다. FA와 다년 계약 중인 선수는 순위에서 뺀다.
 */
export function gradeOf(s: GameState, p: Player, from: string | undefined, pay: number, again: boolean): FaGrade {
  if (again) return (p.faN ?? 1) >= 2 || p.faG === 'C' ? 'C' : 'B';
  if (ageOf(s, p) >= 35) return 'C';
  let all = 1, own = 1;
  for (const q of Object.values(s.players)) if (q.status === '프로' && q.nationality === '대한민국' && q.id !== p.id && q.contract && q.contract.type !== 'FA' && q.contract.type !== '다년' && pay3(s, q) > pay) { all++; if (q.teamId === from) own++; }
  return own <= 3 && all <= 30 ? 'A' : own <= 10 && all <= 60 ? 'B' : 'C';
}
const homePay = (p: Player) => [...p.career].reverse().find((c) => c.teamId)?.salary ?? 0;
const homeClub = (p: Player) => p.teamId ?? p.homeTeam ?? p.formerTeam ?? [...p.career].reverse().find((c) => c.teamId)?.teamId ?? undefined;
const wasPro = (p: Player) => !!p.service || !!p.entry || !!p.draft || p.career.some((c) => c.teamId);

/** 이 기능이 생기기 전에 나간 선수의 유형. 남아 있는 기록으로 되살리고, 분명하지 않으면 선수에게 유리한 쪽으로 본다 */
function guess(s: GameState, p: Player): OsTrip | undefined {
  if (p.status !== '해외' || p.nationality !== '대한민국') return undefined;
  const from = p.homeTeam ?? (wasPro(p) ? homeClub(p) : undefined), type = p.contract?.type, first = p.career.find((c) => c.overseas)?.year;
  const k: TripKind = from ? (type === '해외' ? 'posting' : p.hadFa || p.service >= 8 ? 'fa' : 'released') : type === '해외' ? 'direct' : 'undrafted', pay = homePay(p);
  return { k, d: first ? `${first - 1}-12-01` : p.contract?.signedOn ?? s.date, est: true, ...(from ? { from } : {}), ...(k === 'fa' ? { grade: gradeOf(s, p, from, pay, false), pay } : {}) };
}
/** 아직 국내로 돌아오지 않은 해외 진출 이력 */
export function tripOf(s: GameState, p: Player): OsTrip | undefined { return p.trip ? (p.trip.back ? undefined : p.trip) : guess(s, p); }
/** 이전 저장: 해외에서 뛰는 선수의 유형을 기록해 둔다 */
export function ensureTrips(s: GameState) { for (const p of Object.values(s.players)) if (!p.trip || (p.trip.back && p.status === '해외')) { delete p.trip; const t = guess(s, p); if (t) p.trip = t; } }

/** 해외 구단과 계약하기 직전에 부른다. 해외에서 해외로 옮기면 처음 나갈 때의 유형을 이어 간다 */
export function openTrip(s: GameState, p: Player) {
  if (p.nationality !== '대한민국') return;
  const now = tripOf(s, p);
  if (now) { p.trip = now; for (const k of ['end', 'req', 'go', 'waive'] as const) delete now[k]; return; }
  const k: TripKind = p.status === '아마추어' ? 'direct' : p.status === '프로' ? 'posting' : p.faMarket ? 'fa' : wasPro(p) ? 'released' : p.turned ? 'direct' : 'undrafted';
  const from = k === 'direct' || k === 'undrafted' ? undefined : homeClub(p), pay = p.fa?.pay ?? p.contract?.salary ?? homePay(p);
  p.trip = { k, d: s.date, ...(from ? { from } : {}), ...(k === 'fa' ? { grade: p.fa?.grade ?? gradeOf(s, p, from, pay3(s, p) || pay, p.hadFa), pay } : {}) };
}
/** 해외 계약이 끝난 날. 유예기간은 입국일이 아니라 이날부터 센다 */
export function endTrip(s: GameState, p: Player) { const t = tripOf(s, p); if (t) { p.trip = t; t.end = s.date; delete t.req; } }
/** 국내 구단과 계약하면 이력을 닫는다. 포스팅과 FA로 나갔던 선수는 다시 4시즌을 채워야 FA가 된다 */
export function closeTrip(s: GameState, p: Player): OsTrip | undefined {
  const t = tripOf(s, p); if (!t) return undefined;
  p.trip = t; t.back = s.date; delete t.go;
  if (t.k === 'posting' || t.k === 'fa') { p.hadFa = true; p.faService = 0; delete p.faDays; }
  return t;
}

export type HomeStatus = '복귀 가능' | '원소속 구단 협상 필요' | '신인 드래프트 참가 필요' | '복귀 유예기간' | '해외 계약 진행 중';
export interface HomeRule { t: OsTrip; status: HomeStatus; /** 해외 계약이 끝나는(끝난) 날 */ end: string; /** 국내 구단과 계약하거나 드래프트에 나갈 수 있는 첫날 */ open: string; left: number; /** 보류권을 가진 구단 */ holder: string | null; draft: boolean; /** 이미 지명한 구단 */ picked: string | null }
export function homeRule(s: GameState, p: Player): HomeRule | null {
  const t = tripOf(s, p);
  if (!t || p.nationality !== '대한민국' || p.status === '은퇴' || p.status === '프로') return null;
  const away = p.status === '해외', end = away ? `${p.contract?.endYear ?? s.year}-${EXPIRE}` : t.end ?? s.date;
  const holder = t.k === 'posting' && !t.free ? t.from ?? null : null, picked = p.status === '아마추어' ? p.draft?.teamId ?? null : null, draft = (t.k === 'direct' || t.k === 'undrafted') && !t.free && !picked;
  const wait = t.k === 'direct' && !t.free && !picked ? addYears(end, BAN_YEARS) : holder ? addYears(t.d, FILE_YEARS) : end, open = wait > end ? wait : end;
  const status: HomeStatus = away ? '해외 계약 진행 중' : s.date < open ? '복귀 유예기간' : holder ? '원소속 구단 협상 필요' : draft ? '신인 드래프트 참가 필요' : '복귀 가능';
  return { t, status, end, open, left: Math.max(0, diffDays(s.date, open)), holder, draft, picked };
}
/** 이 국내 구단이 지금 이 선수와 계약할 수 없는 까닭. 화면과 계약 처리에 함께 쓴다 */
export function signBlock(s: GameState, p: Player, teamId: string): string | null {
  const r = homeRule(s, p);
  if (!r) return quotaBlock(s, p, teamId);
  if (r.picked) return r.picked === teamId ? null : '지명한 구단과만 계약 가능';
  if (r.status === '복귀 가능') return null;
  if (r.status === '해외 계약 진행 중') return '해외 계약 진행 중';
  if (r.status === '복귀 유예기간') return `${fmtDate(r.open)}까지 국내 계약 제한`;
  if (r.draft) return '신인 드래프트 참가 필요';
  return teamId !== r.holder ? `${teamName(r.holder)}의 보류권` : p.agencyId === 'me' && !r.t.req ? '임의해지 복귀 신청 필요' : null;
}
/** 아마추어에서 해외로 바로 나가 아직 도전을 이어 가는 선수 */
export const pioneer = (p: Player) => !!p.trip && !p.trip.back && !p.trip.free && p.trip.go !== 'home' && (p.trip.k === 'direct' || p.trip.k === 'undrafted');
export const canSign = (s: GameState, p: Player, teamId: string) => !signBlock(s, p, teamId);
/** 계약금 없이 최저 연봉으로만 첫 계약을 맺는 선수 */
export const capped = (p: Player) => p.trip?.k === 'direct' && !p.trip.back && p.status !== '해외';
/** 이 해의 드래프트에 나갈 수 있는지. 직행 선수는 드래프트 날까지 유예가 끝나야 한다 */
export function draftReady(s: GameState, p: Player, year = s.year): boolean {
  const r = homeRule(s, p);
  return !!r && r.draft && p.status === '무소속' && r.open <= `${year}-${DRAFT}`;
}
/** 신청 내역과 관계없이 드래프트에서 지명할 수 없는 선수를 막는다 */
export const draftBarred = (p: Player, year: number) => !!p.trip && !p.trip.back && (p.trip.free || (p.trip.k !== 'direct' && p.trip.k !== 'undrafted') || !p.trip.end || (p.trip.k === 'direct' && addYears(p.trip.end, BAN_YEARS) > `${year}-${DRAFT}`));
/** 자격을 기다리는 선수는 소속팀이 없어도 은퇴하지 않는다 */
export const waitsHome = (s: GameState, p: Player) => { const r = homeRule(s, p); return !!r && ageOf(s, p) <= 32 && (r.status === '복귀 유예기간' || r.status === '신인 드래프트 참가 필요'); };

/** 소식에 쓰는 자격 설명 */
export function homeLine(s: GameState, p: Player): string {
  const r = homeRule(s, p); if (!r) return '국내 구단과 해외 구단 모두 협상할 수 있다.';
  if (r.status === '복귀 유예기간') return `국내 구단과는 ${fmtDate(r.open)}부터 ${r.draft ? '신인 드래프트를 거쳐 ' : ''}계약할 수 있고, 해외 구단과는 바로 협상할 수 있다.`;
  if (r.holder) return `국내에서는 보류권을 가진 ${teamName(r.holder)}하고만 협상할 수 있다. 다른 해외 구단과의 협상도 가능하다.`;
  if (r.draft) return '국내에서 뛰려면 신인 드래프트에 나가야 한다. 다른 해외 구단과는 바로 협상할 수 있다.';
  return '국내 구단과 해외 구단 모두 협상할 수 있다.';
}

/* ---------- 구단이 보는 해외파 ---------- */
/** 나이, OVR, 포지션 수요는 구단 평가식에 이미 들어 있다. 여기서는 해외 성적, 부상, 이름값을 더한다 */
export function homeParts(s: GameState, p: Player): { name: string; v: number; text: string }[] {
  const c = [...p.career].reverse().find((x) => x.overseas), out: { name: string; v: number; text: string }[] = [];
  const bat = c?.osBat && c.osBat.pa >= 150 ? c.osBat : undefined, pit = c?.osPit && c.osPit.outs >= 90 ? c.osPit : undefined, L = leagueOf(c?.overseas);
  if (bat || pit) { const q = bat ? clamp((ops(bat) - envOps(ENV[L?.id ?? 'KBO']) + 0.03) * 60, -5, 10) : clamp((ENV[L?.id ?? 'KBO'].era + 0.3 - era(pit!)) * 4, -5, 10); out.push({ name: '해외 1군 성적', v: Math.round(q + 2), text: `${L?.name ?? '해외'} ${bat ? `OPS ${ops(bat).toFixed(3)}` : `ERA ${era(pit!).toFixed(2)}`}` }); }
  else { const b = c?.minorBat, t = c?.minorPit, q = b && b.pa >= 100 ? clamp((ops(b) - 0.72) * 30, -4, 5) : t && t.outs >= 60 ? clamp((4.3 - era(t)) * 2, -4, 5) : -2; out.push({ name: c?.minorBat || c?.minorPit || p.minor?.at ? '해외 하부리그 성적' : '해외 성적', v: Math.round(q), text: b && b.pa >= 100 ? `OPS ${ops(b).toFixed(3)}` : t && t.outs >= 60 ? `ERA ${era(t).toFixed(2)}` : '출전 기록이 적음' }); }
  const days = p.injuries.filter((x) => x.from >= addDays(s.date, -730)).reduce((n, x) => n + x.days, 0);
  out.push({ name: '부상 이력', v: -Math.round(clamp(days / 25, 0, 10)), text: days ? `최근 2년 ${days}일 이탈` : '최근 2년 큰 부상 없음' }, { name: '시장 가치와 이름값', v: Math.round(clamp((p.fame - 30) / 10, -1, 6)), text: `인지도 ${p.fame}` });
  return out;
}
export const homeEdge = (s: GameState, p: Player) => (tripOf(s, p) && p.status !== '프로' ? homeParts(s, p).reduce((n, x) => n + x.v, 0) : 0);

/* ---------- FA 보상 ---------- */
/** 원소속이 아닌 구단이 이 선수를 데려갈 때 내야 하는 보상 등급 */
export const compOf = (s: GameState, p: Player, teamId: string): FaGrade | null => { const t = tripOf(s, p); if (!t) return p.fa && p.status !== '프로' && p.status !== '해외' && p.fa.from !== teamId && !leagueOf(teamId) ? p.fa.grade : null; return t.k === 'fa' && t.grade && t.from && t.from !== teamId && !leagueOf(teamId) ? t.grade : null; };
/** 구단이 매기는 보호 순서. 젊은 선수는 성장 여지를 함께 본다 */
const keepValue = (s: GameState, p: Player) => { const a = ageOf(s, p); return p.ovr + Math.max(0, p.pot - p.ovr) * (a <= 23 ? 0.85 : a <= 26 ? 0.5 : 0.2) - Math.max(0, a - 30) * 0.6; };
/** 보호 명단 밖에서 데려갈 만한 선수. 우리 선수는 사용자의 승인 없이 옮기지 않으므로 대상이 아니다 */
export function compPick(s: GameState, p: Player, from: string, to: string, g: FaGrade): Player | null {
  if (!COMP[g].keep) return null;
  // 외국인, 군 복무 중인 선수, 올겨울 계약한 FA, 올해 보상 선수로 온 선수는 처음부터 대상이 아니다
  const list = Object.values(s.players).filter((q) => q.teamId === to && q.status === '프로' && q.id !== p.id && q.nationality === '대한민국' && !onDuty(s, q) && !(q.contract?.type === 'FA' && q.contract.signedOn > addDays(s.date, -120)) && !(q.compAt && q.compAt > addDays(s.date, -120))).sort((a, b) => keepValue(s, b) - keepValue(s, a)).slice(COMP[g].keep)
    .filter((q) => q.agencyId !== 'me' && q.contract && !q.contract.trainee && !q.nextContract && !q.injury && q.contract.startYear <= s.year && !s.negotiations.some((n) => n.playerId === q.id && n.status === '진행'));
  const q = list[0]; if (!q) return null;
  const same = Object.values(s.players).filter((x) => x.teamId === from && x.status === '프로' && x.pos === q.pos).map((x) => x.ovr).sort((a, b) => b - a);
  return q.ovr >= (same[q.pos === 'SP' || q.pos === 'RP' ? 7 : 2] ?? 0) ? q : null;
}
/** 다른 구단이 FA로 나갔던 선수를 데려오면 원소속 구단에 보상한다. 구단 사이의 거래라 우리 회사의 돈은 움직이지 않는다 */
function compensate(s: GameState, p: Player, teamId: string) {
  const g = compOf(s, p, teamId); if (!g) return;
  const t = (tripOf(s, p) ?? p.fa)!, C = COMP[g], q = compPick(s, p, t.from!, teamId, g), pay = Math.max(MIN_SALARY, t.pay ?? 0) * (q ? C.with : C.cash);
  if (q) { keepTeam(s, q); q.teamId = t.from!; q.contract!.teamId = t.from!; q.squad = '2군'; q.compAt = s.date; }
  addNews(s, '계약', `${teamName(t.from)}, ${p.name}의 FA 보상 ${q ? `선수로 ${q.name} 지명` : '금액 수령'}`, `${josa(teamName(teamId), '이/가')} ${g}등급 FA였던 ${josa(p.name, '을/를')} 영입해 ${won(pay)}${q ? `과 보호 명단 밖의 ${q.pos} ${josa(q.name, '을/를')}` : '을'} 보상한다.`, { playerId: q?.id ?? p.id, teamId: t.from });
}
/** 국내 구단과 계약할 때 한 번 부른다: 보상, 이력 정리, 복귀 업무 마감 */
export function landHome(s: GameState, p: Player, teamId: string): OsTrip | undefined {
  compensate(s, p, teamId);
  if (!tripOf(s, p)) return undefined;
  closeCase(s, p, '복귀 완료', `${josa(teamName(teamId), '과/와')} 계약해 국내로 돌아왔습니다.`);
  return closeTrip(s, p);
}
/** 소속팀이 없던 선수가 다시 해외 구단과 계약해 복귀 업무가 끝난다 */
export function closeCase(s: GameState, p: Player, res: '복귀 완료' | '해외 잔류' | '종료', out: string) {
  for (const c of s.homes ?? []) if (c.pid === p.id && !c.end) { c.end = s.date; c.res = res; c.out = out; delete c.fail; c.log.unshift({ d: s.date, t: out }); }
}
