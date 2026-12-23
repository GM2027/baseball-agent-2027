/** 테스트용 자동 플레이어: UI와 같은 공개 함수만 사용한다. */
import type { GameState } from '../src/engine/types';
import { blockers, nextDay, resolveInbox } from '../src/engine/advance';
import { propose, recruitBlock, recruitChance, signCost, wishes } from '../src/engine/recruiting';
import { activeNeg, annual, availableKind, consent, counter, openNegotiation, signDeal } from '../src/engine/negotiation';
import { clients, weekday, tidy } from '../src/engine/util';
import { meet, moveOffice } from '../src/engine/management';
import { OFFICES } from '../src/engine/data/config';
import { postingBlock, requestPosting } from '../src/engine/overseas';
import { valueOvr } from '../src/engine/value';

export function decide(s: GameState) {
  for (const it of [...s.inbox]) {
    if (it.type === 'bill') { if (!resolveInbox(s, it.id, 'pay').ok) resolveInbox(s, it.id, 'defer'); }
    else if (it.type === 'negDeadline') {
      if (!resolveInbox(s, it.id, 'accept').ok) resolveInbox(s, it.id, it.options[1].id);
    } else if (it.type === 'issue') { if (!resolveInbox(s, it.id, 'talk').ok) continue; }
    else resolveInbox(s, it.id, it.options[0].id);
  }
}

export function negotiate(s: GameState) {
  for (const p of clients(s)) {
    if (!postingBlock(s, p) && p.ovr >= 73) requestPosting(s, p.id);
    if (!availableKind(s, p) && !activeNeg(s, p.id)) continue;
    const n = openNegotiation(s, p.id);
    if (typeof n === 'string') continue;
    const o = [...n.offers].sort((a, b) => annual(b) - annual(a))[0];
    if (!o) continue;
    for (let i = 0; i < 4 && !o.final && annual(o) < n.want; i++) {
      const k = Math.min(1.25, (n.want * 1.05) / annual(o));
      const rookie = n.kind === '신인';
      counter(s, n.id, o.teamId, {
        salary: rookie ? o.salary : tidy(o.salary * k), years: o.years, incentive: o.incentive,
        bonus: rookie ? tidy(o.bonus * k) : n.kind === 'FA' || n.kind === '다년' || n.kind === '해외' ? tidy(o.bonus * k) : 0,
      });
    }
    if (consent(s, n, o).ok) signDeal(s, n.id, o.teamId);
  }
}

export function recruit(s: GameState, reserve = 1500) {
  const cap = OFFICES[s.agency.office].clients;
  const list = Object.values(s.players)
    .filter((p) => p.agencyId !== 'me' && p.status !== '은퇴' && !recruitBlock(s, p) && (p.status === '프로' || p.pot > 72))
    .map((p) => ({ p, w: wishes(s, p) }))
    .map((x) => ({ ...x, v: recruitChance(s, x.p, x.w.fee, x.w.years) * Math.exp((valueOvr(x.p) - 50) / 9) }))
    .sort((a, b) => b.v - a.v);
  for (const { p, w } of list) {
    if (s.agency.ap < 4 || clients(s).length >= cap || s.agency.cash - signCost(p) < reserve) break;
    let r = propose(s, p.id, w.fee, w.years);
    if (r.again) r = propose(s, p.id, p.promised?.fee ?? w.fee, p.promised?.years ?? w.years);
  }
}

export function play(s: GameState, days: number, check?: (s: GameState) => void) {
  for (let i = 0; i < days && !s.gameOver; i++) {
    decide(s);
    negotiate(s);
    if (weekday(s.date) === 1) {
      recruit(s);
      for (const p of clients(s)) {
        if (p.agent!.end < `${s.year + (s.date.slice(5) > '09' ? 1 : 0)}-06-01` && !recruitBlock(s, p)) { const w = wishes(s, p); propose(s, p.id, w.fee, w.years); }
        if (p.trust < 60 && s.agency.ap > 0) meet(s, p.id);
      }
      const nx = OFFICES[s.agency.office + 1];
      if (nx && s.agency.cash > nx.price * 1.8 + nx.rent * 8 && clients(s).length >= OFFICES[s.agency.office].clients - 2) moveOffice(s, s.agency.office + 1);
    }
    decide(s);
    if (blockers(s).length) throw new Error(`막힌 결재: ${blockers(s).map((b) => b.title).join(',')}`);
    const r = nextDay(s);
    if (!r.moved && !s.gameOver) throw new Error('진행 불가: ' + r.msg);
    check?.(s);
  }
}
