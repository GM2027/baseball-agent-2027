/** 선수 영입·갱신·해지와 스카우팅 */
import { gain } from './skill';
import type { AgentExtra, GameState, Player, ScoutMission } from './types';
import { breakFee, extraBlock, extraFactors, extraOf, extraScore, toContract } from './agentTerms';
import { BRANCHES, DIFF, FEE_MAX, FEE_MIN, HQ, MISSION_COST, MISSION_FINDS, OFFICES, REPORT_COST } from './data/config';
import {
  addDays, addNews, addReputation, addTrust, addYears, ageOf, chance, clamp, clients, diffDays, fmtShort, hash01, josa, nextId, range, rnd, shuffle, teamSkill, won,
} from './util';
import { agencyDemand } from './value';
import { canPay, post } from './finance';
import { checkFirstGoal, effect, power } from './founding';
import { checkLegacy, recordClient } from './legacy';
import { addDealSat, startRelation } from './relations';
import { agencyNeeds, hasNeed } from './needs';
import { prizePull } from './gala';
import { note } from './report';
import { appeal, noteMove, rivalFee, versus } from './rivals';
import { storyClient } from './story';
import { addFind, kindOf, stageForm } from './gems';
import { isNative, meetNatives, nativeBarrier } from './foreign';
import { closeCase } from './trip';
import { dropPlans } from './brand';
import { isMajor, type OpenId } from './data/overseas';
import { branchLv, landOf, rooted, seatMax, seatOf, seatRoom } from './branch';

export interface Result { ok: boolean; msg: string; again?: boolean }
const no = (msg: string): Result => ({ ok: false, msg });

export const RENEW_WINDOW = 120;
const APPROACH_WINDOW = 90;

/**
 * 영입할 수 있는 범위: 0 고교·대학 유망주와 독립리그 선수, 1 프로 2군과 무소속 선수까지, 2 1군과 FA 선수까지. 한 번 넓어지면 줄지 않는다.
 * scopeNew가 없는 저장의 1은 1군까지 열려 있던 이전 규칙이라 2로 본다.
 */
export const recruitScope = (s: GameState) => Math.max(Math.min(2, s.legacy.grade), s.agency.scope === 1 && !s.agency.scopeNew ? 2 : s.agency.scope ?? 0);
/** 이 선수를 영입하는 데 필요한 범위 */
export const scopeNeed = (p: Player) => (p.status === '프로' ? (p.squad === '1군' ? 2 : 1) : p.status === '무소속' && !indie(p) ? (p.faMarket ? 2 : 1) : 0);
export const scopeText = (need: 1 | 2) => `${need === 1 ? '프로 2군과 무소속 선수는' : '프로 1군과 FA 선수는'} ${need === 1 ? '지역' : '유망'} 에이전시 단계부터 영입할 수 있습니다.`;
/** 구단과 계약하지 않고 독립리그에서 뛰는 선수. 처음부터 영입할 수 있다 */
export const indie = (p: Player) => p.status === '무소속' && !!p.indie && !p.faMarket;
/** 스카우팅(발굴 의뢰, 제보, 대회 소식, 리포트)으로 알아낸 선수인지. 발굴 화면에는 이 선수들만 나오고, 알아내야 영입을 제안할 수 있다 */
export const found = (p: Player) => p.agencyId === 'me' || p.scout > 0;
const branchNeed = (k: OpenId) => `${BRANCHES[k].land} 선수는 ${BRANCHES[k].land} 지사를 열어야 영입할 수 있습니다. 지사는 ${OFFICES[HQ].name}에 입주하고 글로벌 에이전시로 성장하면 열 수 있습니다.`;
/** 영입·갱신 제안이 가능한 상태인지 */
export function recruitBlock(s: GameState, p: Player): string | null {
  if (p.status === '은퇴') return '은퇴한 선수입니다.';
  if (p.nationality !== '대한민국' && !isNative(p) && p.agencyId !== 'me') return '외국인 선수는 해외 에이전시와 전속 계약 중입니다.';
  if (p.agencyId !== 'me') {
    const land = isNative(p) ? landOf(p) : null;
    if (p.status === '해외' && !land) return '해외 구단 소속 선수는 영입할 수 없습니다.';
    if (land && !branchLv(s, land)) return branchNeed(land);
    const need = scopeNeed(p);
    if (need && recruitScope(s) < need) return scopeText(need as 1 | 2);
  }
  if (p.recruitCooldown && p.recruitCooldown > s.date) return `재협상 대기 중입니다. ${fmtShort(p.recruitCooldown)} 이후 다시 제안할 수 있습니다.`;
  if (p.agencyId === 'me') {
    const left = diffDays(s.date, p.agent!.end);
    return left > RENEW_WINDOW ? `갱신 협상은 만료 ${RENEW_WINDOW}일 전부터 가능합니다. (${left}일 남음)` : null;
  }
  if (p.agencyId && p.agent) {
    const left = diffDays(s.date, p.agent.end);
    if (left > APPROACH_WINDOW && p.trust >= 35) return `현 에이전시와 ${left}일 계약이 남아 있습니다. 만료 ${APPROACH_WINDOW}일 전부터 접촉할 수 있습니다.`;
  }
  return null;
}

/** 선수의 요구 조건 */
export function wishes(s: GameState, p: Player): { fee: number; years: number } {
  const h = hash01(p.id + 'fee');
  let fee = 5 + h * 1.5 - (p.fame / 100) * 1.2 + s.agency.reputation / 45;
  if (p.priority === '낮은 수수료') fee -= 1.2; else if (hasNeed(s, p, 'fee')) fee -= 0.7;
  if (p.agencyId === 'me') fee += (p.trust - 50) / 40;
  const years = p.priority === '짧은 계약' ? 1 : p.priority === '장기 동행' ? 3 : 2;
  return { fee: clamp(Math.round(fee * 2) / 2, FEE_MIN, FEE_MAX), years };
}

/** 고교생은 미성년자라 보호자의 동의가 있어야 계약할 수 있다 */
export const minor = (p: Player) => p.status === '아마추어' && p.school?.level === '고교';
/** 보호자의 마음. 직접 만났는지, 회사가 얼마나 자랐는지, 수수료가 과하지 않은지를 본다 */
const guardian = (s: GameState, p: Player, over: number) => (minor(p) ? clamp((p.tie ? 3 + p.tie * 0.03 : -3) + s.legacy.grade * 0.8 - Math.max(0, over) * 1.5, -6, 7) : 0);

export const signCost = (p: Player) => (p.agencyId === 'me' ? 0 : Math.round((20 + agencyDemand(p) * 7) / 10) * 10);

/** 유망한 선수일수록 회사를 신중하게 고른다. 같은 처지의 선수보다 능력치가 높은 만큼 어려워지고, 화면에 보이는 OVR만 쓴다 */
const picky = (p: Player) => -clamp((p.ovr - (p.status === '아마추어' ? 38 : p.status === '무소속' && !p.faMarket ? 42 : p.squad === '2군' ? 48 : 60)) * 0.5, 0, 9);

/** 영입 가능성을 만드는 요인. 더한 값이 클수록 쉽다. 화면에도 같은 목록을 보여 준다 */
export function recruitFactors(s: GameState, p: Player, fee: number, years: number, extra?: AgentExtra): { name: string; v: number }[] {
  const w = wishes(s, p), demand = agencyDemand(p), rep = s.agency.reputation, out: { name: string; v: number }[] = [];
  const add = (name: string, v: number) => { if (v) out.push({ name, v }); };
  const needs = agencyNeeds(s, p, fee, w.fee).reduce((n, x) => n + (x.ok ? 2.5 : x.must ? -8 : -2.5), 0);
  if (p.agencyId === 'me') {
    add('', 8);
    add('신뢰도', (p.trust - 45) * 0.55 - (p.trust < 30 ? 8 : 0)); add('회사 명성', clamp((rep - demand) * 0.2, -10, 8));
    add('계약 만족도', clamp(((p.rel?.deal ?? 50) - 50) * 0.07, -3, 3)); add('다른 에이전시의 제안', p.rel?.suitor ? -4 : 0); add('요구 조건', needs * 0.6);
  } else {
    const mine = clients(s), n = mine.length;
    add('', 1 + DIFF[s.difficulty].recruit);
    add('선수의 실력', picky(p));
    add('회사 명성과 선수의 인지도', rep - demand + (p.priority === '에이전시 명성' ? clamp((rep - demand) * 0.2, -6, 6) : 0));
    // 무명 선수와 새 회사를 찾는 선수는 이름값을 덜 따진다
    add('선수의 처지', p.status === '무소속' && !p.faMarket ? 3 : p.status === '아마추어' ? 1 : 0);
    add('에이전시 성장 단계와 전담팀', teamSkill(s) * 0.07 + effect.recruit(s, p) + (power(s) - 30) * 0.05);
    add('해외 활동 경험과 인맥', nativeBarrier(s, p));
    const land = isNative(p) ? landOf(p) : null; if (land) add('지사의 현지 기반', rooted(s, land));
    // 가까운 사이일수록 옮기기 어렵고, 틈이 벌어졌으면 쉽다
    if (p.agencyId) add('현재 에이전시와의 관계', -(p.agent && diffDays(s.date, p.agent.end) <= APPROACH_WINDOW ? 9 : 14) - clamp((p.trust - 50) * 0.15, -5, 6));
    add('우리가 쌓은 관계', (p.tie ?? 0) * 0.14 + (p.scout >= 60 ? 3 : 0));
    add('선수 관리 실적', (n ? clamp((mine.reduce((v, c) => v + c.trust, 0) / n - 55) * 0.15, -4, 4) : 0) + (p.priority === '세심한 관리' ? clamp((14 - n) * 0.4, -6, 5) : 0));
    // 스타 선수는 그에 걸맞은 계약 경험을 요구한다
    if (demand > 40) add('계약 경험', -(demand - 40) * 0.25 * (1 - Math.min(1, s.legacy.feats.total / ((demand - 40) * 20000))));
    add('최근 활약', -Math.min(4, p.awards.filter((a) => Number(a.slice(0, 4)) >= s.year - 1 && !a.endsWith('국가대표')).length * 1.5));
    add('시상식 수상', prizePull(s, 'me')); add('요구 조건', needs);
    if (p.rivalBid) {
      const r = s.rivals.find((x) => x.id === p.rivalBid!.agencyId), v = r && versus(s, p, r, fee, p.rivalBid.fee), edge = v ? v.me.reduce((n, x, i) => n + x - v.them[i], 0) / v.me.length : 0;
      add('경쟁 에이전시', -5 - Math.max(0, fee - p.rivalBid.fee) * 2 - (p.rivalBid.others?.length ?? 0) * 1.5 + clamp(edge * 0.12, -4, 4));
    }
  }
  const over = fee - w.fee;
  if (p.agencyId !== 'me') add('보호자 동의', guardian(s, p, over));
  add('수수료', over > 0 ? -over * (p.priority === '낮은 수수료' ? 9 : 6) : Math.min(7, -over * 2.5));
  for (const x of extraFactors(p, fee, extra)) add(x.name, x.v);
  // 강한 신뢰가 있으면 긴 계약도 흔쾌히 받아들인다
  if (!(p.agencyId === 'me' && p.trust >= 80 && years > w.years)) add('계약 기간', -Math.abs(years - w.years) * (p.priority === '짧은 계약' || p.priority === '장기 동행' ? 6 : 3));
  return out;
}
export const recruitChance = (s: GameState, p: Player, fee: number, years: number, extra?: AgentExtra) => clamp(1 / (1 + Math.exp(-recruitFactors(s, p, fee, years, extra).reduce((n, x) => n + x.v, 0) / 9)), 0.01, 0.97);
/** 선수가 말한 조건을 그대로 제시했을 때의 성공률과 영입 난이도 */
export const wishOdds = (s: GameState, p: Player) => { const w = wishes(s, p); return recruitChance(s, p, w.fee, w.years); };
export const LEVELS: [number, string][] = [[0.72, '매우 쉬움'], [0.5, '쉬움'], [0.28, '보통'], [0.1, '어려움'], [0, '매우 어려움']];
export const levelOf = (odds: number) => LEVELS.findIndex(([v]) => odds >= v);

/** 아직 우리 선수가 아니어도 만나서 관계를 쌓는다. 다른 에이전시와 계약 중인 선수도 만날 수 있다 */
export const VISIT_GAP = 14;
export const visitBlock = (s: GameState, p: Player) => (p.agencyId === 'me' || p.status === '은퇴' || (p.nationality !== '대한민국' && !isNative(p)) ? '만날 수 없는 선수입니다.' : (p.tie ?? 0) >= 100 ? '이미 두터운 사이입니다.'
  : p.tieAt && diffDays(p.tieAt, s.date) < VISIT_GAP ? `${fmtShort(addDays(p.tieAt, VISIT_GAP))}부터 가능` : s.agency.ap < 1 ? '활동력 부족' : null);
export function visit(s: GameState, pid: string): Result {
  const p = s.players[pid], b = p ? visitBlock(s, p) : '선수를 찾을 수 없습니다.';
  if (b) return no(b);
  s.agency.ap--;
  const v = Math.round(10 + power(s) * 0.14 + (p.personality === '낙천' || p.personality === '의리' ? 3 : p.personality === '신중' ? -3 : 0));
  p.tie = Math.min(100, (p.tie ?? 0) + v); p.tieAt = s.date;
  return { ok: true, msg: `${josa(p.name, '과/와')} 이야기를 나눴습니다. 관계 ${p.tie} / 100` };
}

function takeOn(s: GameState, p: Player, fee: number, years: number, extra?: AgentExtra) {
  const renew = p.agencyId === 'me';
  const cost = signCost(p);
  const id = nextId(s, 'a');
  if (cost) post(s, `sign:${id}`, '영입 비용', -cost, `${p.name} 영입 비용`, p.id);
  const base = renew && p.agent!.end > s.date ? p.agent!.end : s.date;
  if (s.tally) { if (renew) s.tally.renewed++; else note(s, 'joined', p, p.agencyId ? '다른 에이전시에서 이적' : undefined); }
  if (!renew) p.joined = s.date;
  if (renew) { addDealSat(p, (p.agent!.fee - fee) * 4); delete p.rel?.suitor; delete p.rel?.raid; }
  // 조항을 따로 정하지 않은 재계약은 지금 조항을 이어 간다
  const more = toContract(s, p, fee, extra ?? extraOf(p.agent, p));
  p.agencyId = 'me';
  p.agent = { since: s.date, end: addYears(base, years), fee, ...more };
  delete p.rivalBid; delete p.promised; delete p.recruitCooldown; delete p.refused;
  s.inbox = s.inbox.filter((i) => !(i.type === 'agentExpiry' && i.playerId === p.id));
  if (renew) addTrust(p, 5);
  else {
    startRelation(s, p); storyClient(s, p);
    p.trust = Math.round(55 + (p.tie ?? 0) * 0.1 + agencyNeeds(s, p, fee, fee).filter((x) => x.ok).length * 2); delete p.tie; delete p.tieAt; p.scout = 100; p.shortlist = false; p.lastMeeting = s.date;
    addReputation(s, clamp(0.3 + agencyDemand(p) / 18, 0.3, 4));
    checkFirstGoal(s, p);
  }
  addNews(s, '에이전시', renew ? `${p.name}, ${josa(s.agency.name, '과/와')} 재계약` : `${s.agency.name}, ${p.name} 영입`, `${minor(p) ? '보호자의 동의를 받아 ' : ''}${years}년 계약, 수수료 ${fee}%.${more.bonusFee !== undefined ? ` 계약금 수수료 ${more.bonusFee}%.` : ''}${more.vows ? ` 선수에게 한 약속 ${more.vows.length}가지를 계약에 넣었다.` : ''}`, { playerId: p.id, mine: true, ev: renew ? 'contract_renewal' : 'new_client' });
  recordClient(s, p);
  checkLegacy(s);
}

export function propose(s: GameState, pid: string, fee: number, years: number, extra?: AgentExtra): Result {
  const p = s.players[pid];
  if (!p) return no('선수를 찾을 수 없습니다.');
  const block = recruitBlock(s, p);
  if (block) return no(block);
  if (!Number.isFinite(fee) || fee < FEE_MIN || fee > FEE_MAX || Math.round(fee * 10) !== fee * 10) return no(`수수료는 ${FEE_MIN}~${FEE_MAX}% 사이여야 합니다.`);
  if (![1, 2, 3].includes(years)) return no('계약 기간은 1~3년입니다.');
  const wrong = extraBlock(p, extra); if (wrong) return no(wrong);
  const mine = p.agencyId === 'me';
  const seat = seatOf(s, p);
  if (!mine && seatRoom(s, seat) <= 0) return no(seat !== 'home' ? `${BRANCHES[seat].land} 지사의 정원 ${seatMax(s, seat)}명이 찼습니다.${branchLv(s, seat) < BRANCHES[seat].lv.length ? ' 지사를 넓히세요.' : ''}` : '사무실 규모로 관리할 수 있는 선수 수를 넘었습니다. 사무실을 확장하세요.');
  const cost = signCost(p);
  if (!canPay(s, cost)) return no(`영입 비용 ${won(cost)}이 부족합니다.`);

  const deal = p.promised;
  if (deal && diffDays(deal.date, s.date) <= 7 && fee <= deal.fee && years === deal.years && extraScore(p, fee, extra) >= 0) {
    takeOn(s, p, fee, years, extra);
    return { ok: true, msg: `${josa(p.name, '이/가')} 약속대로 계약서에 서명했습니다.` };
  }
  const second = !!p.rivalBid;
  if (!second) {
    if (s.agency.ap < 1) return no('이번 주 활동력이 부족합니다. 월요일에 회복됩니다.');
    s.agency.ap--;
  }
  const prob = recruitChance(s, p, fee, years, extra);
  const demand = agencyDemand(p);

  if (!mine && !second && prob > 0.12 && chance(s, clamp((0.08 + demand / 130) * DIFF[s.difficulty].rivals, 0, 0.7))) {
    const list = s.rivals.filter((r) => r.id !== p.agencyId && Math.abs(r.reputation - demand) < 30);
    if (list.length) {
      // 한 곳에서 세 곳까지 함께 뛰어들고, 선수가 가장 끌리는 곳이 우리의 상대가 된다
      const n = 1 + Number(chance(s, 0.4)) + Number(demand > 35 && chance(s, 0.35));
      const bids = shuffle(s, list).slice(0, n).map((r) => { const fee = rivalFee(s, r, p); return { r, fee, v: appeal(s, p, r, fee) }; }).sort((a, b) => b.v - a.v), r = bids[0].r;
      p.rivalBid = { agencyId: r.id, fee: bids[0].fee, date: s.date, ...(bids.length > 1 ? { others: bids.slice(1).map((b) => ({ agencyId: b.r.id, fee: b.fee })) } : {}) };
      return { ok: false, again: true, msg: `${bids.length > 1 ? `${bids.map((b) => b.r.name).join(', ')} ${bids.length}곳이 경쟁에 뛰어들었습니다. 선수는 ${josa(r.name, '을/를')}` : `${josa(r.name, '이/가')} 경쟁에 뛰어들었습니다. 선수가`} 가장 좋게 보고 있으며 수수료는 ${p.rivalBid.fee}%입니다. 조건을 조정해 한 번 더 제안할 수 있습니다.` };
    }
  }
  const roll = rnd(s);
  if (roll < prob) {
    takeOn(s, p, fee, years, extra);
    return { ok: true, msg: `${minor(p) ? '보호자의 동의를 받아 ' : ''}${josa(p.name, '과/와')} ${years}년, 수수료 ${fee}% 계약을 맺었습니다.` };
  }
  const w = wishes(s, p);
  if (roll < recruitChance(s, p, w.fee, w.years)) {
    p.promised = { fee: w.fee, years: w.years, date: s.date };
    return { ok: false, again: true, msg: `${josa(p.name, '은/는')} "수수료 ${w.fee}%, ${w.years}년이면 계약하겠다"고 답했습니다.` };
  }
  // 거절이 되풀이될수록 더 오래 기다려야 한다. 1년이 지나면 잊는다
  const times = p.refused && diffDays(p.refused.d, s.date) < 365 ? p.refused.n + 1 : 1;
  p.refused = { n: times, d: s.date };
  p.recruitCooldown = addDays(s.date, mine ? 14 : [30, 60, 120][Math.min(2, times - 1)]);
  if (p.rivalBid) {
    const r = s.rivals.find((x) => x.id === p.rivalBid!.agencyId);
    if (r) {
      rivalSign(s, p, r.id, p.rivalBid.fee);
      addNews(s, '업계', `${p.name}, ${r.name} 선택`, `${josa(s.agency.name, '과/와')}의 경쟁 끝에 ${r.name}에 합류했다.`, { playerId: p.id, mine: true });
      return no(`${josa(p.name, '은/는')} ${josa(r.name, '을/를')} 선택했습니다.`);
    }
  }
  if (mine) { addTrust(p, -2); return no(`${josa(p.name, '이/가')} 재계약을 보류했습니다. 신뢰도를 높인 뒤 다시 제안하세요.`); }
  return no(`${josa(p.name, '이/가')} 제안을 거절했습니다.${demand > s.agency.reputation + 20 ? ' 에이전시 명성이 더 필요해 보입니다.' : minor(p) && !p.tie ? ' 보호자가 아직 우리 회사를 잘 모릅니다. 먼저 만나 보세요.' : ''} ${fmtShort(p.recruitCooldown)}까지는 다시 제안할 수 없습니다.`);
}

export function rivalSign(s: GameState, p: Player, rid: string, fee?: number) {
  const again = p.agencyId === rid, r = s.rivals.find((x) => x.id === rid);
  if (!again && (p.ovr >= 60 || p.status === '아마추어')) noteMove(s, rid, `${p.name}(${p.pos}) 영입`);
  if (!again) p.joined = s.date;
  p.agencyId = rid;
  p.agent = { since: s.date, end: addDays(s.date, Math.round(range(s, 365, 1095))), fee: fee ?? (r ? rivalFee(s, r, p) : 5.5) };
  p.trust = Math.round(range(s, 40, 75));
  delete p.rivalBid; delete p.promised;
}

/** 선수가 우리 에이전시를 떠난다 */
export function leave(s: GameState, p: Player, why = '계약 종료') {
  note(s, 'left', p, why);
  if (why !== '은퇴' && s.legacy.base) s.legacy.base.lost++;
  delete p.joined;
  p.agencyId = null; p.agent = null; p.trust = 50;
  p.recruitCooldown = addDays(s.date, 90);
  delete p.promised; delete p.rivalBid; delete p.recent; delete p.rel; delete p.arc; delete p.watch; delete p.job;
  s.negotiations.forEach((n) => { if (n.playerId === p.id && n.status === '진행') n.status = '종료'; });
  s.inbox = s.inbox.filter((i) => i.playerId !== p.id);
  for (const w of s.works ?? []) if (w.pid === p.id && !w.end) { w.st = '해결 실패'; w.end = s.date; w.res = '선수가 회사를 떠나 업무를 끝냈습니다.'; delete w.ans; delete w.win; }
  closeCase(s, p, '종료', '선수가 회사를 떠나 업무를 끝냈습니다.');
  dropPlans(s, p);
}

export function terminate(s: GameState, pid: string): Result {
  const p = s.players[pid];
  if (p?.agencyId !== 'me') return no('소속 선수가 아닙니다.');
  const cost = breakFee(s, p);
  if (!canPay(s, cost)) return no(`선수에게 줄 위약금이 ${won(cost - s.agency.cash)} 부족합니다.`);
  if (cost) post(s, `quit:${nextId(s, 'q')}`, '해지 위약금', -cost, `${p.name} 에이전트 계약 해지`, p.id);
  leave(s, p, '우리가 해지');
  addReputation(s, -1);
  clients(s).forEach((c) => addTrust(c, -1));
  addNews(s, '에이전시', `${josa(p.name, '과/와')}의 에이전트 계약 해지`, `${cost ? `위약금 ${won(cost)}을 지급했다. ` : ''}계약 기간 중 해지로 명성과 다른 선수들의 신뢰도가 조금 하락했다.`, { playerId: p.id, mine: true });
  return { ok: true, msg: `${josa(p.name, '과/와')}의 계약을 해지했습니다.${cost ? ` 위약금 ${won(cost)}을 지급했습니다.` : ''}` };
}

/* ---------- 스카우팅 ---------- */
export function scoutReport(s: GameState, pid: string): Result {
  const p = s.players[pid];
  if (!p || p.agencyId === 'me' || p.scout >= 100) return no('더 파악할 정보가 없습니다.');
  if (s.agency.ap < 1) return no('이번 주 활동력이 부족합니다.');
  if (!canPay(s, REPORT_COST)) return no('자금이 부족합니다.');
  s.agency.ap--;
  post(s, `report:${nextId(s, 'r')}`, '스카우팅', -REPORT_COST, `${p.name} 스카우팅 리포트`, p.id);
  p.scout = Math.min(100, Math.round(p.scout + 45 + teamSkill(s) * 0.35 + effect.report(s)));
  return { ok: true, msg: `${p.name} 스카우팅 리포트를 작성했습니다.` };
}

export const missionLimit = (s: GameState) => 1 + s.agency.office;
/** 해외 지사에 맡기는 발굴이면 그 지사 */
const post2 = (focus: ScoutMission['focus']) => (focus === '미국' || focus === '일본' || focus === '대만' ? landOf({ nationality: focus }) : null);
export const missionCost = (focus: ScoutMission['focus']) => { const k = post2(focus); return k ? BRANCHES[k].scout : MISSION_COST; };
export const missionLock = (s: GameState, focus: ScoutMission['focus']) => (post2(focus) ? (branchLv(s, post2(focus)!) ? null : branchNeed(post2(focus)!)) : focus === '해외' ? '해외 선수는 영입할 수 없습니다.' : (focus === '2군' || focus === '무소속') && recruitScope(s) < 1 ? scopeText(1) : focus === '1군' && recruitScope(s) < 2 ? scopeText(2) : null);
/** 스카우팅을 다시 할 수 있는 날. 지금 할 수 있으면 null. 본사와 해외 지사는 따로 센다 */
export function scoutAgain(s: GameState, focus: ScoutMission['focus'] = '고교'): string | null {
  const k = post2(focus), last0 = k ? s.agency.branch?.[k]?.scouted : s.scouted;
  if (!last0) return null;
  const [y, m, d] = last0.split('-').map(Number), ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1, last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const at = `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
  return at > s.date ? at : null;
}
export function startMission(s: GameState, focus: ScoutMission['focus']): Result {
  const lock = missionLock(s, focus); if (lock) return no(lock);
  const again = scoutAgain(s, focus); if (again) return no(`스카우팅은 한 달에 한 번 할 수 있습니다. ${fmtShort(again)}부터 가능합니다.`);
  if (s.missions.length >= missionLimit(s)) return no('동시에 진행할 수 있는 발굴 수를 넘었습니다.');
  if (s.agency.ap < 2) return no('활동력 2가 필요합니다.');
  const cost = missionCost(focus), land = post2(focus);
  if (!canPay(s, cost)) return no('자금이 부족합니다.');
  s.agency.ap -= 2; if (land) s.agency.branch![land]!.scouted = s.date; else s.scouted = s.date;
  const q = Math.min(100, teamSkill(s) + effect.mission(s));
  const id = nextId(s, 'm');
  post(s, `mission:${id}`, '스카우팅', -cost, `${focus} 선수 발굴`);
  s.missions.push({ id, focus, quality: q, due: addDays(s.date, Math.round(8 - q / 25)) });
  return { ok: true, msg: `${focus} 선수 발굴을 시작했습니다. ${fmtShort(s.missions[s.missions.length - 1].due)}에 결과가 나옵니다.` };
}

export function finishMissions(s: GameState): boolean {
  const due = s.missions.filter((m) => m.due <= s.date);
  if (!due.length) return false;
  s.missions = s.missions.filter((m) => m.due > s.date);
  for (const m of due) {
    // 해외 스카우팅이 있던 때 시작한 의뢰는 비용을 돌려준다
    if (m.focus === '해외') { post(s, `refund:${m.id}`, '스카우팅', 100, '해외 스카우팅 취소 환불'); addNews(s, '에이전시', '해외 스카우팅 취소', '이제 국내 선수만 영입할 수 있어 의뢰 비용을 돌려받았습니다.', { mine: true }); continue; }
    const land = post2(m.focus);
    const pool = Object.values(s.players).filter((p) => p.agencyId !== 'me' && (land ? isNative(p) && p.status === '해외' && landOf(p) === land : p.nationality === '대한민국') && !found(p) && !recruitBlock(s, p)
      && (land ? true : m.focus === '독립리그' ? indie(p) : m.focus === '무소속' ? p.status === '무소속' && ageOf(s, p) <= 34 : m.focus === '1군' ? p.status === '프로' && p.squad === '1군' : m.focus === '2군' ? p.status === '프로' && p.squad === '2군' && ageOf(s, p) <= 28 : p.status === '아마추어' && p.school?.level === m.focus));
    if (land && pool.length < MISSION_FINDS) {
      // 이미 살펴본 선수만 남았으면 새 얼굴을 찾아 나서고, 그래도 모자라면 오래전에 본 선수를 다시 살핀다
      if (isMajor(land)) pool.push(...meetNatives(s, land, MISSION_FINDS - pool.length));
      const seen = new Map(s.finds.map((f) => [f.pid, f.d]));
      if (pool.length < MISSION_FINDS) pool.push(...Object.values(s.players).filter((p) => p.agencyId !== 'me' && isNative(p) && p.status === '해외' && landOf(p) === land && !pool.includes(p) && !recruitBlock(s, p)).sort((a, b) => (seen.get(a.id) ?? '').localeCompare(seen.get(b.id) ?? '')).slice(0, MISSION_FINDS - pool.length));
    }
    const noise = 16 - m.quality * 0.13;
    // 눈에 띄는 선수 둘과, 지금 우리 회사가 영입할 만한 선수를 함께 찾아온다
    const top = pool.map((p) => ({ p, v: (m.focus === '1군' ? p.ovr : m.focus === '무소속' || m.focus === '독립리그' ? p.ovr * 0.7 + p.pot * 0.3 : p.pot) + (stageForm(p) ?? 0) * 3 + range(s, -noise, noise) - (p.agencyId ? 7 : 0) })).sort((a, b) => b.v - a.v).slice(0, 2).map((x) => x.p);
    const last = (p: Player) => !p.school || p.school.grade === (p.school.level === '고교' ? 3 : 4);
    const near = shuffle(s, pool.filter((p) => !top.includes(p))).sort((a, b) => Number(last(b)) - Number(last(a))).slice(0, 12 + Math.round(m.quality / 8))
      .map((p) => ({ p, v: wishOdds(s, p) * 45 + p.ovr * 0.6 + (stageForm(p) ?? 0) * 2 + range(s, -noise, noise) * 0.4 })).sort((a, b) => b.v - a.v).slice(0, MISSION_FINDS - top.length).map((x) => x.p);
    const list = [...top, ...near]; gain(s, 'data', 3);
    for (const p of list) addFind(s, p, '의뢰', 60 + m.quality * 0.35);
    if (list.length) s.inbox.unshift({
      id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 45), title: `${m.focus} 발굴 보고서 ${list.length}건 도착`,
      body: list.map((p) => `${p.name}(${kindOf(s, p)}, ${p.pos}, ${ageOf(s, p)}세, OVR ${p.ovr})`).join(', '), options: [{ id: 'report', label: '보고서 보기', primary: true }, { id: 'ok', label: '확인' }],
    });
    addNews(s, '에이전시', `${m.focus} 선수 발굴 완료`, list.length ? `${list.map((p) => `${p.name}(${p.pos}, ${ageOf(s, p)}세)`).join(', ')} 선수를 찾았습니다. 선수 발굴 화면에서 살펴보고 영입을 제안할 수 있습니다.` : '새로 확인할 만한 선수가 없었습니다.', { mine: true, playerId: list[0]?.id });
  }
  return true;
}
