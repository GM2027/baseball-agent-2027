/** 테스트용 자동 플레이어: UI와 같은 공개 함수만 사용한다. */
import type { GameState } from '../src/engine/types';
import { moveBlock, movesFor, playMove } from '../src/engine/moves';
import { blockers, nextDay, resolveInbox } from '../src/engine/advance';
import { eligible, recoClubs, recommend } from '../src/engine/draft';
import { found, missionLimit, missionLock, scoutAgain, startMission, recruitScope, propose, recruitBlock, recruitChance, signCost, wishes } from '../src/engine/recruiting';
import { activeNeg, annual, availableKind, bargain, consent, openNegotiation, salaryTalk, signDeal } from '../src/engine/negotiation';
import { addDays, clients, hash01, weekday } from '../src/engine/util';
import { BRAND_KINDS, brandBlock, FAN_KINDS, fanBlock, freeDay, openBrand, planFan } from '../src/engine/brand';
import { AID_KINDS, aidBlock, giveAid, openShow, partnerList, partnerOf, showBlock, showList, signPartner } from '../src/engine/bridge';
import { lookInto, mergeBlock, mergeView, takeOver } from '../src/engine/merge';
import { withPlan } from '../src/engine/options';
import { meet, moveOffice } from '../src/engine/management';
import { BRANCHES, OFFICES } from '../src/engine/data/config';
import { branchBlock, branchLv, openBranch, seatOf, seatRoom } from '../src/engine/branch';
import { MAJORS } from '../src/engine/data/overseas';
import { expectedMonthlyFee, monthlyCosts, rentOf, wageOf } from '../src/engine/finance';
import { directBlock, openDirect, postingBlock, requestPosting } from '../src/engine/overseas';
import { valueOvr } from '../src/engine/value';
import { presets } from '../src/engine/agentTerms';
import { askConvert } from '../src/engine/trainee';
import { actWork, openWorks, workActs } from '../src/engine/work';
import { DESK_CLUBS, meetBlock, meetClub } from '../src/engine/desk';
import { actCase, caseActs, openCases, settleCase } from '../src/engine/cases';
import { actPress, answer, openPress, pressActs, questions } from '../src/engine/press';
import { arbBlock, arbOpen, fileArb } from '../src/engine/arb';
import { askTime, leverage, leverBlock, seekBlock, seekOffers, tune } from '../src/engine/bids';
import { openMarket, setYears } from '../src/engine/negotiation';
import { earlyBlock, earlySeat, toggleEarly } from '../src/engine/draft';

/** 업무도 하나씩 수락해 면담, 확인, 협의, 마무리까지 돌려 본다 */
export function desk(s: GameState) {
  for (const w of openWorks(s)) { const l = workActs(s, w).filter((a) => !a.block); if (l.length && hash01(w.id + s.date) < 0.6) actWork(s, w.id, l[Math.floor(hash01(s.date + w.id) * l.length)].id); }
  for (const c of openCases(s)) { if (settleCase(s, c.id).ok) continue; const l = caseActs(s, c).filter((a) => !a.block); if (l.length) actCase(s, c.id, l[Math.floor(hash01(s.date + c.id) * l.length)].id); }
  for (const y of openPress(s)) { const l = pressActs(s, y).filter((a) => !a.block), a = l[Math.floor(hash01(s.date + y.id) * l.length)]; if (a) actPress(s, y.id, a.id); if (y.conf && !y.end) questions(y).forEach((q, i) => answer(s, y.id, Math.floor(hash01(y.id + i) * (q.a.length + 1)) - 1)); }
  const id = DESK_CLUBS[Math.floor(hash01(s.date + 'club') * DESK_CLUBS.length)]; if (s.agency.ap > 2 && !meetBlock(s, id)) meetClub(s, id);
}
export function decide(s: GameState) {
  for (const it of [...s.inbox]) {
    if (it.type === 'bill') { if (!resolveInbox(s, it.id, 'pay').ok) resolveInbox(s, it.id, 'defer'); }
    else if (it.type === 'crisis') { for (const o of ['pay', 'rehab', 'close']) if (resolveInbox(s, it.id, o).ok) break; }
    else if (it.type === 'negDeadline') {
      if (!resolveInbox(s, it.id, 'accept').ok) resolveInbox(s, it.id, it.options[1].id);
    } else if (it.type === 'request' || it.type === 'event') {
      // 한쪽 선택으로 쏠리지 않게 항목마다 다른 답을 고르고, 조건이 안 되면 다음 답을 고른다
      const n = it.options.length, k = Math.floor(hash01(it.id + it.date) * n);
      for (let j = 0; j < n && !resolveInbox(s, it.id, it.options[(k + j) % n].id).ok; j++);
    } else if (it.type === 'option') resolveInbox(s, it.id, it.options.find((x) => x.primary)!.id);
    else if (it.type === 'sponsor' && it.data?.pays && hash01(it.id) < 0.4) { resolveInbox(s, it.id, 'nego'); resolveInbox(s, it.id, 'accept'); } else resolveInbox(s, it.id, it.options[0].id);
  }
}

export function negotiate(s: GameState) {
  for (const p of clients(s)) {
    if (!postingBlock(s, p) && p.ovr >= 73) requestPosting(s, p.id);
    if (!directBlock(s, p) && hash01(p.id) < 0.5) openDirect(s, p.id);
    if (!availableKind(s, p) && !activeNeg(s, p.id)) continue;
    const n = openNegotiation(s, p.id);
    if (typeof n === 'string') continue;
    const o = [...n.offers].sort((a, b) => annual(b) - annual(a))[0];
    if (!o) continue;
    if (n.kind === '연봉') { if (hash01(n.id + 'y') < 0.25) setYears(s, n.id, 1); while (!o.final && !n.talk?.hold) salaryTalk(s, n.id, 'mid'); }
    if (n.kind === '연봉') { if (!arbBlock(s, n) && hash01(n.id) < 0.5) fileArb(s, n.id, 'want'); if (arbOpen(n)) continue; }
    if (openMarket(n) && hash01(n.id + 'b') < 0.6) { if (!seekBlock(s, n)) seekOffers(s, n.id); for (const x of [...n.offers]) { if (!leverBlock(s, n, x)) leverage(s, n.id, x.teamId); tune(s, n.id, x.teamId, hash01(x.teamId + n.id) < 0.5 ? 'sure' : 'long'); askTime(s, n.id, x.teamId); } }
    if (!n.offers.includes(o)) continue;
    // 희망에 닿을 때까지 사용자처럼 여러 번 주고받는다
    if (n.kind !== '연봉') for (const k of ['data', 'meet'] as const) if (hash01(n.id + k) < 0.4 && movesFor(n, o, p).includes(k) && !moveBlock(s, n, o, k)) playMove(s, n.id, o.teamId, k);
    for (let i = 0; i < 3 && !o.final && n.offers.includes(o) && !(i && consent(s, n, o).ok); i++) bargain(s, n.id, o.teamId, consent(s, n, o).ok ? 'safe' : 'firm');
    if (!n.offers.includes(o)) continue;
    // 계약마다 다른 세부 옵션을 골라 정산과 옵션 행사까지 함께 돌려 본다
    const h = hash01(n.id + p.id), plan = h < 0.5 ? {} : { play: h < 0.8, perf: h > 0.65, out: h > 0.9, extra: (['연장', '선수', '구단', '상호'] as const)[Math.floor(h * 40) % 4] };
    if (consent(s, n, withPlan(n, o, plan)).ok) signDeal(s, n.id, o.teamId, plan); else if (consent(s, n, o).ok) signDeal(s, n.id, o.teamId);
  }
}

export function recruit(s: GameState, reserve = 1500) {
  if (!process.env.NOBR) for (const k of MAJORS) { if (!branchBlock(s, k) && s.agency.cash > BRANCHES[k].lv[branchLv(s, k)].price * 1.4 + 12000 && (!branchLv(s, k) || !seatRoom(s, k))) openBranch(s, k); if (branchLv(s, k) && seatRoom(s, k) > 0 && !scoutAgain(s, BRANCHES[k].land) && s.agency.cash > 6000) startMission(s, BRANCHES[k].land); }
  const known = Object.values(s.players).filter((p) => found(p) && p.agencyId !== 'me' && p.status !== '은퇴' && !recruitBlock(s, p));
  // 제안할 선수가 모자라면 사용자처럼 발굴부터 한다
  if (known.filter((p) => seatOf(s, p) === 'home').length < 6 && seatRoom(s, 'home') > 0 && s.missions.length < missionLimit(s) && !scoutAgain(s) && s.agency.cash > reserve + 500) {
    const kinds = (recruitScope(s) ? (['1군', '1군', '2군', '대학', '무소속'] as const) : (['고교', '대학', '고교', '대학', '독립리그'] as const)).filter((k) => !missionLock(s, k));
    startMission(s, kinds[Math.floor(hash01(s.date) * kinds.length)]);
  }
  const list = known
    .filter((p) => p.status !== '아마추어' || p.pot > 72 || recruitScope(s) < 1)
    .map((p) => ({ p, w: wishes(s, p) }))
    .map((x) => ({ ...x, v: recruitChance(s, x.p, x.w.fee, x.w.years) * Math.exp((valueOvr(x.p) - 50) / 9) }))
    .sort((a, b) => b.v - a.v);
  for (const { p, w } of list) {
    if (seatRoom(s, seatOf(s, p)) <= 0) continue;
    if (s.agency.ap < 4 || s.agency.cash - signCost(p) < reserve) break;
    // 일부 계약에는 선수 우대 조항을 넣어 약속과 위약금까지 함께 돌려 본다
    let r = propose(s, p.id, w.fee, w.years, presets(p, w.fee)[hash01(p.id + 'x') < 0.25 ? 1 : 0].x);
    if (r.again) r = propose(s, p.id, p.promised?.fee ?? w.fee, p.promised?.years ?? w.years);
  }
}

/** 광고 밖의 활동과 해외 업무, 인수까지 여유가 있을 때 함께 돌려 본다 */
export function extras(s: GameState) {
  const free = () => s.agency.cash - monthlyCosts(s).total * 4 - 3000;
  if (free() < 0) return;
  for (const p of clients(s)) {
    if (hash01(p.id + s.date) < 0.04 && !fanBlock(s, p)) { const d = freeDay(s, p, addDays(s.date, 3)); if (d) planFan(s, p.id, FAN_KINDS[Math.floor(hash01(s.date + p.id) * FAN_KINDS.length)], d); }
    for (const k of BRAND_KINDS) if (free() > 1000 && !brandBlock(s, p, k) && hash01(p.id + k + s.year) < 0.2) openBrand(s, p.id, k);
    for (const k of AID_KINDS) if (free() > 1000 && !aidBlock(s, p, k)) giveAid(s, p.id, k);
  }
  if (free() > 3000 && recruitScope(s) >= 2) {
    if (!showBlock(s)) openShow(s, showList(s).map((p) => p.id));
    for (const k of ['AMB', 'JPL'] as const) if (!partnerOf(s, k)) { const x = partnerList(s, k).find((y) => y.ok); if (x && free() > x.cost * 3) signPartner(s, x.a.id); }
    const r = s.rivals.find((x) => !mergeBlock(s, x) && mergeView(s, x).gross + mergeView(s, x).debt < free() / 2 && mergeView(s, x).men.filter((m) => m.yes).length <= seatRoom(s, 'home'));
    if (r && lookInto(s, r.id).ok) takeOver(s, r.id);
  }
}

export function play(s: GameState, days: number, check?: (s: GameState) => void) {
  for (let i = 0; i < days && !s.gameOver; i++) {
    decide(s);
    negotiate(s);
    if (weekday(s.date) === 1) {
      recruit(s);
      extras(s); desk(s);
      for (const p of clients(s)) {
        if (p.agent!.end < `${s.year + (s.date.slice(5) > '09' ? 1 : 0)}-06-01` && !recruitBlock(s, p)) { const w = wishes(s, p); propose(s, p.id, w.fee, w.years); }
        if ((p.trust < 60 || p.agent!.vows?.some((v) => v.k === 'meet')) && s.agency.ap > 0) meet(s, p.id);
        if (p.contract?.trainee) askConvert(s, p.id);
        if (p.early !== s.year && !earlyBlock(s, p) && earlySeat(s, p) < 45) toggleEarly(s, p.id);
        if (eligible(p, s.year)) for (const x of recoClubs(s, p).filter((c) => !c.block).sort((a, b) => b.fit - a.fit).slice(0, 1)) recommend(s, p.id, x.id);
      }
      const nx = OFFICES[s.agency.office + 1];
      // 옮긴 뒤의 고정비를 예상 수수료와 자금으로 3년(프로 선수를 영입할 수 있으면 2년) 버틸 수 있을 때만 넓힌다
      const lv = s.agency.office + 1, gap = nx ? (monthlyCosts(s).care + rentOf(s, lv) + wageOf(s, lv)) * 12 - expectedMonthlyFee(s) * 10 : 0;
      if (nx && s.agency.cash - nx.price > gap * (recruitScope(s) ? 2 : 3) && s.agency.cash > nx.price * 1.5 + nx.rent * 6 && clients(s).length >= OFFICES[s.agency.office].clients - 2) moveOffice(s, s.agency.office + 1);
    }
    decide(s);
    if (blockers(s).length) throw new Error(`막힌 결재: ${blockers(s).map((b) => b.title).join(',')}`);
    const r = nextDay(s);
    if (!r.moved && !s.gameOver) throw new Error('진행 불가: ' + r.msg);
    if (r.moved) check?.(s);
  }
}
