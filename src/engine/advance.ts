/** 날짜 진행과 결재함 처리. 날짜는 사용자의 명령으로만 진행된다. */
import type { GameState, InboxItem } from './types';
import { BASE_AP } from './data/config';
import { TEAMS } from './data/teams';
import { addDays, addNews, addReputation, addTrust, clients, diffDays, fmtDate, josa, nextId, weekday } from './util';
import { isPayday, issueBill, payCommissions, post, feeOf, resolveBill } from './finance';
import { npcExodus, overseasWeek, postingNotice, returnHome, settleOverseas } from './overseas';
import { learn } from './founding';
import { closingDay, injure, monthlyGrowth, openingDay, playDay, playPost, recover, setSquad, startPostseason, weeklyForm } from './season';
import {
  declareFa, openFaMarket, refuseRookie, retireAndRelease, rollover, rookieDeadline, runDraft, salaryDeadline, settleSeason, signRookies, toFree, winterMarket,
} from './offseason';
import { rivalsDaily, rivalsMonthly, rivalsWeekly, rivalsYearly } from './rivals';
import { monthlyClients, refreshCandidates, resolveIssue, SPONSOR_FEE } from './management';
import { finishMissions, leave, type Result } from './recruiting';
import { openNegotiation, signDeal, updateNegotiations } from './negotiation';

export const maxAp = (s: GameState) => BASE_AP + s.agency.staff.length * 2;

export interface KeyEvent { date: string; name: string }
export function keyEvents(s: GameState): KeyEvent[] {
  const y = s.year;
  return [
    { date: `${y}-01-31`, name: '연봉 협상 마감' },
    { date: `${y}-02-01`, name: '스프링캠프 시작' },
    { date: openingDay(s), name: '정규시즌 개막' },
    { date: `${y}-07-10`, name: '올스타 휴식기' },
    { date: `${y}-09-13`, name: '신인 드래프트' },
    { date: closingDay(s), name: '정규시즌 종료' },
    { date: `${y}-10-31`, name: '신인 계약 마감' },
    { date: `${y}-11-01`, name: '시상식·시즌 결산' },
    { date: `${y}-11-06`, name: '은퇴·방출 발표' },
    { date: `${y}-11-08`, name: 'FA 자격 공시' },
    { date: `${y}-11-10`, name: '해외 포스팅 신청 시작' },
    { date: `${y}-12-01`, name: '연봉 협상 시작' },
    { date: `${y + 1}-01-01`, name: '새해' },
    { date: `${y + 1}-01-31`, name: '연봉 협상 마감' },
  ];
}
export const upcoming = (s: GameState, n = 4) => keyEvents(s).filter((e) => e.date > s.date).slice(0, n);

export type Phase = '스토브리그' | '스프링캠프' | '정규시즌' | '포스트시즌';
export function phase(s: GameState): Phase {
  const md = s.date.slice(5);
  if (md < '02-01' || md >= '11-01') return '스토브리그';
  if (s.date < openingDay(s)) return '스프링캠프';
  return s.date <= closingDay(s) ? '정규시즌' : '포스트시즌';
}

export const blockers = (s: GameState) => s.inbox.filter((i) => i.blocking);

function expireInbox(s: GameState) {
  const out = s.inbox.filter((i) => i.expires && i.expires < s.date);
  if (!out.length) return;
  s.inbox = s.inbox.filter((i) => !out.includes(i));
  for (const i of out) {
    const p = i.playerId ? s.players[i.playerId] : null;
    if (i.type === 'issue' && p?.agencyId === 'me') {
      addTrust(p, -7);
      addNews(s, '선수', `${p.name}, 답을 듣지 못해 실망`, '기한 안에 응답하지 않아 신뢰도가 하락했습니다.', { playerId: p.id });
    }
  }
}

function agentContracts(s: GameState): boolean {
  let stop = false;
  for (const p of clients(s)) {
    const left = diffDays(s.date, p.agent!.end);
    if (left <= 0) {
      leave(s, p);
      addReputation(s, -0.5);
      addNews(s, '에이전시', `${josa(p.name, '과/와')}의 에이전트 계약 만료`, '갱신하지 않아 자유로운 신분이 됐습니다.', { playerId: p.id, mine: true });
      stop = true;
    } else if ((left === 60 || left === 14)) {
      s.inbox = s.inbox.filter((i) => !(i.type === 'agentExpiry' && i.playerId === p.id));
      s.inbox.unshift({
        id: nextId(s, 'i'), type: 'agentExpiry', blocking: false, date: s.date, expires: p.agent!.end, playerId: p.id,
        title: `${p.name} 에이전트 계약 만료 ${left}일 전`, body: '선수 화면에서 재계약을 제안할 수 있습니다. 만료되면 자동으로 떠납니다.',
        options: [{ id: 'open', label: '재계약 제안', primary: true }, { id: 'ok', label: '확인' }],
      });
      stop = true;
    }
  }
  return stop;
}

/** 하루를 진행한다. 결재가 필요하면 아무것도 바꾸지 않는다. */
export function nextDay(s: GameState): { moved: boolean; stop: boolean; msg?: string } {
  if (s.gameOver) return { moved: false, stop: true, msg: s.gameOver };
  if (blockers(s).length) return { moved: false, stop: true, msg: '결재함에 먼저 처리해야 할 항목이 있습니다.' };
  const inboxBefore = new Set(s.inbox.map((i) => i.id));
  s.date = addDays(s.date, 1);
  const md = s.date.slice(5), dow = weekday(s.date);
  let stop = false;

  if (md === '01-01') { rollover(s); rivalsYearly(s); stop = true; }
  recover(s);
  expireInbox(s);

  if (dow === 1) {
    s.agency.ap = maxAp(s);
    rivalsWeekly(s);
    weeklyForm(s);
    if (s.date >= openingDay(s) && s.date <= closingDay(s)) TEAMS.forEach((t) => setSquad(s, t.id, true));
  }
  if (md.endsWith('-01')) {
    const m = Number(md.slice(0, 2));
    if (m >= 2 && m <= 10) monthlyGrowth(s);
    rivalsMonthly(s);
    // 명성은 가만히 두면 잊힌다
    addReputation(s, -s.agency.reputation * 0.009);
    monthlyClients(s);
    refreshCandidates(s);
  }
  if (isPayday(s.date)) payCommissions(s);

  const openNeg = (pid: string) => openNegotiation(s, pid);
  if (md === '02-01') { TEAMS.forEach((t) => setSquad(s, t.id, false)); addNews(s, '리그', '스프링캠프 시작', '10개 구단이 새 시즌 준비에 들어갔다.'); }
  if (s.date === openingDay(s)) { TEAMS.forEach((t) => setSquad(s, t.id, true)); addNews(s, '리그', `${s.year} 정규시즌 개막`, '팀당 144경기의 대장정이 시작됐다.'); stop = true; }
  playDay(s);
  overseasWeek(s, (p) => injure(s, p));
  if (md === '09-13') { runDraft(s); stop = true; }
  if (s.date === closingDay(s)) { startPostseason(s); stop = true; }
  if (s.post && !s.post.champion && playPost(s)) stop = true;
  if (md === '10-01') signRookies(s);
  if (md === '10-31') rookieDeadline(s, openNeg);
  if (md === '11-01') { settleSeason(s); settleOverseas(s); stop = true; }
  if (md === '11-06') { retireAndRelease(s); stop = true; }
  if (md === '11-08') { returnHome(s, toFree); openFaMarket(s); stop = true; }
  if (md === '11-10') { postingNotice(s); stop = true; }
  if (md === '11-25') npcExodus(s);
  winterMarket(s);
  if (md === '01-31' || (md.endsWith('-01') && md >= '03-01' && md < '11-01')) salaryDeadline(s, openNeg);

  const offers = s.negotiations.reduce((n, x) => n + (x.status === '진행' ? x.offers.length : 0), 0);
  updateNegotiations(s);
  if (s.negotiations.reduce((n, x) => n + (x.status === '진행' ? x.offers.length : 0), 0) > offers) stop = true;
  rivalsDaily(s);
  if (finishMissions(s)) stop = true;
  if (agentContracts(s)) stop = true;
  // 청구서는 그날의 모든 변동이 반영된 뒤 발행한다
  if (md.endsWith('-01')) issueBill(s);

  if (s.inbox.some((i) => !inboxBefore.has(i.id))) stop = true;
  return { moved: true, stop };
}

export function advance(s: GameState, mode: 'day' | 'week' | 'event'): { days: number; msg: string } {
  const event = upcoming(s, 1)[0];
  const limit = mode === 'day' ? 1 : mode === 'week' ? 7 : diffDays(s.date, event.date);
  let days = 0;
  while (days < limit) {
    const r = nextDay(s);
    if (!r.moved) return { days, msg: r.msg ?? '' };
    days++;
    if (r.stop) break;
  }
  const names = keyEvents(s).filter((e) => e.date === s.date).map((e) => e.name);
  const wait = blockers(s).length ? ' · 결재가 필요합니다' : '';
  return { days, msg: `${fmtDate(s.date)}${names.length ? ` · ${names.join(', ')}` : ''}${wait}` };
}

/** 결재함 처리. 항목은 성공했을 때만 사라진다. */
export function resolveInbox(s: GameState, id: string, opt: string): Result {
  const it = s.inbox.find((x) => x.id === id);
  if (!it) return { ok: false, msg: '이미 처리한 항목입니다.' };
  if (!it.options.some((o) => o.id === opt)) return { ok: false, msg: '선택할 수 없는 항목입니다.' };
  const done = (msg: string): Result => { s.inbox = s.inbox.filter((x) => x.id !== id); return { ok: true, msg }; };
  const p = it.playerId ? s.players[it.playerId] : null;
  if (it.playerId && (!p || (p.agencyId !== 'me' && it.type !== 'notice'))) return done('더 이상 소속 선수가 아니어서 항목을 정리했습니다.');
  switch (it.type) {
    case 'bill': {
      const err = resolveBill(s, it, opt);
      return err ? { ok: false, msg: err } : done(opt === 'pay' ? '운영비를 지급했습니다.' : '지급을 다음 달로 미뤘습니다.');
    }
    case 'sponsor': return sponsor(s, it, opt, done);
    case 'issue': {
      const r = resolveIssue(s, it, opt);
      return r.ok ? done(r.msg) : r;
    }
    case 'faDeclare':
      if (opt === 'declare') { declareFa(s, p!); openNegotiation(s, p!.id); return done(`${josa(p!.name, '이/가')} FA를 선언했습니다. 계약 협상에서 제안을 확인하세요.`); }
      return done(`${josa(p!.name, '은/는')} 원소속구단에 남기로 했습니다.`);
    case 'negDeadline': {
      if (opt === 'hold') { addTrust(p!, -3); return done('미계약 상태로 협상을 이어갑니다.'); }
      if (opt === 'refuse') { refuseRookie(s, p!); return done('입단을 거부했습니다.'); }
      const n = s.negotiations.find((x) => x.id === it.negId);
      if (!n || n.status !== '진행') return done('이미 끝난 협상입니다.');
      const r = signDeal(s, n.id, n.offers[0].teamId);
      return r.ok ? done(r.msg) : r;
    }
    default: return done('확인했습니다.');
  }
}

function sponsor(s: GameState, it: InboxItem, opt: string, done: (m: string) => Result): Result {
  const p = s.players[it.playerId!];
  if (opt !== 'accept') return done('광고 제안을 거절했습니다.');
  const fee = feeOf(it.amount!, SPONSOR_FEE);
  post(s, `sponsor:${it.id}`, '광고 수수료', fee, `${p.name} · ${it.data?.brand} 광고 계약 ${SPONSOR_FEE}%`, p.id);
  addTrust(p, 3);
  addReputation(s, 0.3);
  learn(s, 'market', 0.3);
  p.fame = Math.min(100, p.fame + 1);
  addNews(s, '계약', `${p.name}, ${it.data?.brand} 광고 모델 발탁`, `${josa(s.agency.name, '이/가')} 계약을 주선했다.`, { playerId: p.id });
  return done('광고 계약을 승인했습니다.');
}
