/**
 * 계약 분쟁. 실제로 저장된 계약과 장부에 근거가 있을 때만 생긴다.
 * 합의안을 받아들이거나 결정을 확정하기 전에는 돈도 계약도 움직이지 않는다. 능력치와 잠재력은 건드리지 않는다.
 */
import { gain } from './skill';
import type { CaseKind, Dispute, GameState, Player } from './types';
import { canPay, feeOf, installment, post } from './finance';
import { addClubRel, clubRel, countCase, tagTalk } from './desk';
import { leagueOf } from './data/overseas';
import { teamName } from './data/teams';
import type { Result } from './recruiting';
import { addDays, addNews, addTrust, chance, clamp, clients, diffDays, fmtShort, josa, nextId, rnd, shuffle, teamSkill, won } from './util';

/** 밸런스 설정값: 동시에 다툴 수 있는 건수, 분쟁 사이의 간격, 같은 선수의 간격, 기한, 중재 비용 */
export const CASE = { max: 3, gap: 25, each: 200, due: 45, more: 14, cost: 150, keep: 30 };
/** us: 우리가 요구하는 분쟁인지. merit: 자료를 모으기 전의 승산 */
export const CASES: Record<CaseKind, { name: string; us: boolean; merit: number; clause: string; days: string }> = {
  late: { name: '연봉 지급 지연', us: true, merit: 0.85, clause: '연봉은 2월부터 11월까지 매달 나눠 지급한다', days: '1~3주' },
  inc: { name: '인센티브 해석 차이', us: true, merit: 0.42, clause: '정한 출장 기준을 채우면 시즌 인센티브를 지급한다', days: '2~5주' },
  opt: { name: '옵션 조항 해석 차이', us: true, merit: 0.4, clause: '마지막 해에 출장 기준을 채우면 1년 연장한다', days: '2~5주' },
  exit: { name: '방출 정산 분쟁', us: true, merit: 0.45, clause: '계약 기간 중 방출하면 남은 보장 연봉의 절반을 지급한다', days: '2~5주' },
  read: { name: '계약서 문구 해석 차이', us: true, merit: 0.55, clause: '세부 조항의 적용 기준은 계약서 문구를 따른다', days: '2~4주' },
  fee: { name: '에이전시 수수료 이견', us: false, merit: 0.55, clause: '에이전시는 계약한 비율로 연봉 수수료를 받는다', days: '1~3주' },
  ad: { name: '광고 촬영 불이행', us: false, merit: 0.55, clause: '선수는 정한 날짜에 광고 촬영에 참여한다', days: '1~4주' },
};
export const caseDone = (c: Dispute) => !!c.end;
export const openCases = (s: GameState) => (s.cases ?? []).filter((c) => !c.end);
export const caseAt = (s: GameState, id: string) => s.cases?.find((c) => c.id === id);

/** 분쟁을 만든다. 한꺼번에 쌓이거나 같은 선수에게 되풀이되지 않는다 */
export function openCase(s: GameState, p: Player, k: CaseKind, x: { amt: number; who: string; tid?: string; txt: string; fee?: number; cut?: number; key?: string; ref?: string; merit?: number }): Dispute | null {
  const l = s.cases ?? [], D = CASES[k];
  if (p.agencyId !== 'me' || !p.agent || openCases(s).length >= CASE.max || l.some((c) => (c.pid === p.id && (!c.end || diffDays(c.d, s.date) < CASE.each)) || diffDays(c.d, s.date) < CASE.gap)) return null;
  const c: Dispute = { id: nextId(s, 'c'), k, pid: p.id, d: s.date, due: addDays(s.date, CASE.due), st: '확인 중', pct: p.agent.fee, log: [{ d: s.date, t: '분쟁을 접수했습니다.' }], merit: D.merit, ...x };
  s.cases = [c, ...l];
  if (c.tid) countCase(s, c.tid);
  return c;
}

/* ---------- 근거가 있는 분쟁 만들기 ---------- */
/** 급여일: 드물게 구단이 한 선수의 연봉 지급을 미룬다. 그 달 수수료는 해결될 때 한 번만 들어온다 */
export function lateCase(s: GameState) {
  const l = clients(s).filter((p) => p.contract && p.contract.salary >= 3000 && p.contract.startYear <= s.year && p.contract.endYear >= s.year && (p.status === '프로' || (p.status === '해외' && !p.minor)) && !p.duty?.until);
  if (!l.length || !chance(s, Math.min(0.05, l.length * 0.006))) return;
  const p = shuffle(s, l)[0], c = p.contract!, idx = Number(s.date.slice(5, 7)) - 1, fee = installment(c.salary, p.agent!.fee, idx), amt = Math.floor((c.salary * idx) / 10) - Math.floor((c.salary * (idx - 1)) / 10);
  const x = p.status === '해외' ? s.partners?.find((y) => y.league === leagueOf(p.overseas)?.id) : undefined;
  openCase(s, p, 'late', { amt, who: teamName(c.teamId), tid: c.teamId, fee, key: `sal:${p.id}:${s.date.slice(0, 7)}`, ...(x ? { cut: feeOf(fee, x.cut) } : {}), txt: `${josa(teamName(c.teamId), '이/가')} ${s.date.slice(0, 4)}년 ${idx + 1}월분 연봉 ${won(amt)}의 지급을 미뤘습니다.` });
}
/** 이 달의 연봉 지급을 두고 다투는 중인지 */
export const heldPay = (s: GameState, key: string) => !!s.cases?.some((c) => !c.end && c.key === key);
/** 시즌 결산: 출장 기준에 아깝게 못 미친 인센티브 */
export function incCase(s: GameState, p: Player, near: number, v: number, rule: string) {
  if (near < 0.93 || near >= 1 || v < 300 || !chance(s, 0.6)) return;
  openCase(s, p, 'inc', { amt: v, who: teamName(p.contract!.teamId), tid: p.contract!.teamId, key: `inc:${p.id}:${s.year}`, ref: p.contract!.signedOn, merit: clamp(0.42 + (near - 0.93) * 3, 0.42, 0.6), txt: `출장 인센티브 기준은 ${rule}이고 선수는 기준의 ${Math.floor(near * 100)}%를 채웠습니다. 선수는 구단의 기용 조정 때문에 모자랐다고 주장합니다.` });
}
/** 11월 7일: 조건부 연장에 아깝게 못 미친 계약 */
export function optCase(s: GameState, p: Player, near: number, rule: string) {
  if (near < 0.93 || near >= 1 || !chance(s, 0.6)) return;
  const c = p.contract!; openCase(s, p, 'opt', { amt: Math.round(c.salary * 0.15), who: teamName(c.teamId), tid: c.teamId, txt: `조건부 연장 기준은 ${rule}이고 선수는 기준의 ${Math.floor(near * 100)}%를 채웠습니다. 연장은 이뤄지지 않았고, 선수는 보상을 요구합니다.` });
}
/** 해외 구단이 계약 기간 중에 방출했을 때 */
export function exitCase(s: GameState, p: Player, tid: string, rest: number) {
  if (rest < 1000 || !chance(s, 0.4)) return;
  openCase(s, p, 'exit', { amt: Math.round(rest * 0.3), who: teamName(tid), tid, txt: `방출 정산금 ${won(rest)}은 이미 받았습니다. 선수는 지급하지 않은 금액의 일부인 ${won(Math.round(rest * 0.3))}을 더 요구합니다.` });
}
/** 다친 선수가 광고 촬영에 나서지 못한 날 */
export function adCase(s: GameState, p: Player, a: { id: string; name: string; total: number }) {
  if (!chance(s, 0.4)) return;
  openCase(s, p, 'ad', { amt: Math.round(a.total * 0.08), who: a.name, ref: a.id, txt: `${p.injury?.name ?? '부상'} 때문에 ${fmtShort(s.date)} 촬영이 미뤄졌습니다. ${josa(a.name, '은/는')} 준비 비용 ${won(Math.round(a.total * 0.08))}을 선수에게 요구합니다.` });
}
/** 월요일: 장부와 계약서에 근거가 있는 이견. 새 분쟁의 이름을 돌려준다 */
export function weeklyCases(s: GameState): string | null {
  if (!chance(s, 0.035)) return null;
  for (const p of shuffle(s, clients(s))) {
    const c = p.contract, fees = s.ledger.filter((l) => l.playerId === p.id && l.key.startsWith('sal:') && diffDays(l.date, s.date) < 120).reduce((a, l) => a + l.amount, 0);
    let x: Dispute | null = null;
    if (p.agent!.fee >= 6 && p.trust < 50 && fees >= 100) { const back = Math.round(fees * (1 - 5 / p.agent!.fee)); x = openCase(s, p, 'fee', { amt: back, who: p.name, txt: `최근 넉 달 동안 받은 연봉 수수료는 ${won(fees)}이고 계약한 비율은 ${p.agent!.fee}%입니다. 선수는 5%가 알맞다며 차액 ${won(back)}을 돌려 달라고 합니다.` }); }
    else if (c && (c.perf || c.opt || c.out) && diffDays(c.signedOn, s.date) < 200 && c.endYear >= s.year) x = openCase(s, p, 'read', { amt: c.incentive + (c.perf ?? 0), who: teamName(c.teamId), tid: c.teamId, txt: `${c.perf ? '성적 인센티브' : c.opt ? '계약 연장 옵션' : '옵트아웃'} 조항의 적용 기준을 두고 구단과 선수의 해석이 다릅니다.` });
    if (x) return `${p.name}, ${CASES[x.k].name}`;
  }
  return null;
}

/* ---------- 절차 ---------- */
/** 우리 주장이 받아들여질 가능성 */
export const caseOdds = (s: GameState, c: Dispute) => clamp(c.merit + (c.chk ? 0.14 : 0) + (c.met ? 0.06 : 0) + (c.tid ? (clubRel(s, c.tid) - 50) / 250 + tagTalk(s, c.tid) : 0) + teamSkill(s) / 1000 + s.agency.reputation / 900, 0.1, 0.95);
export type CaseAct = 'check' | 'talk' | 'ask' | 'counter' | 'med' | 'more';
export const caseCost = (c: Dispute) => (c.st === '중재 중' || c.dec !== undefined ? 0 : CASE.cost);
export function caseActs(s: GameState, c: Dispute): { id: CaseAct; label: string; hint: string; block?: string; primary?: true }[] {
  if (c.end || c.st === '답변 대기' || c.st === '중재 중' || c.st === '결정 도착') return [];
  const ap = s.agency.ap < 1 ? { block: '활동력 부족' } : {}, D = CASES[c.k];
  return [
    { id: 'check', label: '계약서와 기록 확인', hint: '활동력 1. 가능성 +14%p', ...(c.chk ? { block: '확인함' } : ap), ...(c.chk ? {} : { primary: true as const }) },
    { id: 'talk', label: '선수와 면담', hint: '활동력 1. 가능성 +6%p, 선수의 뜻을 듣습니다', ...(c.met ? { block: '면담함' } : ap) },
    ...(c.st === '확인 중' ? [{ id: 'ask' as const, label: '공식 답변 요청', hint: `활동력 1. ${josa(c.who, '이/가')} 답과 합의안을 보냅니다`, primary: true as const, ...ap }] : [
      { id: 'counter' as const, label: '역제안', hint: `활동력 1. 받아들일 가능성 ${Math.round(caseOdds(s, c) * 100)}%`, ...(c.count ? { block: '한 번만 가능' } : ap) },
      { id: 'med' as const, label: '중재·조정 신청', hint: `활동력 1, 비용 ${won(CASE.cost)}. 2~3주 뒤 결정이 나옵니다`, ...(s.agency.ap < 1 ? ap : !canPay(s, CASE.cost) ? { block: '자금 부족' } : D.us || c.k === 'ad' ? {} : { block: '선수와는 합의로만 해결' }) }]),
    { id: 'more', label: '추가 검토', hint: `기한을 ${CASE.more}일 늘립니다. 한 번만 가능`, ...(c.more ? { block: '이미 연장함' } : {}) },
  ];
}
const say = (s: GameState, c: Dispute, t: string): Result => { c.log.unshift({ d: s.date, t }); return { ok: true, msg: t }; };
export function actCase(s: GameState, id: string, a: CaseAct): Result {
  const c = caseAt(s, id), p = c && s.players[c.pid], x = c && caseActs(s, c).find((y) => y.id === a);
  if (!c || !p || c.end) return { ok: false, msg: '이미 끝난 분쟁입니다.' };
  if (!x) return { ok: false, msg: '지금은 고를 수 없습니다.' };
  if (x.block) return { ok: false, msg: x.block };
  if (a === 'more') { c.more = true; c.due = addDays(c.due, CASE.more); return say(s, c, `${fmtShort(c.due)}까지 더 검토합니다.`); }
  s.agency.ap--;
  if (a === 'check') { c.chk = true; return say(s, c, `계약서와 지급 기록을 확인했습니다. 관련 조항: ${CASES[c.k].clause}.`); }
  if (a === 'talk') { c.met = true; addTrust(p, 0.5); return say(s, c, `${josa(p.name, '과/와')} 이야기했습니다. ${p.personality === '다혈질' || p.personality === '야심' ? '끝까지 따져 보고 싶어 합니다.' : '무리하지 않는 선에서 합의하기를 바랍니다.'}`); }
  if (a === 'ask') { c.st = '답변 대기'; c.ans = addDays(s.date, 5 + Math.floor(rnd(s) * 8)); return say(s, c, `공식 답변을 요청했습니다. ${fmtShort(c.ans)}쯤 답이 옵니다.`); }
  if (a === 'counter') {
    c.count = true;
    if (!chance(s, caseOdds(s, c))) return { ok: false, msg: say(s, c, `${josa(c.who, '이/가')} 역제안을 받아들이지 않았습니다. 기존 합의안은 그대로 유효합니다.`).msg };
    c.off = Math.round(clamp(c.off! + (CASES[c.k].us ? 0.25 : -0.25), 0.05, 1) * 100) / 100; c.ours = true;
    return say(s, c, `${josa(c.who, '이/가')} 역제안을 받아들여 합의안을 ${won(Math.round(c.amt * c.off))}으로 바꿨습니다.`);
  }
  post(s, `med:${c.id}`, '분쟁 정산', -CASE.cost, `${p.name} ${CASES[c.k].name} 중재 신청`, p.id);
  if (c.tid) addClubRel(s, c.tid, -1, `${p.name} 중재 신청`);
  c.st = '중재 중'; c.ans = addDays(s.date, 14 + Math.floor(rnd(s) * 8));
  return say(s, c, `중재를 신청했습니다. ${fmtShort(c.ans)}쯤 결정이 나옵니다.`);
}

function close(s: GameState, c: Dispute, res: Dispute['res'], text: string): string {
  c.end = s.date; c.st = '종결'; c.res = res; delete c.ans; c.out = text; c.log.unshift({ d: s.date, t: `${res}. ${text}` });
  const done = s.cases!.filter((x) => x.end); if (done.length > CASE.keep) { const cut = new Set(done.slice(CASE.keep)); s.cases = s.cases!.filter((x) => !cut.has(x)); }
  return `${res}. ${text}`;
}
/** 미뤄진 연봉이 들어왔을 때 그 달의 수수료. 장부 키가 원래 급여와 같아 두 번 들어오지 않는다 */
function payLate(s: GameState, c: Dispute) {
  const p = s.players[c.pid];
  post(s, c.key!, '연봉 수수료', c.fee!, `${p.name} 미뤄진 연봉 수수료 ${c.pct}%`, p.id);
  if (c.cut) post(s, c.key!.replace('sal:', 'pcut:'), '제휴 비용', -c.cut, `${p.name} 수수료 배분`, p.id);
}
/** 합의안이나 중재 결정을 최종 승인한다. 이때만 정산한다 */
export function settleCase(s: GameState, id: string): Result {
  const c = caseAt(s, id), p = c && s.players[c.pid]; if (!c || !p || c.end) return { ok: false, msg: '이미 끝난 분쟁입니다.' };
  const med = c.st === '결정 도착', pct = med ? c.dec : c.st === '합의안 도착' ? c.off : undefined, D = CASES[c.k];
  if (pct === undefined) return { ok: false, msg: '아직 확정할 결과가 없습니다.' };
  const v = Math.round(c.amt * pct); let text: string;
  if (c.k === 'fee' && !canPay(s, v)) return { ok: false, msg: '돌려줄 자금이 부족합니다.' };
  if (c.k === 'late') { payLate(s, c); text = `구단이 미룬 연봉 ${won(c.amt)}을 지급했고, 우리 수수료 ${won(c.fee!)}이 들어왔습니다.`; }
  else if (c.k === 'fee') { if (v) post(s, `case:${c.id}`, '분쟁 정산', -v, `${p.name} 수수료 일부 반환`, p.id); text = `수수료 ${won(v)}을 선수에게 돌려줬습니다.`; }
  else if (c.k === 'ad') { const a = s.ads.find((x) => x.id === c.ref); if (a) a.earned -= v; text = `선수가 준비 비용 ${won(v)}을 부담하고 광고는 계속됩니다.`; }
  else if (c.k === 'read') text = pct >= 0.5 ? '적용 기준을 선수에게 유리하게 문서로 남겼습니다. 계약 금액은 그대로입니다.' : '기존 문구대로 적용하기로 했습니다.';
  else {
    const fee = feeOf(v, c.pct); if (fee) post(s, c.key ?? `case:${c.id}`, '인센티브 수수료', fee, `${p.name} ${D.name} 정산 ${won(v)}`, p.id);
    if (c.k === 'inc' && p.contract?.signedOn === c.ref) p.contract!.earned = (p.contract!.earned ?? 0) + v;
    text = v ? `선수가 ${won(v)}을 받고 우리 수수료 ${won(fee)}이 들어왔습니다.` : '추가로 지급하는 금액은 없습니다.';
  }
  const good = D.us ? pct : 1 - pct; gain(s, 'deal', 4);
  if (p.agencyId === 'me') addTrust(p, c.k === 'fee' ? 1 + pct * 4 : clamp(good * 5 - 0.5 + (c.met ? 0.5 : 0), 0, 5));
  if (c.tid && !med) addClubRel(s, c.tid, 0.5, `${p.name} 분쟁을 합의로 마무리`);
  const res: Dispute['res'] = med ? (good < 0.35 ? '기존 계약 유지' : '조정 결정') : c.k === 'read' || c.k === 'ad' ? '조건 변경' : c.ours ? '구단 측 수용' : good >= 0.6 && D.us ? '선수 측 수용' : '상호 합의';
  const msg = close(s, c, c.k === 'fee' ? '상호 합의' : c.ours && !c.tid ? '상호 합의' : res, text);
  if (med) addNews(s, '에이전시', `${s.agency.name}, ${p.name} 계약 분쟁 종결`, `${D.name} 문제가 중재 결정으로 마무리됐다.`, { playerId: p.id, mine: true, ev: 'contract_mediation' });
  return { ok: true, msg };
}
/** 요구를 거두거나 대응을 끝낸다. 기존 계약은 그대로다 */
export function dropCase(s: GameState, id: string): Result {
  const c = caseAt(s, id), p = c && s.players[c.pid]; if (!c || !p || c.end) return { ok: false, msg: '이미 끝난 분쟁입니다.' };
  if (c.st === '중재 중') return { ok: false, msg: '중재 결정이 나올 때까지 기다려야 합니다.' };
  return { ok: true, msg: end(s, c, p, c.met ? -0.5 : -1.5) };
}
function end(s: GameState, c: Dispute, p: Player, trust: number): string {
  if (p.agencyId === 'me') addTrust(p, c.k === 'fee' ? trust - 1.5 : trust);
  if (c.k === 'late') { payLate(s, c); return close(s, c, '신청 철회', `요구를 거둔 뒤 구단이 미룬 연봉을 지급했습니다. 우리 수수료 ${won(c.fee!)}이 들어왔습니다.`); }
  return close(s, c, CASES[c.k].us ? '신청 철회' : '기존 계약 유지', CASES[c.k].us ? '요구를 거두고 기존 계약대로 진행합니다.' : '요구를 받아들이지 않고 기존 계약대로 진행합니다.');
}
/** 매일: 답변과 결정이 온 분쟁을 알리고, 기한이 지난 분쟁은 기존 계약대로 끝낸다 */
export function dailyCases(s: GameState): string[] {
  const out: string[] = [];
  for (const c of openCases(s)) {
    const p = s.players[c.pid], D = CASES[c.k], name = `${p?.name}, ${D.name}`;
    if (!p || p.agencyId !== 'me') { if (p && c.k === 'late') payLate(s, c); close(s, c, '신청 철회', '선수가 회사를 떠나 분쟁 대응을 끝냈습니다.'); continue; }
    if (c.ans && c.ans <= s.date) {
      const v = caseOdds(s, c), r = rnd(s); delete c.ans;
      if (c.st === '답변 대기') { c.st = '합의안 도착'; c.off = c.k === 'late' ? 1 : Math.round(clamp(D.us ? v * 0.75 + r * 0.25 : 0.9 - v * 0.7 + r * 0.2, 0.1, 1) * 20) / 20; if (c.due < addDays(s.date, 14)) c.due = addDays(s.date, 14); c.log.unshift({ d: s.date, t: `${josa(c.who, '이/가')} 합의안을 보냈습니다: ${won(Math.round(c.amt * c.off))}` }); out.push(`${name}: 합의안 도착`); }
      else { const won1 = r < v; c.st = '결정 도착'; c.dec = c.k === 'late' ? 1 : Math.round((D.us ? (won1 ? 0.8 + rnd(s) * 0.2 : rnd(s) * 0.4) : won1 ? rnd(s) * 0.3 : 0.7 + rnd(s) * 0.3) * 20) / 20; c.log.unshift({ d: s.date, t: `중재 결정이 나왔습니다: ${won(Math.round(c.amt * c.dec))}` }); out.push(`${name}: 중재 결정 도착`); }
    } else if (c.due <= s.date && !c.ans && c.st !== '결정 도착') end(s, c, p, -1);
    else if (!c.ans && c.st !== '결정 도착' && c.due === addDays(s.date, 3)) out.push(`${name}: 기한 3일 전`);
  }
  return out;
}
