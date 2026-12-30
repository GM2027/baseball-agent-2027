/**
 * 업무 센터의 엔진: 선수, 구단, 기업, 회사의 일을 접수해 검토하고, 대응 방법을 골라 협의하고, 답을 받아 마무리한다.
 * 사용자가 고르기 전에는 비용도 약속도 생기지 않는다. 중요한 합의는 마지막에 한 번 더 승인을 받는다.
 * 출전과 기용은 구단이 정하고, 우리는 뜻을 전할 뿐이다.
 */
import type { CrewRole, GameState, Player, TaskImg, Work, WorkState } from './types';
import { WORKS } from './data/works';
import { SEASON, TASKS, type WorkDef, type WorkFx } from './data/workdef';
import { FITS, PLAINS, WAY, WAYS, type Way } from './data/ways';
import { doing } from './data/progress';
import { TEAMS, teamName } from './data/teams';
import { clubInterest, roleOf } from './negotiation';
import { addBiz, adsOf, adNext, bizOf, offerAd } from './ads';
import { ctxOf, firmOf } from './events';
import { outlook } from './overseas';
import { canPay, monthlyCosts, post } from './finance';
import { effect } from './founding';
import type { Result } from './recruiting';
import { addClubSat, addDealSat, addSat, fairSalary, playShare, yearPay } from './relations';
import { addBond, addClubRel, clubRel, tagTalk } from './desk';
import { addMedia, mediaName, mediaOf } from './press';
import { crewOf, crewRoom, CREW, reviewDays, staffFor } from './crew';
import { gain, levelOf, OPEN_AT, originOf } from './skill';
import { convertChecks } from './trainee';
import { optionText } from './options';
import { faLeft, marketSalary } from './value';
import { addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, clients, diffDays, fmtShort, hash01, josa, nextId, rnd, shuffle, teamSkill, tidy, won, incOf } from './util';

const no = (msg: string): Result => ({ ok: false, msg });
const DEF = new Map(WORKS.map((w) => [w.id, w]));
export const defOf = (w: Pick<Work, 'k'>): WorkDef => DEF.get(w.k) ?? WORKS[0];
/** 밸런스 설정값: 한 선수의 업무 간격, 같은 업무가 다시 생기는 간격, 회사 업무 간격, 보류로 늘어나는 기한, 남기는 기록 수, 협의 횟수 */
export const WORK = { gap: 40, every: 300, firm: 24, hold: 14, keep: 60, rounds: 3 };
/** 회사가 커지고 선수가 늘수록 함께 진행하는 일이 많아진다 */
export const workMax = (s: GameState) => Math.min(9, 2 + Math.floor(clients(s).length / 4) + Math.floor(s.agency.office / 2));
export const isOpen = (w: Work) => !w.end;
export const openWorks = (s: GameState) => (s.works ?? []).filter(isOpen);
export const HI = ['', '낮음', '보통', '높음'];
const MOOD: Record<Player['personality'], string> = { 야심: '더 큰 무대를 바라보는 만큼 분명한 답을 원합니다.', 성실: '묵묵히 참아 왔지만 이번에는 도움이 필요하다고 합니다.', 신중: '서두르지 말고 충분히 따져 보기를 바랍니다.', 의리: '오래 함께할 사람과 상의하고 싶어 합니다.', 다혈질: '답답함을 숨기지 않고 빠른 해결을 바랍니다.', 낙천: '크게 걱정하지는 않지만 함께 이야기하고 싶어 합니다.' };

/* ---------- 생기기 ---------- */
/** 접수할 때의 실제 상황. 저장해 두어 나중에 상황이 바뀌어도 이유를 알 수 있다 */
function scene(s: GameState, p: Player): string {
  const c = p.contract, on = (p.status === '프로' || p.status === '해외') && c, past = (s.works ?? []).find((w) => w.pid === p.id && w.end), how = past && { '해결 완료': '잘 풀렸고', '부분 해결': '절반쯤 풀렸고', '해결 실패': '아쉽게 끝났고' }[past.st as '해결 완료'];
  return [`${ageOf(s, p)}세 ${p.pos}, ${p.status === '프로' ? `${teamName(p.teamId)} ${p.squad}` : p.status === '해외' ? `${teamName(p.overseas ?? null)}` : p.status === '아마추어' ? p.school?.name ?? '아마추어' : p.indie ? '독립리그' : '무소속'} 소속입니다.`,
    on ? `연봉은 ${won(c.salary)}이고 계약은 ${c.endYear}년까지입니다.` : '', p.injury ? `${josa(p.injury.name, '으로/로')} 치료 중입니다.` : '', MOOD[p.personality], past && how ? `지난번 '${defOf(past).title}' 업무는 ${how}, 선수도 그 일을 기억합니다.` : ''].filter(Boolean).join(' ');
}
export function addWork(s: GameState, p: Player | null, k: string, from?: string): Work | null {
  const D = DEF.get(k); if (!D) return null;
  const x = (s.events ??= { at: {}, due: [] }), id = p?.id ?? ''; x.at[`${id}|w`] = s.date; x.at[`${id}|w:${k}`] = s.date;
  if (D.twin && p?.rel) p.rel.asked[D.twin] = s.date;
  const ad = p && (D.img === 'sponsorship' || k === 'imageTerms') ? adsOf(s, p.id).filter((a) => a.status === '진행').at(-1)?.name : undefined;
  const w: Work = { id: nextId(s, 'w'), k, pid: id, d: s.date, due: addDays(s.date, D.days * 2 + (D.hi === 3 ? 21 : 30)), hi: D.hi, st: '신규 의뢰', log: [{ d: s.date, t: from ? '앞선 업무에서 이어진 일입니다.' : p ? '선수가 업무를 맡겼습니다.' : '회사에서 처리할 일이 생겼습니다.' }], ...(p ? { x: scene(s, p) } : {}), ...(ad ? { brand: ad } : {}), ...(from ? { from } : {}) };
  s.works = [w, ...(s.works ?? [])];
  return w;
}
const fresh = (s: GameState, key: string, every: number) => { const d = s.events?.at[key]; return !d || diffDays(d, s.date) >= every; };
/** 중요도와 계절에 맞춰 고른다 */
function draw(s: GameState, l: WorkDef[]): WorkDef { const now = SEASON[Number(s.date.slice(5, 7))], v = (w: WorkDef) => w.hi * (now.includes(w.img) ? 2.5 : 1); let r = rnd(s) * l.reduce((n, w) => n + v(w), 0); return l.find((w) => (r -= v(w)) <= 0) ?? l[l.length - 1]; }
/** 월요일마다. 선수 요청과 상담이 함께 온 주에는 만들지 않는다. 중요한 일이 생기면 그 제목을 돌려준다 */
export function weeklyWorks(s: GameState): string | null {
  const mine = clients(s);
  if (!mine.length || openWorks(s).length >= workMax(s) || s.inbox.filter((i) => i.date === s.date && (i.type === 'request' || i.type === 'event')).length > 1) return null;
  if (fresh(s, '|w', WORK.firm) && diffDays(s.startDate, s.date) >= 28 && !openWorks(s).some((w) => !w.pid) && chance(s, 0.4)) {
    const f = firmOf(s), l = WORKS.filter((w) => w.firm?.(f, s) && fresh(s, `|w:${w.id}`, w.every ?? WORK.every));
    if (l.length) { const w = addWork(s, null, draw(s, l).id)!; return w.hi === 3 ? defOf(w).title : null; }
  }
  if (!chance(s, Math.min(0.8, 0.28 + mine.length * 0.04))) return null;
  for (const p of shuffle(s, mine)) {
    if (!p.rel || p.status === '은퇴' || p.duty?.until || !fresh(s, `${p.id}|w`, WORK.gap) || openWorks(s).some((w) => w.pid === p.id) || s.workDue?.some((d) => d.pid === p.id) || s.inbox.some((i) => i.playerId === p.id && (i.type === 'request' || i.type === 'event'))) continue;
    const c = ctxOf(s, p), l = WORKS.filter((w) => { const t = w.twin && p.rel!.asked[w.twin]; return !w.chain && !w.firm && fresh(s, `${p.id}|w:${w.id}`, w.every ?? WORK.every) && !(t && diffDays(t, s.date) < 150) && w.when(c, s, p); });
    if (!l.length) continue;
    const w = addWork(s, p, draw(s, l).id)!;
    return w.hi === 3 ? `${p.name}, ${defOf(w).title}` : null;
  }
  return null;
}
/** 앞선 업무에서 이어지는 일. 그사이 상황이 바뀌었으면 조용히 접는다 */
function chains(s: GameState, out: string[]) {
  if (!s.workDue?.length) return;
  const now = s.workDue.filter((d) => d.on <= s.date); if (!now.length) return;
  s.workDue = s.workDue.filter((d) => d.on > s.date);
  for (const d of now) {
    const p = s.players[d.pid], D = DEF.get(d.k);
    if (!p || !D || p.agencyId !== 'me' || !D.when(ctxOf(s, p), s, p)) continue;
    if (openWorks(s).some((w) => w.pid === p.id)) { s.workDue.push({ ...d, on: addDays(s.date, 7) }); continue; }
    addWork(s, p, d.k, d.from); if (D.hi === 3) out.push(`이어지는 업무: ${p.name}, ${D.title}`);
  }
}

/* ---------- 실제 자료 ---------- */
/** 추가 정보 확인으로 알게 되는 내용. 저장된 계약과 기록만 쓴다 */
export function facts(s: GameState, w: Work): string {
  const p = s.players[w.pid];
  if (!p) { const m = monthlyCosts(s).total; return `지금 자산은 ${won(s.agency.cash)}, 한 달 운영비는 ${won(m)}입니다. 소속 선수는 ${clients(s).length}명이고 평균 신뢰도는 ${Math.round(clients(s).reduce((n, q) => n + q.trust, 0) / Math.max(1, clients(s).length))}입니다.`; }
  const c = p.contract, pro = p.status === '프로' && !!c;
  switch (w.k) {
    case 'raise': case 'terms': case 'fee': return c ? `지금 연봉은 ${won(c.salary)}이고, 비슷한 선수의 연봉은 ${won(Math.round(fairSalary(s, p) / 100) * 100)} 안팎입니다. 우리 수수료는 ${p.agent!.fee}%입니다.` : `아직 구단 계약이 없습니다. 우리 수수료는 ${p.agent!.fee}%입니다.`;
    case 'faValue': return `지금 FA라면 연봉 ${won(marketSalary(s, p))} 안팎으로 평가됩니다. ${faLeft(p) ? `자격까지 1군 ${faLeft(p)}시즌이 남았습니다.` : '이미 자격을 얻었습니다.'}`;
    case 'extend': case 'part': case 'home': return c ? `계약은 ${c.endYear}년까지이고 연봉은 ${won(c.salary)}입니다.${pro ? ` 구단이 보는 역할은 ${roleOf(s, p, p.teamId!)}입니다.` : ''}` : '지금은 구단 계약이 없습니다.';
    case 'incent': return c ? `연간 인센티브는 최대 ${won(incOf(c))}이고 지금까지 ${won(c.earned ?? 0)}을 채웠습니다.` : '계약 정보가 없습니다.';
    case 'clause': return c ? optionText(c, c.startYear) || '행사할 수 있는 옵션이 남아 있지 않습니다.' : '계약 정보가 없습니다.';
    case 'bonus': return c ? `이번 계약의 계약금은 ${won(c.bonus)}입니다.` : '계약 정보가 없습니다.';
    case 'formal': return pro ? `전환 기준: ${convertChecks(s, p).map((x) => `${x.name} ${x.ok ? '충족' : '부족'}`).join(', ')}` : '지금은 육성선수가 아닙니다.';
    case 'play': case 'farm': case 'coach': case 'camp': return pro ? `구단이 보는 역할은 ${roleOf(s, p, p.teamId!)}이고, 올해 1군 출장 비중은 주전의 ${Math.round(Math.min(1, playShare(s, p)) * 100)}%입니다.` : '지금은 구단 소속이 아닙니다.';
    case 'interest': case 'trade': case 'tryout': { const l = TEAMS.filter((t) => t.id !== p.teamId).map((t) => ({ t: t.id, v: clubInterest(s, p, t.id) })).sort((a, b) => b.v - a.v).slice(0, 3); return `포지션 사정이 가장 맞는 구단은 ${l.map((x) => teamName(x.t)).join(', ')}입니다. 관심이나 제안을 확인한 것은 아닙니다.`; }
    case 'abroad': return outlook(s, p).map((o) => `${o.name} ${o.clubs ? `관심 구단 ${o.clubs}곳, ${o.label}` : '관심 구단 없음'}`).join('. ') || '지금 확인할 수 있는 해외 구단의 관심이 없습니다.';
    case 'adview': return adsOf(s, p.id).filter((a) => a.status === '진행').map((a) => `${a.name}: ${a.shoots?.length ? `촬영 ${a.shoots.map(fmtShort).join(', ')}` : '촬영 일정 없음'}, ${adNext(a) ? `다음 지급 ${fmtShort(a.next)}` : '지급 완료'}`).join('. ') || '진행 중인 광고가 없습니다.';
    case 'rehabPlan': case 'second2': return p.injury ? `${p.injury.name}, 복귀 예정일 ${fmtShort(p.injury.until)}` : `최근 부상은 ${p.injuries[0]?.name ?? '없음'}이고 지금은 치료를 마쳤습니다.`;
    default: break;
  }
  switch (defOf(w).img) {
    case 'contract': case 'legal': case 'player_analysis': if (c && pro) return `계약은 ${c.endYear}년까지, 연봉은 ${won(c.salary)}입니다. 비슷한 선수의 연봉은 ${won(Math.round(fairSalary(s, p) / 100) * 100)} 안팎입니다.`; break;
    case 'medical': return p.injury ? `${p.injury.name}, 복귀 예정일 ${fmtShort(p.injury.until)}` : `최근 부상은 ${p.injuries[0]?.name ?? '없음'}이고 지금은 뛸 수 있는 상태입니다.`;
    case 'sponsorship': return `인지도는 ${p.fame}, 진행 중인 광고는 ${adsOf(s, p.id).filter((a) => a.status === '진행').map((a) => a.name).join(', ') || '없음'}입니다. 기업들의 우리 회사 평가는 ${Math.round(bizOf(s))}점입니다.`;
    case 'media': return `선수의 인지도는 ${p.fame}, 언론의 우리 회사 평가는 ${mediaName(mediaOf(s))}입니다.`;
    case 'overseas': if (p.adapt) return `현지 적응도는 ${Math.round(p.adapt.v)}점입니다.`; return outlook(s, p).map((o) => `${o.name} ${o.clubs ? `관심 구단 ${o.clubs}곳, ${o.label}` : '관심 구단 없음'}`).join('. ') || '지금 확인할 수 있는 해외 구단의 관심이 없습니다.';
    case 'retirement': return `${ageOf(s, p)}세, 1군 ${p.service}시즌을 뛰었습니다.${c ? ` 계약은 ${c.endYear}년까지입니다.` : ''}`;
    default: break;
  }
  return pro ? `${teamName(p.teamId)}와의 관계는 ${Math.round(clubRel(s, p.teamId))}, 선수의 구단 만족도는 ${Math.round(p.rel?.club ?? 50)}입니다.` : `선수의 커리어 만족도는 ${Math.round(p.rel?.career ?? 50)}입니다.`;
}
/** 요구에 근거가 있을수록 구단이 귀를 기울인다 */
function ground(s: GameState, w: Work): number {
  const p = s.players[w.pid]; if (!p) return 0;
  if (w.k === 'raise' && p.contract) return clamp((fairSalary(s, p) / yearPay(p) - 1) * 0.35, -0.12, 0.2);
  if (w.k === 'play' || w.k === 'farm' || w.k === 'camp') return p.teamId ? { 주전: 0.18, '주전 경쟁': 0.08, 백업: 0, 육성: -0.1 }[roleOf(s, p, p.teamId)] : 0;
  if (w.k === 'formal') return p.status === '프로' ? convertChecks(s, p).filter((x) => x.ok).length * 0.08 : 0;
  return 0;
}
/** 이 선수와 지난 업무를 얼마나 잘 풀었는지. 선수와 구단은 지난 결과를 기억한다 */
function memory(s: GameState, w: Work, way?: Way): number {
  const l = (s.works ?? []).filter((x) => x.end && x.pid === w.pid && x.id !== w.id).slice(0, 4), v = (x: Work) => (x.st === '해결 완료' ? 1 : x.st === '해결 실패' ? -1 : 0);
  const same = way && l.find((x) => x.ways?.at(-1) === way.id);
  return clamp(l.reduce((n, x) => n + v(x) * 0.012, 0) + (same ? v(same) * 0.03 : 0), -0.07, 0.07);
}
export function workOdds(s: GameState, w: Work, way: Way | undefined = WAY.get(w.ways?.at(-1) ?? '')): number {
  const D = defOf(w), p = s.players[w.pid] as Player | undefined, club = D.who === '구단' && !!p?.teamId;
  return clamp(D.base + (w.met ? 0.08 : 0) + (w.info ? 0.1 : 0) + (w.mid ? 0.05 : 0) + (club ? (clubRel(s, p!.teamId) - 50) / 160 + tagTalk(s, p!.teamId!) + effect.club(s) : 0) + s.agency.reputation / 500 + teamSkill(s) / 900 + ground(s, w) + memory(s, w, way)
    + levelOf(s, TASKS[D.img].area) * 0.015 + (D.who === '광고주' ? (bizOf(s) - 50) / 250 : D.who === '언론' ? (mediaOf(s) - 50) / 300 : 0) + (way ? way.v + (p && way.like?.includes(p.personality) ? 0.06 : p && way.hate?.includes(p.personality) ? -0.08 : 0) : 0) + (w.op && w.op.way === way?.id ? 0.04 : 0), 0.1, 0.92);
}
/** 화면에는 정확한 확률 대신 전망만 보여 준다 */
export const outlookOf = (v: number) => (v >= 0.76 ? '유리함' : v >= 0.6 ? '해 볼 만함' : v >= 0.42 ? '불확실함' : '어려움');

/* ---------- 대응 방법 ---------- */
/** 화면에 한 번에 보이는 방법의 수 */
export const WAYS_MAX = 8;
/** 지금 고를 수 있는 방법: 이 의뢰만의 답 셋, 이 의뢰에 어울리는 이전 직업·전문성·관계 방법, 어디에나 쓰는 진행 방식 셋. 다시 열어도 같다 */
export function waysFor(s: GameState, w: Work): Way[] {
  const D = defOf(w), p = s.players[w.pid] as Player | undefined, c = p && ctxOf(s, p), mine = originOf(s), used = w.ways ?? [], fit = FITS.get(D.id)!, key = (x: Way) => hash01(w.id + x.id);
  const l = WAYS.filter((x) => fit.also.has(x.id) && !used.includes(x.id) && (!x.when || (c && p && x.when(c, s, p)))).sort((a, b) => key(a) - key(b));
  const spec = l.filter((x) => x.area && levelOf(s, x.area) >= x.lv!).sort((a, b) => b.lv! - a.lv!).slice(0, 2);
  const rel = l.filter((x) => (x.rel === 'club' ? D.who === '구단' && !!p?.teamId && clubRel(s, p.teamId) >= 65 : x.rel === 'trust' ? !!p && p.trust >= 75 : x.rel === 'biz' && D.who === '광고주' && bizOf(s) >= 62)).slice(0, 1);
  const job = l.filter((x) => x.job === mine).slice(0, spec.length + rel.length > 1 ? 1 : 2), more = [...job.slice(0, 1), ...spec.slice(0, 1), ...rel, ...job.slice(1), ...spec.slice(1)].slice(0, 3), own = fit.own.filter((x) => !used.includes(x.id));
  // 직원이 추천한 방법은 그사이 전문성이 올라도 사라지지 않는다
  // 돈을 들이는 방법이 이미 있으면 외부 전문가는 겹치지 않게 뺀다
  const paid = [...own, ...more].some((x) => x.cost > 0), plain = PLAINS.filter((x) => !used.includes(x.id) && (!x.for || (x.for === 'player') === !!p) && !(x.id === 'u4' && paid)).sort((a, b) => key(a) - key(b)).slice(0, 3);
  const op = WAY.get(w.op?.way ?? ''), all = [...own.slice(0, 5 - more.length), ...more, ...plain];
  return op && !used.includes(op.id) && !all.includes(op) ? [op, ...all].slice(0, WAYS_MAX) : all;
}
/** 예상 답변 기간 */
export const spanOf = (w: Work, way: Way): [number, number] => { const d = defOf(w).days * way.d; return [Math.max(2, Math.round(d * 0.6)), Math.max(3, Math.min(24, Math.round(d * 1.2)))]; };
/** 비용은 회사 규모에 맞춘다. 소형 사무실은 절반만 든다 */
const SCALE = [0.5, 0.7, 0.85, 1];
const scaled = (s: GameState, v: number) => Math.round((v * (SCALE[s.agency.office] ?? 1)) / 5) * 5;
export const baseCost = (s: GameState, w: Work) => scaled(s, defOf(w).cost);
export const costOf = (s: GameState, w: Work, way: Way) => (w.paid ? 0 : baseCost(s, w)) + scaled(s, way.cost);
/** 최종 승인하면 들어오는 수수료 */
export const workPay = (s: GameState, w: Work) => { const D = defOf(w), p = s.players[w.pid] as Player | undefined; return D.pay && p ? tidy(D.pay * (0.6 + p.fame / 80) * (w.up ? 1.3 : 1)) : 0; };
const asks = (D: WorkDef) => D.hi === 3 || !!D.pay || D.act === 'ad';

/* ---------- 처리하기 ---------- */
export interface WorkOpt { id: string; label: string; hint: string; block?: string; primary?: true; way?: Way; risk?: string; cost?: number; view?: string }
/** 지금 사용자가 답해야 하는 업무인지 */
export const needsMe = (w: Work) => !w.end && !w.ans;
export function workActs(s: GameState, w: Work): WorkOpt[] {
  if (w.end) return [];
  const D = defOf(w), ap = s.agency.ap < 1 ? { block: '활동력 부족' } : {}, who = w.pid ? '선수와 면담' : '직원들의 의견 듣기';
  if (w.win) return [
    { id: 'accept', label: '최종 승인', hint: `합의한 내용으로 마칩니다${D.pay ? `. 예상 수수료 ${won(workPay(s, w))}` : ''}`, primary: true },
    ...(w.up || w.turn === '-' ? [] : [{ id: 'more', label: '조건을 더 요구', hint: '활동력 1. 통하면 결과가 커지지만 일부만 합의하게 될 수 있습니다', ...ap }]),
    { id: 'back', label: '합의하지 않기', hint: '정중히 물러섭니다. 비용은 더 들지 않습니다' },
  ];
  if (w.ans) return [];
  const staff = staffFor(s, D.img), busy = staff && openWorks(s).filter((x) => x.by === staff.role && x.st === '직원 검토').length >= crewRoom(s), hold = !w.mid && !w.held;
  return [
    ...waysFor(s, w).map((way, i): WorkOpt => { const cost = costOf(s, w, way), [a, b] = spanOf(w, way); return { id: `go:${way.id}`, label: way.t, hint: way.h, risk: way.r, way, cost, view: `${outlookOf(workOdds(s, w, way))} · 활동력 ${way.ap}${cost ? ` · 비용 ${won(cost)}` : ''} · 약 ${a}~${b}일`, ...(i === 0 ? { primary: true as const } : {}), ...(s.agency.ap < way.ap ? { block: '활동력 부족' } : !canPay(s, cost) ? { block: '자금 부족' } : {}) }; }),
    ...(w.mid ? [{ id: 'done', label: '지금 조건으로 마무리', hint: '일부만 합의하고 끝냅니다' }] : []),
    { id: 'talk', label: who, hint: '활동력 1. 무엇이 중요한지 알게 되고 결과가 아쉬워도 이해해 줍니다', ...(w.met ? { block: '들었음' } : ap) },
    { id: 'info', label: '자료 확인', hint: '활동력 1. 근거를 갖추면 상대를 설득하기 쉽습니다', ...(w.info ? { block: '확인함' } : ap) },
    ...(staff ? [{ id: 'staff', label: `${staff.title}에게 검토 맡기기`, hint: `활동력 없이 약 ${reviewDays(staff)}일. 검토 의견과 추천안을 받고, 결정은 직접 합니다`, ...(w.op ? { block: '검토를 마쳤음' } : busy ? { block: '다른 업무를 검토 중' } : {}) }] : []),
    ...(hold ? [{ id: 'hold', label: '기한 늘리기', hint: `${WORK.hold}일 더 받습니다. 한 번만 가능` }] : []),
    { id: 'drop', label: w.st === '신규 의뢰' ? '맡지 않기' : '협의 중단', hint: w.pid ? '이유를 설명하고 마칩니다. 선수가 조금 서운해합니다' : '이번에는 하지 않습니다' },
  ];
}
const NAME: Record<string, string> = { trust: '신뢰도', deal: '계약 만족도', club: '구단 만족도', play: '출전 만족도', career: '커리어 만족도', rel: '구단과의 관계', rep: '명성', fame: '인지도', biz: '기업 관계', media: '언론 평가', all: '소속 선수 신뢰도' };
const sum = (a: WorkFx, b: WorkFx = {}): WorkFx => { const o: WorkFx = { ...a }; for (const [k, v] of Object.entries(b) as [keyof WorkFx, number][]) o[k] = (o[k] ?? 0) + v; return o; };
function finish(s: GameState, w: Work, st: WorkState, text: string, trust: number, fx: WorkFx, k: number): string {
  const p = s.players[w.pid] as Player | undefined, D = defOf(w), way = WAY.get(w.ways?.at(-1) ?? ''), f: Record<string, number> = p ? { trust: Math.round(trust * 10) / 10 } : {};
  for (const [x, v] of Object.entries(fx)) { const n = Math.round(v * (v < 0 ? 1 : k) * 10) / 10; if (p || x === 'rep' || x === 'biz' || x === 'media' || x === 'all') f[x] = Math.round(((x === 'trust' ? f.trust : 0) + n) * 10) / 10; }
  if (f.rel && !p?.teamId) delete f.rel;
  if (p) {
    if (f.trust) addTrust(p, f.trust); if (f.deal) addDealSat(p, f.deal); if (f.club) addClubSat(p, f.club); if (f.play) addSat(p, 'play', f.play); if (f.career) addSat(p, 'career', f.career);
    if (f.rel) addClubRel(s, p.teamId, f.rel, `${p.name} ${D.title}`); if (f.fame) { f.fame = Math.round(f.fame); p.fame = clamp(Math.round(p.fame + f.fame), 0, 100); }
  }
  if (f.rep) addReputation(s, f.rep); if (f.biz) addBiz(s, f.biz); if (f.media) addMedia(s, f.media); if (f.all) for (const q of clients(s)) addTrust(q, f.all);
  const list = Object.entries(f).filter(([, v]) => v).map(([x, v]) => `${NAME[x]} ${v > 0 ? '+' : ''}${v}`), msg = `${text}${list.length ? ` (${list.join(', ')})` : ''}`, won3 = st === '해결 완료' ? 0 : st === '부분 해결' ? 1 : 2;
  w.st = st; w.end = s.date; w.res = msg; delete w.ans; delete w.win; w.log.unshift({ d: s.date, t: msg });
  if (w.ways?.length) gain(s, TASKS[D.img].area, [D.hi * 2 + 2, D.hi + 2, 1.5][won3] + (way?.xp ?? 0));
  if (s.tally) { const t = (s.tally.works ??= [0, 0, 0]); t[won3]++; }
  const next = w.ways?.length ? D.next?.[(['ok', 'mid', 'no'] as const)[won3]] : undefined;
  if (next && p) (s.workDue ??= []).push({ k: next, pid: p.id, on: addDays(s.date, D.next!.d), from: w.id });
  const l = s.works ?? [], closed = l.filter((x) => x.end); if (closed.length > WORK.keep) { const cut = new Set(closed.slice(WORK.keep)); s.works = l.filter((x) => !cut.has(x)); }
  return msg;
}
export function actWork(s: GameState, id: string, a: string): Result {
  const w = s.works?.find((x) => x.id === id), p = w && (s.players[w.pid] as Player | undefined);
  if (!w || w.end || (w.pid && p?.agencyId !== 'me')) return no('이미 끝난 업무입니다.');
  const o = workActs(s, w).find((x) => x.id === a), D = defOf(w), name = p?.name ?? '회사', first = w.st === '신규 의뢰';
  if (!o) return no('지금은 고를 수 없습니다.');
  if (o.block) return no(o.block);
  const say = (t: string, who?: string): Result => { w.log.unshift({ d: s.date, t, ...(who ? { who } : {}) }); return { ok: true, msg: t }; };
  if (a === 'accept') return { ok: true, msg: win(s, w) };
  if (a === 'back') return { ok: true, msg: finish(s, w, '해결 실패', '합의하지 않고 정중히 물러섰습니다.', w.met ? -0.5 : -1, {}, 0) };
  if (a === 'done') return { ok: true, msg: close(s, w) };
  if (a === 'hold') { w.held = true; w.due = addDays(w.due, WORK.hold); if (p) addTrust(p, -0.3); return say(`${fmtShort(w.due)}까지 시간을 더 받았습니다.`); }
  if (a === 'drop') return { ok: true, msg: finish(s, w, '해결 실패', first ? '사정을 설명하고 업무를 맡지 않았습니다.' : '협의를 멈추고 업무를 마쳤습니다.', w.met ? -0.5 : -1.5, {}, 0) };
  if (first) { w.st = '검토 중'; if (p) addTrust(p, 0.5); }
  if (a === 'staff') { const x = staffFor(s, D.img)!; w.by = x.role; w.st = '직원 검토'; w.ans = addDays(s.date, reviewDays(x)); if (w.due < addDays(w.ans, 7)) w.due = addDays(w.ans, 7); return say(`${x.name} ${x.title}에게 검토를 맡겼습니다. ${fmtShort(w.ans)}쯤 의견이 나옵니다.`); }
  if (a === 'more') {
    s.agency.ap--; const v = workOdds(s, w) - 0.2;
    if (rnd(s) < v) { w.up = true; return say('추가 요구가 받아들여졌습니다. 이제 승인할 수 있습니다.'); }
    if (chance(s, 0.4)) { delete w.win; w.mid = true; w.st = '협의 중'; w.turn = '더 큰 요구에 부담을 느끼고 일부만 합의하자고 합니다.'; return say(w.turn); }
    w.turn = '-'; return say('처음 합의한 조건이 최선이라고 합니다. 합의는 그대로 유효합니다.');
  }
  if (a === 'talk') { s.agency.ap--; w.met = true; if (p) addTrust(p, p.personality === '의리' || p.personality === '낙천' ? 1 : 0.5); return say(p ? `${josa(p.name, '과/와')} 만나 무엇이 가장 중요한지 들었습니다. 원하는 것은 '${D.want}'입니다.` : `직원들의 의견을 들었습니다. 가장 중요한 것은 '${D.want}'입니다.`); }
  if (a === 'info') { s.agency.ap--; w.info = facts(s, w); return say(w.info); }
  const way = o.way!, cost = o.cost ?? 0;
  s.agency.ap -= way.ap; w.ways = [...(w.ways ?? []), way.id]; w.go = s.date; w.pr = 0;
  if (cost) { post(s, `work:${w.id}:${w.ways.length}`, p ? '선수 관리비' : '행사·후원', -cost, `${p ? `${p.name} ` : ''}${D.title}`, p?.id); }
  w.paid = true; delete w.turn;
  const quick = D.who === '구단' && p?.teamId ? Math.round((clubRel(s, p.teamId) - 50) / 20) : 0;
  w.st = '답변 대기'; w.ans = addDays(s.date, clamp(Math.round(D.days * way.d * (0.6 + rnd(s) * 0.6)) - quick, 2, 24)); if (w.due < addDays(w.ans, 10)) w.due = addDays(w.ans, 10);
  say(way.say, way.t);
  return { ok: true, msg: `${way.say} ${name === '회사' ? '결과는' : '답은'} ${fmtShort(w.ans)}쯤 나옵니다.` };
}
/** 부분적인 결과를 합리적으로 설명하면 선수도 긍정적으로 받아들인다 */
const close = (s: GameState, w: Work) => finish(s, w, '부분 해결', defOf(w).mid, 1 + (w.met ? 1 : 0) + (w.info ? 0.5 : 0), sum(defOf(w).fx, WAY.get(w.ways?.at(-1) ?? '')?.fx), 0.5);
function win(s: GameState, w: Work): string {
  const D = defOf(w), p = s.players[w.pid] as Player | undefined; let text = D.ok;
  if (p) {
    if (D.act === 'pledge' && p.teamId) p.pledge = { t: p.teamId, y: s.year + 1 };
    if (D.act === 'favor') p.favorUntil = addDays(s.date, 25);
    if (D.act === 'calm') p.form = Math.max(p.form, 0);
    if (D.act === 'adapt' && p.adapt) p.adapt.v = Math.min(100, Math.round((p.adapt.v + 5) * 10) / 10);
    if (D.act === 'convert') delete p.convertAt;
    if (D.act === 'ad') text = offerAd(s, p) ? '기업의 광고 제안서가 도착했습니다. 처리할 일에서 조건을 확인하고 승인할 수 있습니다.' : '기업의 관심은 확인했지만 지금은 조건이 맞는 광고가 없어 다음 기회를 약속했습니다.';
    if (D.who === '구단' && p.teamId) addBond(s, p.teamId, 1);
    const pay = workPay(s, w); if (pay && post(s, `work:${w.id}:in`, '광고 수수료', pay, `${p.name} ${D.title} 수수료`, p.id)) text += ` 수수료 ${won(pay)}이 들어왔습니다.`;
  }
  const msg = finish(s, w, '해결 완료', text, 2 + D.hi + (w.met ? 0.5 : 0), sum({ ...D.fx, rep: (D.fx.rep ?? 0) + (D.hi === 3 ? 0.2 : 0.1) }, WAY.get(w.ways?.at(-1) ?? '')?.fx), w.up ? 1.3 : 1);
  if (D.hi === 3) addNews(s, '에이전시', `${s.agency.name}, ${p ? `${p.name}, ` : ''}${D.title} 마무리`, text, { ...(p ? { playerId: p.id } : {}), mine: true });
  return msg;
}
/** 직원의 검토 의견. 능력이 좋을수록 더 나은 방법을 추천한다 */
function review(s: GameState, w: Work, role: CrewRole) {
  const x = crewOf(s).find((y) => y.role === role), l = waysFor(s, w); w.st = w.mid ? '협의 중' : '검토 중'; if (!x || !l.length) return;
  const seen = l.map((way) => ({ way, v: workOdds(s, w, way) + (rnd(s) - 0.5) * (1 - x.skill / 100) * 0.5 })).sort((a, b) => b.v - a.v)[0];
  w.info ??= facts(s, w); w.op = { way: seen.way.id, t: `${w.info} '${seen.way.t}' 방법을 추천합니다. ${seen.way.h.replace(/니다$/, '니다만')} ${josa(seen.way.r, '은/는')} 살펴야 합니다.` };
  w.log.unshift({ d: s.date, t: w.op.t, who: `${x.name} ${x.title}` });
}
/** 진행 내역의 이름표. 결과 보고에서 이 이름으로 모아 보여 준다 */
export const DOING = '진행';
/** 답을 기다리는 동안 우리가 실제로 하는 일을 사흘 간격쯤으로 적는다. 결과를 미리 알려 주지는 않는다 */
function progress(s: GameState, w: Work) {
  if (!w.go || !w.ans || w.st !== '답변 대기' || (w.pr ?? 0) >= 3) return;
  const all = Math.max(1, diffDays(w.go, w.ans)), at = w.pr ?? 0; if (diffDays(w.go, s.date) < (all * (at + 1)) / 4) return;
  const D = defOf(w), way = WAY.get(w.ways?.at(-1) ?? ''), full = way?.id === 'g2';
  const text = at === 1 && full && !w.info ? `협의에 쓸 자료를 확인했습니다. ${facts(s, w)}` : doing(D.img, at, D.who, D.want, (w.ways?.length ?? 1) - 1);
  w.pr = at + 1; w.log.unshift({ d: s.date, t: text, who: DOING });
}
/** 매일: 답변이 온 일을 정하고, 기한이 지난 일을 정리한다. 중요한 업무와 최종 결정만 날짜를 멈출 소식으로 돌려준다 */
export function dailyWorks(s: GameState): string[] {
  const out: string[] = [];
  chains(s, out);
  for (const w of openWorks(s)) {
    const p = s.players[w.pid] as Player | undefined, D = defOf(w), name = p ? `${p.name}, ${D.title}` : D.title;
    if (w.pid && (!p || p.agencyId !== 'me')) { w.st = '해결 실패'; w.end = s.date; w.res = '선수가 회사를 떠나 업무를 끝냈습니다.'; delete w.ans; delete w.win; continue; }
    progress(s, w);
    if (w.ans && w.ans <= s.date) {
      delete w.ans;
      if (w.st === '직원 검토') { review(s, w, w.by!); if (D.hi === 3) out.push(`${name}: 직원 검토 완료`); continue; }
      const way = WAY.get(w.ways?.at(-1) ?? ''), v = workOdds(s, w), x = rnd(s), last = (w.ways?.length ?? 1) >= WORK.rounds;
      if (x < v) {
        if (asks(D)) { w.win = true; w.st = '결정 대기'; w.log.unshift({ d: s.date, t: `${D.who === '선수' ? '선수' : D.who}의 동의를 얻었습니다. 최종 승인을 기다립니다.` }); if (w.due < addDays(s.date, 14)) w.due = addDays(s.date, 14); out.push(`${name}: 최종 결정 대기`); }
        else { win(s, w); if (way?.id === 'g2') out.push(`${name}: 위임받은 일 완료, 결과 보고 도착`); }
      } else if (last || (w.mid && x > 1 - (1 - v) * 0.35)) { close(s, w); if (D.hi === 3) out.push(`${name}: 부분 해결`); }
      else if (x < v + (1 - v) * 0.7) {
        w.mid = true; w.st = '협의 중'; const l = FITS.get(D.id)!.turns; w.turn = l[((w.ways?.length ?? 1) - 1 + (hash01(w.id) < 0.5 ? 0 : 1)) % l.length]; w.log.unshift({ d: s.date, t: w.turn, who: D.who }); if (w.due < addDays(s.date, 12)) w.due = addDays(s.date, 12);
        if (D.hi === 3) out.push(`${name}: 답변 도착`);
      } else { finish(s, w, '해결 실패', D.no, w.met ? 0 : -1, way?.bad ?? {}, 1); if (D.hi === 3) out.push(`${name}: 협의 결렬`); }
    } else if (w.due <= s.date && !w.ans) {
      w.late = true;
      if (w.win) finish(s, w, '해결 실패', '기한 안에 승인하지 않아 합의가 사라졌습니다.', -1.5, {}, 0);
      else if (w.mid) close(s, w); else finish(s, w, '해결 실패', !w.ways ? (p ? '기한 안에 답하지 못해 선수가 스스로 해결하기로 했습니다.' : '기한 안에 처리하지 못했습니다.') : '기한 안에 마무리하지 못했습니다.', w.st === '신규 의뢰' ? -1 : -1.5, {}, 0);
    } else if (w.hi === 3 && !w.ans && w.due === addDays(s.date, 3)) out.push(`${name}: 기한 3일 전`);
  }
  return out;
}
export const dueSoon = (s: GameState, w: Work) => !w.end && diffDays(s.date, w.due) <= 7;
/** 끝난 업무에서 우리가 한 일. 오래된 순서 */
export const didOf = (w: Work) => [...w.log].reverse().filter((l) => l.who === DOING || (l.who && WAY_NAMES.has(l.who)));
const WAY_NAMES = new Set([...WAY.values()].map((x) => x.t));
export const STEPS = ['의뢰 접수', '상황 검토', '관계자 면담', '조건 협의', '답변 대기', '최종 결정', '결과 보고'];
/** 지금 어느 단계인지 */
export const stepOf = (w: Work) => (w.end ? 6 : w.win ? 5 : w.st === '답변 대기' ? 4 : w.mid ? 3 : w.met ? 2 : w.st === '신규 의뢰' ? 0 : 1);
/** 마감까지 남은 날. 'D-3', 'D-DAY', 'D+2' */
export const dday = (from: string, to: string) => { const n = diffDays(from, to); return n === 0 ? 'D-DAY' : n > 0 ? `D-${n}` : `D+${-n}`; };
export const taskOf = (w: Pick<Work, 'k'>): TaskImg => defOf(w).img;
export { CREW, OPEN_AT };
