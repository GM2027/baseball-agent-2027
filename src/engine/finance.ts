import type { GameState, InboxItem, LedgerCategory, Player } from './types';
import { BRANCHES, CARE_COST, DIFF, GROW_GRANT, LOCAL_CUT, OFFICES } from './data/config';
import { leagueOf } from './data/overseas';
import { pushCrisis } from './endings';
import { careFactor, rentFactor } from './founding';
import { addNews, addReputation, addTrust, clients, nextId, onDuty, won } from './util';

const FEES: LedgerCategory[] = ['연봉 수수료', '계약금 수수료', '인센티브 수수료', '광고 수수료'];
/** 이 선수의 수수료에서 현지 에이전트가 가져가는 비율(%). 지사가 맡는 현지 선수만 해당한다 */
export const localCut = (s: GameState, p?: Player) => (p && (['AMB', 'JPL'] as const).some((k) => s.agency.branch?.[k] && BRANCHES[k].land === p.nationality) ? LOCAL_CUT : 0);
/**
 * 모든 현금 변동은 이 함수만 거친다.
 * key가 이미 장부에 있으면 아무 일도 하지 않으므로 같은 건이 두 번 정산될 수 없다.
 */
export function post(s: GameState, key: string, category: LedgerCategory, amount: number, memo: string, playerId?: string): boolean {
  if (!Number.isFinite(amount)) throw new Error(`잘못된 정산 금액: ${key}`);
  const v = Math.round(amount);
  if (v === 0 || s.ledger.some((l) => l.key === key)) return false;
  s.agency.cash += v;
  s.ledger.push({ key, date: s.date, category, memo, amount: v, balance: s.agency.cash, playerId });
  // 지사 선수의 수수료가 들어오면 현지 에이전트 몫을 같은 날 한 번 나눈다
  const p = v > 0 && playerId && FEES.includes(category) ? s.players[playerId] : undefined, cut = localCut(s, p);
  if (cut) post(s, `local:${key}`, '해외 지사', -feeOf(v, cut), `${p!.name} 현지 에이전트 몫 ${cut}%`, playerId);
  return true;
}
export const canPay = (s: GameState, amount: number) => s.agency.cash >= amount;

/** 비율 수수료. 소수점 첫째 자리 수수료율까지 정수 연산으로 계산한다. */
export const feeOf = (amount: number, feePct: number) => Math.floor((amount * Math.round(feePct * 10)) / 1000);

/** 연봉은 2~11월에 10회로 나뉘어 지급된다. idx = 1..10, 10회 합계는 연간 수수료와 정확히 같다. */
export function installment(salary: number, feePct: number, idx: number): number {
  const total = feeOf(salary, feePct);
  return Math.floor((total * idx) / 10) - Math.floor((total * (idx - 1)) / 10);
}
export const isPayday = (date: string) => { const m = Number(date.slice(5, 7)); return date.endsWith('-05') && m >= 2 && m <= 11; };
export const isPaid = (s: GameState, p: Player) =>
  (p.status === '프로' || p.status === '해외') && !(p.duty && onDuty(s, p)) && !!p.contract && p.contract.startYear <= s.year && p.contract.endYear >= s.year;

export function payCommissions(s: GameState) {
  const idx = Number(s.date.slice(5, 7)) - 1;
  for (const p of clients(s)) {
    // 구단이 지급을 미룬 달의 수수료는 분쟁이 끝날 때 같은 장부 키로 들어온다
    if (!isPaid(s, p) || !p.agent || s.cases?.some((c) => !c.end && c.key === `sal:${p.id}:${s.date.slice(0, 7)}`)) continue;
    post(s, `sal:${p.id}:${s.date.slice(0, 7)}`, '연봉 수수료', installment(p.contract!.salary, p.agent.fee, idx), `${p.name} 연봉 수수료 ${p.agent.fee}% (${idx}/10회)`, p.id);
    // 제휴를 맺은 나라에서 뛰는 선수의 수수료는 약속한 비율만큼 현지 회사와 나눈다
    const x = p.status === '해외' && !localCut(s, p) ? s.partners?.find((y) => y.league === leagueOf(p.overseas)?.id) : undefined;
    if (x) post(s, `pcut:${p.id}:${s.date.slice(0, 7)}`, '제휴 비용', -feeOf(installment(p.contract!.salary, p.agent.fee, idx), x.cut), `${p.name} 수수료 배분 ${x.cut}%`, p.id);
  }
}

/** 육성 지원금을 받는 선수. 선수협회가 작은 에이전시의 신인 육성을 돕는 돈이라 대형 오피스로 옮기면 끝난다 */
export const grantFor = (s: GameState) => (s.agency.office > 1 ? [] : clients(s).filter((p) => p.status === '프로' && p.nationality === '대한민국' && isPaid(s, p) && p.contract!.salary <= 5000));
/** 연봉 수수료와 같은 날, 달마다 한 번만 들어온다 */
export function payGrant(s: GameState) {
  const n = grantFor(s).length;
  if (n) post(s, `grant:${s.date.slice(0, 7)}`, '육성 지원금', n * GROW_GRANT, `선수협회 육성 지원금, 선수 ${n}명`);
}

/** 본사 지역과 난이도를 반영한 월 임대료 */
export const rentOf = (s: GameState, level: number) => Math.round(OFFICES[level].rent * rentFactor(s.agency.region, s.agency.philosophy) * DIFF[s.difficulty].cost);
/** 전담팀 월 인건비 */
export const wageOf = (s: GameState, level: number) => Math.round(OFFICES[level].wage * DIFF[s.difficulty].cost);
/** 해외 지사의 월 운영비. 나라를 고르지 않으면 모두 더한다 */
export const branchCost = (s: GameState, k?: 'AMB' | 'JPL', lv = k ? s.agency.branch?.[k]?.lv ?? 0 : 0): number => (k ? Math.round((BRANCHES[k].lv[lv - 1]?.cost ?? 0) * DIFF[s.difficulty].cost) : branchCost(s, 'AMB') + branchCost(s, 'JPL'));
/** 아마추어와 연봉 5,000만 원 이하 선수는 관리비가 절반이다. 신인을 키우는 회사가 손해 보지 않게 한다 */
const careOf = (p: Player) => (CARE_COST + p.fame * 0.4) * (p.status === '아마추어' || (p.contract && p.contract.salary <= 5000) ? 0.5 : 1);
export function monthlyCosts(s: GameState) {
  const f = DIFF[s.difficulty].cost;
  const rent = rentOf(s, s.agency.office), staff = wageOf(s, s.agency.office);
  const care = Math.round(clients(s).reduce((n, p) => n + careOf(p), 0) * f * careFactor(s.agency.philosophy));
  const branch = branchCost(s);
  return { rent, staff, care, branch, total: rent + staff + care + branch };
}
/** 한 선수에게서 지급월마다 받는 연봉 수수료. 지사 선수는 현지 에이전트 몫을 뺀다 */
export const expectedFeeOf = (s: GameState, p: Player) => (isPaid(s, p) && p.agent ? (feeOf(p.contract!.salary, p.agent.fee) / 10) * (1 - localCut(s, p) / 100) : 0);
export const expectedMonthlyFee = (s: GameState) => clients(s).reduce((n, p) => n + expectedFeeOf(s, p), 0);

/** 매월 1일 정산서 발행. 출금은 사용자가 승인하거나, 사용자가 자동 승인을 직접 켜 둔 때에만 일어난다. */
export function issueBill(s: GameState) {
  const ym = s.date.slice(0, 7);
  if (s.done[`bill:${ym}`]) return;
  s.done[`bill:${ym}`] = true;
  const c = monthlyCosts(s);
  const R = s.agency.rehab, late = s.agency.overdue ? Math.ceil(s.agency.overdue * 0.05) : 0, part = R ? Math.ceil(R.debt / Math.max(1, R.left)) : 0;
  const total = c.total + s.agency.overdue + late + part;
  const lines = [`임대료 ${won(c.rent)}`, `인건비 ${won(c.staff)}`, `선수 관리비 ${won(c.care)}`, ...(c.branch ? [`해외 지사 ${won(c.branch)}`] : [])];
  if (s.agency.overdue) lines.push(`미납금 ${won(s.agency.overdue)}`, `연체료 ${won(late)}`);
  if (R) lines.push(`회생 분납금 ${won(part)}(남은 ${R.left}회)`);
  const it: InboxItem = {
    id: nextId(s, 'i'), type: 'bill', blocking: true, date: s.date, amount: total,
    title: `${Number(ym.slice(5))}월 정산`, body: lines.join(' · '),
    data: { ym, rent: c.rent, staff: c.staff, care: c.care, overdue: s.agency.overdue, late, ...(c.branch ? { branch: c.branch } : {}), ...(part ? { part } : {}) },
    options: [
      { id: 'pay', label: `${won(total)} 지급`, primary: true },
      { id: 'defer', label: '지급 연기', hint: R ? '회생 절차에서 두 번 밀리면 절차가 중단됩니다.' : '명성 하락, 다음 달 연체료 5%. 3개월 연속 연기하면 회생 절차나 폐업을 골라야 합니다.' },
    ],
  };
  if (s.agency.autoPay && !s.agency.overdue && canPay(s, total)) resolveBill(s, it, 'pay');
  else s.inbox.unshift(it);
}

export function resolveBill(s: GameState, it: InboxItem, option: string): string | null {
  const d = it.data!;
  const ym = String(d.ym);
  const total = it.amount!;
  if (option === 'pay') {
    if (!canPay(s, total)) return `자금이 ${won(total - s.agency.cash)} 부족합니다. 지급을 연기하거나 비용을 줄여야 합니다.`;
    // 이월된 미납금은 최초 발생 항목 대신 하나의 줄로 정산한다
    post(s, `rent:${ym}`, '사무실 임대료', -Number(d.rent), `${ym} 임대료`);
    post(s, `wage:${ym}`, '직원 급여', -Number(d.staff), `${ym} 인건비`);
    post(s, `care:${ym}`, '선수 관리비', -Number(d.care), `${ym} 선수 관리비`);
    post(s, `branch:${ym}`, '해외 지사', -Number(d.branch ?? 0), `${ym} 해외 지사 운영비`);
    post(s, `overdue:${ym}`, '연체료', -(Number(d.overdue) + Number(d.late)), `이월 미납금 ${won(Number(d.overdue))} + 연체료 ${won(Number(d.late))}`);
    s.agency.overdue = 0;
    s.agency.deferCount = 0;
    const R = s.agency.rehab, part = Number(d.part ?? 0);
    if (R && part) {
      post(s, `rehab:${ym}`, '연체료', -part, `회생 분납금 (남은 ${R.left - 1}회)`);
      R.debt -= part; R.left--;
      if (R.left <= 0 || R.debt <= 0) { delete s.agency.rehab; s.agency.rehabbed = s.date; addReputation(s, 2); addNews(s, '에이전시', `${s.agency.name}, 회생 절차 졸업`, '밀린 운영비를 모두 갚고 정상 운영으로 돌아왔다.', { mine: true }); }
    }
    return null;
  }
  if (s.agency.rehab) {
    const R = s.agency.rehab; R.debt += total - Number(d.part ?? 0); R.miss++;
    if (R.miss >= 2) pushCrisis(s);
    return null;
  }
  s.agency.overdue = total;
  s.agency.deferCount++;
  addReputation(s, -2);
  clients(s).forEach((p) => addTrust(p, -2));
  if (s.agency.deferCount >= 3) pushCrisis(s);
  return null;
}

export function summarize(s: GameState, from: string, to: string) {
  let revenue = 0, expense = 0;
  const by: Record<string, number> = {};
  for (const l of s.ledger) {
    if (l.date < from || l.date > to) continue;
    if (l.amount > 0) revenue += l.amount; else expense -= l.amount;
    by[l.category] = (by[l.category] ?? 0) + l.amount;
  }
  return { revenue, expense, net: revenue - expense, by };
}
