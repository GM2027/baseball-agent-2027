/** 선수 영입·갱신·해지와 스카우팅 */
import type { GameState, Player, ScoutMission } from './types';
import { DIFF, FEE_MAX, FEE_MIN, MISSION_COST, OFFICES, REPORT_COST } from './data/config';
import {
  addDays, addNews, addReputation, addTrust, addYears, ageOf, chance, clamp, clients, diffDays, fmtShort, hash01, josa, nextId, range, rnd, shuffle, teamSkill, won,
} from './util';
import { agencyDemand } from './value';
import { canPay, post } from './finance';
import { checkFirstGoal, effect, learn } from './founding';
import { checkLegacy, recordClient } from './legacy';
import { addDealSat, startRelation } from './relations';
import { appeal, noteMove, rivalFee } from './rivals';
import { storyClient } from './story';
import { addFind, kindOf, stageForm } from './gems';

export interface Result { ok: boolean; msg: string; again?: boolean }
const no = (msg: string): Result => ({ ok: false, msg });

export const RENEW_WINDOW = 120;
const APPROACH_WINDOW = 90;

/** 영입·갱신 제안이 가능한 상태인지 */
export function recruitBlock(s: GameState, p: Player): string | null {
  if (p.status === '은퇴') return '은퇴한 선수입니다.';
  if (p.nationality !== '대한민국') return '외국인 선수는 해외 에이전시와 전속 계약 중입니다.';
  if (p.recruitCooldown && p.recruitCooldown > s.date) return `${fmtShort(p.recruitCooldown)} 이후 다시 제안할 수 있습니다.`;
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
  if (p.priority === '낮은 수수료') fee -= 1.2;
  if (p.agencyId === 'me') fee += (p.trust - 50) / 40;
  const years = p.priority === '짧은 계약' ? 1 : p.priority === '장기 동행' ? 3 : 2;
  return { fee: clamp(Math.round(fee * 2) / 2, FEE_MIN, FEE_MAX), years };
}

export const signCost = (p: Player) => (p.agencyId === 'me' ? 0 : Math.round((20 + agencyDemand(p) * 7) / 10) * 10);

export function recruitChance(s: GameState, p: Player, fee: number, years: number): number {
  const w = wishes(s, p);
  const demand = agencyDemand(p);
  const rep = s.agency.reputation;
  let x: number;
  if (p.agencyId === 'me') x = 12 + (p.trust - 45) * 0.55 + clamp((rep - demand) * 0.2, -10, 8) + clamp(((p.rel?.deal ?? 50) - 50) * 0.07, -3, 3) - (p.trust < 30 ? 8 : 0) - (p.rel?.suitor ? 4 : 0);
  else {
    x = 11 + rep + teamSkill(s) * 0.07 + DIFF[s.difficulty].recruit + effect.recruit(s, p) - demand;
    if (p.agencyId) x -= p.agent && diffDays(s.date, p.agent.end) <= APPROACH_WINDOW ? 9 : 16;
    if (p.scout >= 60) x += 3;
    if (p.priority === '에이전시 명성') x += clamp((rep - demand) * 0.2, -6, 6);
    if (p.priority === '세심한 관리') x += clamp((14 - clients(s).length) * 0.4, -6, 5);
    if (p.rivalBid) x -= 5 + Math.max(0, fee - p.rivalBid.fee) * 2 + (p.rivalBid.others?.length ?? 0) * 1.5;
  }
  const over = fee - w.fee;
  x -= over > 0 ? over * (p.priority === '낮은 수수료' ? 9 : 6) : Math.max(-5, over * 2);
  // 강한 신뢰가 있으면 긴 계약도 흔쾌히 받아들인다
  if (!(p.agencyId === 'me' && p.trust >= 80 && years > w.years)) x -= Math.abs(years - w.years) * (p.priority === '짧은 계약' || p.priority === '장기 동행' ? 6 : 3);
  return clamp(1 / (1 + Math.exp(-x / 9)), 0.01, 0.97);
}

function takeOn(s: GameState, p: Player, fee: number, years: number) {
  const renew = p.agencyId === 'me';
  const cost = signCost(p);
  const id = nextId(s, 'a');
  if (cost) post(s, `sign:${id}`, '영입 비용', -cost, `${p.name} 영입 비용`, p.id);
  const base = renew && p.agent!.end > s.date ? p.agent!.end : s.date;
  if (renew) { addDealSat(p, (p.agent!.fee - fee) * 4); delete p.rel?.suitor; }
  p.agencyId = 'me';
  p.agent = { since: s.date, end: addYears(base, years), fee };
  delete p.rivalBid; delete p.promised; delete p.recruitCooldown;
  s.inbox = s.inbox.filter((i) => !(i.type === 'agentExpiry' && i.playerId === p.id));
  if (renew) addTrust(p, 5);
  else {
    startRelation(s, p); storyClient(s, p);
    p.trust = 55; p.scout = 100; p.shortlist = false; p.lastMeeting = s.date;
    addReputation(s, clamp(0.3 + agencyDemand(p) / 18, 0.3, 4));
    learn(s, 'network', 0.4);
    checkFirstGoal(s, p);
  }
  addNews(s, '에이전시', renew ? `${p.name}, ${josa(s.agency.name, '과/와')} 재계약` : `${s.agency.name}, ${p.name} 영입`, `${years}년 계약, 수수료 ${fee}%.`, { playerId: p.id, mine: true });
  recordClient(s, p);
  checkLegacy(s);
}

export function propose(s: GameState, pid: string, fee: number, years: number): Result {
  const p = s.players[pid];
  if (!p) return no('선수를 찾을 수 없습니다.');
  const block = recruitBlock(s, p);
  if (block) return no(block);
  if (!Number.isFinite(fee) || fee < FEE_MIN || fee > FEE_MAX || Math.round(fee * 10) !== fee * 10) return no(`수수료는 ${FEE_MIN}~${FEE_MAX}% 사이여야 합니다.`);
  if (![1, 2, 3].includes(years)) return no('계약 기간은 1~3년입니다.');
  const mine = p.agencyId === 'me';
  if (!mine && clients(s).length >= OFFICES[s.agency.office].clients) return no('사무실 규모로 관리할 수 있는 선수 수를 넘었습니다. 사무실을 확장하세요.');
  const cost = signCost(p);
  if (!canPay(s, cost)) return no(`영입 비용 ${won(cost)}이 부족합니다.`);

  const deal = p.promised;
  if (deal && diffDays(deal.date, s.date) <= 7 && fee <= deal.fee && years === deal.years) {
    takeOn(s, p, fee, years);
    return { ok: true, msg: `${josa(p.name, '이/가')} 약속대로 계약서에 서명했습니다.` };
  }
  const second = !!p.rivalBid;
  if (!second) {
    if (s.agency.ap < 1) return no('이번 주 활동력이 부족합니다. 월요일에 회복됩니다.');
    s.agency.ap--;
  }
  const prob = recruitChance(s, p, fee, years);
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
    takeOn(s, p, fee, years);
    return { ok: true, msg: `${josa(p.name, '과/와')} ${years}년, 수수료 ${fee}% 계약을 맺었습니다.` };
  }
  const w = wishes(s, p);
  if (roll < recruitChance(s, p, w.fee, w.years)) {
    p.promised = { fee: w.fee, years: w.years, date: s.date };
    return { ok: false, again: true, msg: `${josa(p.name, '은/는')} "수수료 ${w.fee}%, ${w.years}년이면 계약하겠다"고 답했습니다.` };
  }
  p.recruitCooldown = addDays(s.date, mine ? 14 : 21);
  if (p.rivalBid) {
    const r = s.rivals.find((x) => x.id === p.rivalBid!.agencyId);
    if (r) {
      rivalSign(s, p, r.id, p.rivalBid.fee);
      addNews(s, '업계', `${p.name}, ${r.name} 선택`, `${josa(s.agency.name, '과/와')}의 경쟁 끝에 ${r.name}에 합류했다.`, { playerId: p.id, mine: true });
      return no(`${josa(p.name, '은/는')} ${josa(r.name, '을/를')} 선택했습니다.`);
    }
  }
  if (mine) { addTrust(p, -2); return no(`${josa(p.name, '이/가')} 재계약을 보류했습니다. 신뢰도를 높인 뒤 다시 제안하세요.`); }
  return no(`${josa(p.name, '이/가')} 제안을 거절했습니다.${demand > s.agency.reputation + 20 ? ' 에이전시 명성이 더 필요해 보입니다.' : ''}`);
}

export function rivalSign(s: GameState, p: Player, rid: string, fee?: number) {
  const again = p.agencyId === rid, r = s.rivals.find((x) => x.id === rid);
  if (!again && (p.ovr >= 60 || p.status === '아마추어')) noteMove(s, rid, `${p.name}(${p.pos}) 영입`);
  p.agencyId = rid;
  p.agent = { since: s.date, end: addDays(s.date, Math.round(range(s, 365, 1095))), fee: fee ?? (r ? rivalFee(s, r, p) : 5.5) };
  p.trust = Math.round(range(s, 40, 75));
  delete p.rivalBid; delete p.promised;
}

/** 선수가 우리 에이전시를 떠난다 */
export function leave(s: GameState, p: Player) {
  p.agencyId = null; p.agent = null; p.trust = 50;
  p.recruitCooldown = addDays(s.date, 90);
  delete p.promised; delete p.rivalBid; delete p.recent; delete p.rel; delete p.arc;
  s.negotiations.forEach((n) => { if (n.playerId === p.id && n.status === '진행') n.status = '종료'; });
  s.inbox = s.inbox.filter((i) => i.playerId !== p.id);
}

export function terminate(s: GameState, pid: string): Result {
  const p = s.players[pid];
  if (p?.agencyId !== 'me') return no('소속 선수가 아닙니다.');
  leave(s, p);
  addReputation(s, -1);
  clients(s).forEach((c) => addTrust(c, -1));
  addNews(s, '에이전시', `${josa(p.name, '과/와')}의 에이전트 계약 해지`, '계약 기간 중 해지로 명성과 다른 선수들의 신뢰도가 조금 하락했다.', { playerId: p.id, mine: true });
  return { ok: true, msg: `${josa(p.name, '과/와')}의 계약을 해지했습니다.` };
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
  learn(s, 'scout', 0.12);
  return { ok: true, msg: `${p.name} 스카우팅 리포트를 작성했습니다.` };
}

export const missionLimit = (s: GameState) => 1 + s.agency.office;
export function startMission(s: GameState, focus: ScoutMission['focus']): Result {
  if (s.missions.length >= missionLimit(s)) return no('동시에 진행할 수 있는 발굴 수를 넘었습니다.');
  if (s.agency.ap < 2) return no('활동력 2가 필요합니다.');
  if (!canPay(s, MISSION_COST)) return no('자금이 부족합니다.');
  s.agency.ap -= 2;
  const q = Math.min(100, teamSkill(s) + effect.mission(s));
  learn(s, 'scout', 0.35);
  const id = nextId(s, 'm');
  post(s, `mission:${id}`, '스카우팅', -MISSION_COST, `${focus} 선수 발굴`);
  s.missions.push({ id, focus, quality: q, due: addDays(s.date, Math.round(8 - q / 25)) });
  return { ok: true, msg: `${focus} 선수 발굴을 시작했습니다. ${fmtShort(s.missions[s.missions.length - 1].due)}에 결과가 나옵니다.` };
}

export function finishMissions(s: GameState): boolean {
  const due = s.missions.filter((m) => m.due <= s.date);
  if (!due.length) return false;
  s.missions = s.missions.filter((m) => m.due > s.date);
  for (const m of due) {
    const pool = Object.values(s.players).filter((p) => p.agencyId !== 'me' && p.nationality === '대한민국' && p.scout < 70 && !recruitBlock(s, p)
      && (m.focus === '무소속' ? p.status === '무소속' && ageOf(s, p) <= 34 : m.focus === '2군' ? p.status === '프로' && p.squad === '2군' && ageOf(s, p) <= 25 : p.status === '아마추어' && p.school?.level === m.focus));
    const noise = 16 - m.quality * 0.13;
    const found = pool.map((p) => ({ p, v: (m.focus === '무소속' ? p.ovr * 0.7 + p.pot * 0.3 : p.pot) + (stageForm(p) ?? 0) * 3 + range(s, -noise, noise) - (p.agencyId ? 7 : 0) })).sort((a, b) => b.v - a.v).slice(0, 3).map((x) => x.p);
    for (const p of found) addFind(s, p, '의뢰', 60 + m.quality * 0.35);
    if (found.length) s.inbox.unshift({
      id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 45), title: `${m.focus} 발굴 보고서 ${found.length}건 도착`,
      body: found.map((p) => `${p.name}(${kindOf(s, p)}, ${p.pos}, ${ageOf(s, p)}세, OVR ${p.ovr})`).join(', '), options: [{ id: 'report', label: '보고서 보기', primary: true }, { id: 'ok', label: '확인' }],
    });
    addNews(s, '에이전시', `${m.focus} 선수 발굴 완료`, found.length ? `${found.map((p) => `${p.name}(${p.pos}, ${ageOf(s, p)}세)`).join(', ')} 선수를 관심 선수로 등록했습니다.` : '새로 확인할 만한 선수가 없었습니다.', { mine: true, playerId: found[0]?.id });
  }
  return true;
}
