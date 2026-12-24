/**
 * 선수 업무: 선수가 맡긴 일을 면담, 정보 확인, 관계자 협의로 풀어 간다.
 * 사용자가 고르기 전에는 비용도 약속도 생기지 않는다. 출전과 기용은 구단이 정하고, 우리는 뜻을 전할 뿐이다.
 */
import type { GameState, Player, Work, WorkState } from './types';
import { WORKS, type WorkDef, type WorkFx } from './data/works';
import { TEAMS, teamName } from './data/teams';
import { clubInterest, roleOf } from './negotiation';
import { adsOf, adNext } from './ads';
import { ctxOf } from './events';
import { outlook } from './overseas';
import { canPay, post } from './finance';
import { effect } from './founding';
import type { Result } from './recruiting';
import { addClubSat, addDealSat, addSat, fairSalary, playShare, yearPay } from './relations';
import { addBond, addClubRel, clubRel, tagTalk } from './desk';
import { convertChecks } from './trainee';
import { optionText } from './options';
import { faLeft, marketSalary } from './value';
import { addDays, addNews, addReputation, addTrust, chance, clamp, clients, diffDays, fmtShort, josa, nextId, rnd, shuffle, teamSkill, won } from './util';

const no = (msg: string): Result => ({ ok: false, msg });
const DEF = new Map(WORKS.map((w) => [w.id, w]));
export const defOf = (w: Work): WorkDef => DEF.get(w.k) ?? WORKS[0];
/** 밸런스 설정값: 한 선수의 업무 간격, 같은 업무가 다시 생기는 간격, 보류로 늘어나는 기한 */
export const WORK = { gap: 55, every: 300, hold: 14, keep: 40 };
export const workMax = (s: GameState) => Math.min(6, 2 + Math.floor(clients(s).length / 4));
export const isOpen = (w: Work) => !w.end;
export const openWorks = (s: GameState) => (s.works ?? []).filter(isOpen);
export const HI = ['', '낮음', '보통', '높음'];

/* ---------- 생기기 ---------- */
export function addWork(s: GameState, p: Player, k: string): Work | null {
  const D = DEF.get(k); if (!D) return null;
  const x = (s.events ??= { at: {}, due: [] }); x.at[`${p.id}|w`] = s.date; x.at[`${p.id}|w:${k}`] = s.date;
  if (D.twin && p.rel) p.rel.asked[D.twin] = s.date;
  const w: Work = { id: nextId(s, 'w'), k, pid: p.id, d: s.date, due: addDays(s.date, D.days * 2 + (D.hi === 3 ? 21 : 30)), hi: D.hi, st: '신규 의뢰', log: [{ d: s.date, t: '선수가 업무를 맡겼습니다.' }] };
  s.works = [w, ...(s.works ?? [])];
  return w;
}
/** 월요일마다 하나까지. 선수 요청이나 상담이 온 주에는 만들지 않는다. 중요한 일이 생기면 그 제목을 돌려준다 */
export function weeklyWorks(s: GameState): string | null {
  const mine = clients(s), x = s.events ?? { at: {} as Record<string, string> };
  if (!mine.length || openWorks(s).length >= workMax(s) || s.inbox.some((i) => i.date === s.date && (i.type === 'request' || i.type === 'event')) || !chance(s, Math.min(0.6, 0.2 + mine.length * 0.035))) return null;
  for (const p of shuffle(s, mine)) {
    const at = x.at[`${p.id}|w`];
    if (!p.rel || p.status === '은퇴' || (at && diffDays(at, s.date) < WORK.gap) || openWorks(s).some((w) => w.pid === p.id) || s.inbox.some((i) => i.playerId === p.id && i.type === 'request')) continue;
    const c = ctxOf(s, p), l = WORKS.filter((w) => { const d = x.at[`${p.id}|w:${w.id}`], t = w.twin && p.rel!.asked[w.twin]; return !(d && diffDays(d, s.date) < WORK.every) && !(t && diffDays(t, s.date) < 150) && w.when(c, s, p); });
    if (!l.length) continue;
    const pool = l.flatMap((w) => Array<WorkDef>(w.hi).fill(w)), w = addWork(s, p, pool[Math.floor(rnd(s) * pool.length)].id)!;
    return w.hi === 3 ? `${p.name}, ${defOf(w).title}` : null;
  }
  return null;
}

/* ---------- 실제 자료 ---------- */
/** 추가 정보 확인으로 알게 되는 내용. 저장된 계약과 기록만 쓴다 */
export function facts(s: GameState, w: Work): string {
  const p = s.players[w.pid], c = p.contract, pro = p.status === '프로' && !!c;
  switch (w.k) {
    case 'raise': case 'terms': case 'fee': return c ? `지금 연봉은 ${won(c.salary)}이고, 비슷한 선수의 연봉은 ${won(Math.round(fairSalary(s, p) / 100) * 100)} 안팎입니다. 우리 수수료는 ${p.agent!.fee}%입니다.` : `아직 구단 계약이 없습니다. 우리 수수료는 ${p.agent!.fee}%입니다.`;
    case 'faValue': return `지금 FA라면 연봉 ${won(marketSalary(s, p))} 안팎으로 평가됩니다. ${faLeft(p) ? `자격까지 1군 ${faLeft(p)}시즌이 남았습니다.` : '이미 자격을 얻었습니다.'}`;
    case 'extend': case 'part': case 'home': return c ? `계약은 ${c.endYear}년까지이고 연봉은 ${won(c.salary)}입니다.${pro ? ` 구단이 보는 역할은 ${roleOf(s, p, p.teamId!)}입니다.` : ''}` : '지금은 구단 계약이 없습니다.';
    case 'incent': return c ? `연간 인센티브는 최대 ${won(c.incentive + (c.perf ?? 0))}이고 지금까지 ${won(c.earned ?? 0)}을 채웠습니다.` : '계약 정보가 없습니다.';
    case 'clause': return c ? optionText(c, c.startYear) || '행사할 수 있는 옵션이 남아 있지 않습니다.' : '계약 정보가 없습니다.';
    case 'bonus': return c ? `이번 계약의 계약금은 ${won(c.bonus)}입니다.` : '계약 정보가 없습니다.';
    case 'formal': return pro ? `전환 기준: ${convertChecks(s, p).map((x) => `${x.name} ${x.ok ? '충족' : '부족'}`).join(', ')}` : '지금은 육성선수가 아닙니다.';
    case 'play': case 'farm': case 'coach': case 'camp': return pro ? `구단이 보는 역할은 ${roleOf(s, p, p.teamId!)}이고, 올해 1군 출장 비중은 주전의 ${Math.round(Math.min(1, playShare(s, p)) * 100)}%입니다.` : '지금은 구단 소속이 아닙니다.';
    case 'interest': case 'trade': case 'tryout': { const l = TEAMS.filter((t) => t.id !== p.teamId).map((t) => ({ t: t.id, v: clubInterest(s, p, t.id) })).sort((a, b) => b.v - a.v).slice(0, 3); return `포지션 사정이 가장 맞는 구단은 ${l.map((x) => teamName(x.t)).join(', ')}입니다. 관심이나 제안을 확인한 것은 아닙니다.`; }
    case 'abroad': return outlook(s, p).map((o) => `${o.name} ${o.clubs ? `관심 구단 ${o.clubs}곳, ${o.label}` : '관심 구단 없음'}`).join('. ') || '지금 확인할 수 있는 해외 구단의 관심이 없습니다.';
    case 'adview': return adsOf(s, p.id).filter((a) => a.status === '진행').map((a) => `${a.name}: ${a.shoots?.length ? `촬영 ${a.shoots.map(fmtShort).join(', ')}` : '촬영 일정 없음'}, ${adNext(a) ? `다음 지급 ${fmtShort(a.next)}` : '지급 완료'}`).join('. ') || '진행 중인 광고가 없습니다.';
    case 'rehabPlan': case 'second2': return p.injury ? `${p.injury.name}, 복귀 예정일 ${fmtShort(p.injury.until)}` : `최근 부상은 ${p.injuries[0]?.name ?? '없음'}이고 지금은 치료를 마쳤습니다.`;
    default: return pro ? `${teamName(p.teamId)}와의 관계는 ${Math.round(clubRel(s, p.teamId))}, 선수의 구단 만족도는 ${Math.round(p.rel?.club ?? 50)}입니다.` : `선수의 커리어 만족도는 ${Math.round(p.rel?.career ?? 50)}입니다.`;
  }
}
/** 요구에 근거가 있을수록 구단이 귀를 기울인다 */
function ground(s: GameState, w: Work): number {
  const p = s.players[w.pid];
  if (w.k === 'raise' && p.contract) return clamp((fairSalary(s, p) / yearPay(p) - 1) * 0.35, -0.12, 0.2);
  if (w.k === 'play' || w.k === 'farm' || w.k === 'camp') return p.teamId ? { 주전: 0.18, '주전 경쟁': 0.08, 백업: 0, 육성: -0.1 }[roleOf(s, p, p.teamId)] : 0;
  if (w.k === 'formal') return p.status === '프로' ? convertChecks(s, p).filter((x) => x.ok).length * 0.08 : 0;
  return 0;
}
export function workOdds(s: GameState, w: Work): number {
  const D = defOf(w), p = s.players[w.pid], club = D.who === '구단' && !!p.teamId;
  return clamp(D.base + (w.met ? 0.08 : 0) + (w.info ? 0.12 : 0) + (w.mid ? 0.05 : 0) + (club ? (clubRel(s, p.teamId) - 50) / 160 + tagTalk(s, p.teamId!) + effect.club(s) : 0) + s.agency.reputation / 500 + teamSkill(s) / 900 + ground(s, w), 0.1, 0.95);
}

/* ---------- 처리하기 ---------- */
export type WorkAct = 'take' | 'talk' | 'info' | 'reach' | 'done' | 'hold' | 'drop';
const REACH: Record<WorkDef['who'], string> = { 구단: '구단 관계자 접촉', 언론: '언론 관계자 접촉', 의료진: '의료진과 협의', 광고주: '광고주와 협의', 전문가: '전문가에게 의뢰', '해외 구단': '해외 구단 관계자 접촉', 가족: '선수·가족과 자리 마련' };
export function workActs(s: GameState, w: Work): { id: WorkAct; label: string; hint: string; block?: string; primary?: true }[] {
  const D = defOf(w), ap = s.agency.ap < 1 ? '활동력 부족' : undefined, wait = w.st === '답변 대기';
  if (w.end) return [];
  if (w.st === '신규 의뢰') return [{ id: 'take', label: '업무 수락', hint: '비용은 아직 들지 않습니다', primary: true }, { id: 'hold', label: '처리 보류', hint: `기한을 ${WORK.hold}일 늘립니다. 한 번만 가능`, ...(w.held ? { block: '이미 보류함' } : {}) }, { id: 'drop', label: '업무 거절', hint: '선수가 조금 서운해합니다' }];
  return [
    { id: 'reach', label: w.mid ? '한 번 더 협의' : REACH[D.who], hint: `활동력 1${D.cost && !w.paid ? `, 비용 ${won(D.cost)}` : ''}. 잘 풀릴 가능성 ${Math.round(workOdds(s, w) * 100)}%`, primary: true, ...(wait ? { block: `${fmtShort(w.ans!)} 답변 예정` } : ap ? { block: ap } : D.cost && !w.paid && !canPay(s, D.cost) ? { block: '자금 부족' } : {}) },
    ...(w.mid ? [{ id: 'done' as const, label: '이 결과로 마무리', hint: '선수에게 설명하고 부분 해결로 끝냅니다' }] : []),
    { id: 'talk', label: '선수와 면담', hint: '활동력 1. 가능성 +8%p, 결과가 아쉬워도 이해해 줍니다', ...(w.met ? { block: '면담함' } : ap ? { block: ap } : {}) },
    { id: 'info', label: '추가 정보 확인', hint: '활동력 1. 가능성 +12%p', ...(w.info ? { block: '확인함' } : ap ? { block: ap } : {}) },
    ...(wait || w.mid ? [] : [{ id: 'hold' as const, label: '처리 보류', hint: `기한을 ${WORK.hold}일 늘립니다. 한 번만 가능`, ...(w.held ? { block: '이미 보류함' } : {}) }]),
    ...(wait ? [] : [{ id: 'drop' as const, label: '업무 거절', hint: '이유를 설명하고 맡지 않습니다' }]),
  ];
}
const NAME: Record<string, string> = { trust: '신뢰도', deal: '계약 만족도', club: '구단 만족도', play: '출전 만족도', career: '커리어 만족도', rel: '구단과의 관계', rep: '명성', fame: '인지도' };
function finish(s: GameState, w: Work, st: WorkState, text: string, trust: number, fx: WorkFx, k: number): string {
  const p = s.players[w.pid], f: Record<string, number> = { trust: Math.round(trust * 10) / 10 };
  for (const [x, v] of Object.entries(fx)) f[x] = Math.round(v * (v < 0 ? 1 : k) * 10) / 10;
  addTrust(p, f.trust); if (f.deal) addDealSat(p, f.deal); if (f.club) addClubSat(p, f.club); if (f.play) addSat(p, 'play', f.play); if (f.career) addSat(p, 'career', f.career);
  if (f.rel) addClubRel(s, p.teamId, f.rel, `${p.name} ${defOf(w).title}`); if (f.rep) addReputation(s, f.rep); if (f.fame) p.fame = clamp(Math.round(p.fame + f.fame), 0, 100);
  const list = Object.entries(f).filter(([, v]) => v).map(([x, v]) => `${NAME[x]} ${v > 0 ? '+' : ''}${v}`), msg = `${text}${list.length ? ` (${list.join(', ')})` : ''}`;
  w.st = st; w.end = s.date; w.res = msg; delete w.ans; w.log.unshift({ d: s.date, t: msg });
  const l = s.works ?? [], closed = l.filter((x) => x.end); if (closed.length > WORK.keep) { const cut = new Set(closed.slice(WORK.keep)); s.works = l.filter((x) => !cut.has(x)); }
  return msg;
}
export function actWork(s: GameState, id: string, a: WorkAct): Result {
  const w = s.works?.find((x) => x.id === id), p = w && s.players[w.pid];
  if (!w || !p || w.end || p.agencyId !== 'me') return no('이미 끝난 업무입니다.');
  const o = workActs(s, w).find((x) => x.id === a), D = defOf(w);
  if (!o) return no('지금은 고를 수 없습니다.');
  if (o.block) return no(o.block);
  const say = (msg: string): Result => { w.log.unshift({ d: s.date, t: msg }); return { ok: true, msg }; };
  if (a === 'take') { w.st = '검토 중'; addTrust(p, 0.5); return say('업무를 맡고 내용을 검토합니다.'); }
  if (a === 'hold') { w.held = true; w.due = addDays(w.due, WORK.hold); addTrust(p, -0.3); return say(`${fmtShort(w.due)}까지 시간을 더 받았습니다.`); }
  if (a === 'drop') return { ok: true, msg: finish(s, w, '해결 실패', '사정을 설명하고 업무를 맡지 않았습니다.', w.met ? -0.5 : -1.5, {}, 0) };
  if (a === 'done') return { ok: true, msg: close(s, w) };
  s.agency.ap--;
  if (a === 'talk') { w.met = true; addTrust(p, p.personality === '의리' || p.personality === '낙천' ? 1 : 0.5); return say(`${josa(p.name, '과/와')} 만나 무엇이 가장 중요한지 들었습니다. 원하는 것은 ${D.want}입니다.`); }
  if (a === 'info') { w.info = facts(s, w); return say(w.info); }
  if (D.cost && !w.paid) { post(s, `work:${w.id}`, '선수 관리비', -D.cost, `${p.name} ${D.title}`, p.id); w.paid = true; }
  const quick = D.who === '구단' && p.teamId ? Math.round((clubRel(s, p.teamId) - 50) / 20) : 0;
  w.st = '답변 대기'; w.ans = addDays(s.date, clamp(Math.round(D.days * (0.6 + rnd(s) * 0.6)) - quick, 2, 21)); if (w.due < addDays(w.ans, 7)) w.due = addDays(w.ans, 7);
  return say(`${josa(D.who, '과/와')} 이야기를 시작했습니다. ${fmtShort(w.ans)}쯤 답이 옵니다.`);
}
/** 부분적인 결과를 합리적으로 설명하면 선수도 긍정적으로 받아들인다 */
const close = (s: GameState, w: Work) => finish(s, w, '부분 해결', defOf(w).mid, 1 + (w.met ? 1 : 0) + (w.info ? 0.5 : 0), defOf(w).fx, 0.5);
function win(s: GameState, w: Work): string {
  const D = defOf(w), p = s.players[w.pid];
  if (D.act === 'pledge' && p.teamId) p.pledge = { t: p.teamId, y: s.year + 1 };
  if (D.act === 'favor') p.favorUntil = addDays(s.date, 25);
  if (D.act === 'calm') p.form = Math.max(p.form, 0);
  if (D.act === 'adapt' && p.adapt) p.adapt.v = Math.min(100, Math.round((p.adapt.v + 5) * 10) / 10);
  if (D.act === 'convert') delete p.convertAt;
  if (D.who === '구단' && p.teamId) addBond(s, p.teamId, 1);
  return finish(s, w, '해결 완료', D.ok, 2 + D.hi + (w.met ? 0.5 : 0), { ...D.fx, rep: (D.fx.rep ?? 0) + (D.hi === 3 ? 0.2 : 0.1) }, 1);
}
/** 매일: 답변이 온 일을 정하고, 기한이 지난 일을 정리한다. 중요한 업무와 답을 골라야 하는 일만 날짜를 멈출 소식으로 돌려준다 */
export function dailyWorks(s: GameState): string[] {
  const out: string[] = [];
  for (const w of openWorks(s)) {
    const p = s.players[w.pid], D = defOf(w);
    if (!p || p.agencyId !== 'me') { w.st = '해결 실패'; w.end = s.date; w.res = '선수가 회사를 떠나 업무를 끝냈습니다.'; continue; }
    if (w.ans && w.ans <= s.date) {
      const v = workOdds(s, w), x = rnd(s), name = `${p.name}, ${D.title}`; delete w.ans;
      if (x < v) { win(s, w); if (D.hi === 3) { out.push(`${name}: 해결 완료`); addNews(s, '에이전시', `${s.agency.name}, ${name} 마무리`, D.ok, { playerId: p.id, mine: true }); } }
      else if (w.mid) { close(s, w); if (D.hi === 3) out.push(`${name}: 부분 해결`); }
      else if (x < v + (1 - v) * 0.65) { w.mid = true; w.st = '협의 중'; w.log.unshift({ d: s.date, t: D.mid }); out.push(`${name}: 답변 도착`); }
      else { finish(s, w, '해결 실패', D.no, w.met ? 0 : -1, {}, 0); if (D.hi === 3) out.push(`${name}: 해결 실패`); }
    } else if (w.due <= s.date && !w.ans) {
      if (w.mid) close(s, w); else finish(s, w, '해결 실패', w.st === '신규 의뢰' ? '기한 안에 답하지 못해 선수가 스스로 해결하기로 했습니다.' : '기한 안에 마무리하지 못했습니다.', w.st === '신규 의뢰' ? -1 : -1.5, {}, 0);
    } else if (w.hi === 3 && !w.ans && w.due === addDays(s.date, 3)) out.push(`${p.name}, ${D.title}: 기한 3일 전`);
  }
  return out;
}
export const dueSoon = (s: GameState, w: Work) => !w.end && diffDays(s.date, w.due) <= 7;
