/**
 * 선수의 몸값을 이루는 금액들. 시장 가치, 적정 연봉, 실제 계약은 서로 따로 관리하고 여기서는 읽기만 한다.
 * 계약 신분마다 금액을 정하는 규정이 다르다.
 */
import type { GameState, Player } from './types';
import { MIN_SALARY } from './data/config';
import { leagueOf, LEAGUES } from './data/overseas';
import { RULES } from './data/teams';
import { clamp, dealTotal, tidy, won } from './util';
import { faLeft, faYears, leagueSalary, lgOf, lines, marketSalary, marketValue, targetSalary, valueOvr, warOf } from './value';

/* ---------- 외국인 선수와 아시아쿼터 ---------- */
/** 원/달러 환율은 해외 리그의 값을 그대로 쓴다 */
const usd = (v: number) => (v * LEAGUES.AMB.rate) / 10000;
/** 신규 외국인 선수 100만 달러, 아시아쿼터 20만 달러 상한 (만원) */
export const FOREIGN = { first: usd(1_000_000), again: usd(1_800_000), asia: usd(200_000), quota: 1 };
export const isAsia = (p: Player) => !!p.contract?.aq;
/** 국내 구단이 외국인 선수에게 줄 만한 한 해 연봉. 처음 오는 선수는 상한이 낮다 */
export function foreignPay(p: Player, first = false): number {
  const v = valueOvr(p);
  return isAsia(p) ? tidy(clamp(16000 * Math.exp((v - 68) * 0.06), 8000, FOREIGN.asia)) : tidy(clamp(72000 * Math.exp((v - 77) * 0.085), 35000, first ? FOREIGN.first : FOREIGN.again));
}

/* ---------- 계약 신분 ---------- */
export type PayKind = '신인' | '육성선수' | '재계약' | 'FA' | '방출 선수' | '외국인 선수' | '아시아쿼터' | '해외 리그';
export function payKind(p: Player): PayKind {
  if (p.status === '해외') return '해외 리그';
  if (p.status === '아마추어') return '신인';
  if (p.nationality !== '대한민국') return isAsia(p) ? '아시아쿼터' : '외국인 선수';
  if (p.status === '무소속') return p.faMarket ? 'FA' : '방출 선수';
  if (p.contract?.trainee) return '육성선수';
  return p.contract?.type === 'FA' || p.hadFa ? 'FA' : p.contract?.type === '신인' ? '신인' : '재계약';
}
/** 신분별 적정 연봉과 근거가 되는 규정 */
export function fairPay(s: GameState, p: Player): { kind: PayKind; pay: number; rule: string } {
  const kind = payKind(p), L = leagueOf(p.overseas ?? ''), m = marketSalary(s, p), out = (pay: number, rule: string) => ({ kind, pay: Math.max(MIN_SALARY, tidy(pay)), rule });
  switch (kind) {
    case '신인': return out(p.status === '프로' ? targetSalary(s, p) : MIN_SALARY, `첫해는 최저 연봉 ${won(MIN_SALARY)}과 지명 순위에 따른 계약금을 받습니다.`);
    case '육성선수': return out(MIN_SALARY, '정식 선수로 전환하기 전에는 계약금 없이 최저 연봉으로 1년씩 계약합니다.');
    case '재계약': return out(targetSalary(s, p), `원소속구단하고만 협상하므로 시장 가치보다 적게 받습니다. FA 자격까지 ${faLeft(p)}시즌 남았습니다.`);
    case 'FA': return out(m, `모든 구단과 협상할 수 있어 시장 가치가 그대로 반영됩니다. 계약 뒤 ${RULES.faAgain}시즌을 채우면 다시 자격을 얻습니다.`);
    case '방출 선수': return out(m * 0.62, '계약금 없이 짧은 입단 계약을 맺는 경우가 많습니다.');
    case '외국인 선수': return out(foreignPay(p), `구단마다 ${RULES.foreign}명까지. 처음 오는 선수는 100만 달러(${won(FOREIGN.first)})가 상한입니다.`);
    case '아시아쿼터': return out(foreignPay(p), `구단마다 ${FOREIGN.quota}명, 20만 달러(${won(FOREIGN.asia)})가 상한입니다.`);
    default: return L ? out(Math.max(L.min, leagueSalary(s, p, L)), `${L.name} 최저 연봉은 ${won(L.min)}입니다. 하부리그에서는 단계마다 정해진 연봉을 받습니다.`) : out(m, '');
  }
}

/* ---------- 프로필에 보여 줄 금액 ---------- */
export interface Sheet {
  kind: PayKind; rule: string; fair: number; value: number; years: number;
  /** 실제 계약: 한 해 연봉, 총액, 보장 금액, 인센티브, 남은 시즌 */
  deal?: { salary: number; total: number; sure: number; bonus: number; extra: number; left: number };
  /** 협상 중인 선수의 희망 금액 */
  hope?: { year: number; years: number };
  /** 이번 시즌이나 지난 시즌의 추정 WAR */
  war?: { y: number; v: number };
}
export function sheetOf(s: GameState, p: Player): Sheet {
  const f = fairPay(s, p), c = p.contract, n = p.agencyId === 'me' ? s.negotiations.find((x) => x.playerId === p.id && x.status === '진행') : undefined, l = lines(s, p)[0], w = l && !l.at ? warOf(p, l, lgOf(s, l.y)) : null;
  const years = c ? c.endYear - c.startYear + 1 : 0, sure = c ? c.salary * years + c.bonus : 0;
  return {
    kind: f.kind, rule: f.rule, fair: f.pay, value: marketValue(s, p), years: faYears(s, p),
    ...(c ? { deal: { salary: c.salary, total: dealTotal(c, years), sure, bonus: c.bonus, extra: (c.incentive + (c.perf ?? 0)) * years, left: Math.max(0, c.endYear - s.year + (s.date.slice(5) < '11-01' ? 1 : 0)) } } : {}),
    ...(n ? { hope: { year: n.want, years: n.wantYears } } : {}), ...(w !== null && w !== undefined ? { war: { y: l.y, v: Math.round(w * 10) / 10 } } : {}),
  };
}
