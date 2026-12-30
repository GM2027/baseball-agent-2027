/** 날짜 진행과 처리할 일(inbox). 날짜는 사용자의 명령으로만 진행된다. */
import type { GameState, InboxItem, Negotiation } from './types';
import { file } from './mail';
import { BASE_AP } from './data/config';
import { TEAMS } from './data/teams';
import { addDays, addMonth, addNews, addReputation, addTrust, clients, diffDays, fmtDate, josa, nextId, weekday } from './util';
import { isPayday, issueBill, payCommissions, payGrant, post, feeOf, resolveBill } from './finance';
import { directNotice, directOthers, midseasonCut, monthlyAdapt, npcExodus, overseasWeek, postingNotice, returnHome, settleOverseas } from './overseas';
import { updateWatch } from './interest';
import { nativesYear } from './foreign';
import { playAbroad } from './abroad';
import { farmNews } from './farm';
import { rankLeagues } from './ranking';
import { farmMoves, protect, springCall } from './minors';
import { optionDay, resolveOption } from './options';
import { note } from './report';
import { closingDay, gamesOf, injure, monthlyGrowth, openingDay, playDay, playPost, recover, setSquad, startPostseason, weeklyForm } from './season';
import {
  answerQuota, declareFa, openFaMarket, quotaOffers, refuseRookie, retireAndRelease, rollover, rookieDeadline, salaryDeadline, settleSeason, signRookies, winterMarket,
} from './offseason';
import { rivalsDaily, rivalsMonthly, rivalsWeekly, rivalsYearly } from './rivals';
import { monthlyClients } from './management';
import { AD_FEE, dailyAds, resolveAd } from './ads';
import { dailyBrands, dailyFans } from './brand';
import { dailyPartners, dailyShow } from './bridge';
import { dailyAnniv } from './merge';
import { checkVows } from './agentTerms';
import { cutTrainees, monthlyTrainees, resolveConvert } from './trainee';
import { checkPromises, joinSuitor, nagRequests, push, resolveRequest, weeklyRequests } from './requests';
import { dailyFirsts, yearlyArcs } from './story';
import { alumniYear, dueEvents, resolveEvent, weeklyEvents } from './events';
import { checkEndings, resolveCrisis } from './endings';
import { dailyWorks, weeklyWorks } from './work';
import { dailyRaids } from './raid';
import { homeDay } from './homecoming';
import { changeGms } from './desk';
import { dailyArb } from './arb';
import { dailyCases, lateCase, weeklyCases } from './cases';
import { dailyPress, monthlyPress, weeklyPress } from './press';
import { reviewGoals } from './goals';
import { joinIndie, monthlyTip, rivalsOnFinds, youthWeek } from './gems';
import { cupDay } from './cups';
import { CUPS, intlDay } from './intl';
import { discharge, dutyDay, MIL } from './duty';
import { earlyNotice, earlyOthers, draftPreview, recoNotice, resolvePath, runDraft, toFree } from './draft';
import { ensureMarket, revalue, setDemand } from './market';
import { scoutWeek, scoutYear } from './clubScouts';
import { answerFa, approveFa, faDay, faOffers } from './fa';
import { finishMissions, leave, recruitScope, type Result } from './recruiting';
import { finishProbes } from './probe';
import { rehireDay } from './rehire';
import { buzz, checkLegacy, GRADES, recordSeason } from './legacy';
import { annual, answerLong, clubLong, openDue, openNegotiation, signDeal, updateNegotiations } from './negotiation';

export const maxAp = (s: GameState) => BASE_AP + s.agency.office * 4;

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
    { date: `${y}-11-07`, name: '계약 옵션 행사' },
    { date: `${y}-11-08`, name: 'FA 자격 공시' },
    { date: `${y}-11-10`, name: 'FA 승인 발표, 해외 포스팅 신청 시작' },
    { date: `${y}-11-11`, name: 'FA 시장 개장' },
    ...CUPS.filter((d) => d.on(y)).flatMap((d) => [...(d.pre ? [{ date: `${y}-${d.pre}`, name: `${d.name} 예비 엔트리` }] : []), ...(d.pick ? [{ date: `${y}-${d.pick}`, name: `${d.name} 대표 발표` }] : []), { date: `${y}-${d.days[0]}`, name: `${d.name} 개막` }]),
    { date: `${y}-${MIL.pick}`, name: '상무 합격자 발표' },
    { date: `${y}-12-01`, name: '연봉 협상 시작, 군 입대' },
    { date: `${y + 1}-01-01`, name: '새해' },
    { date: `${y + 1}-01-31`, name: '연봉 협상 마감' },
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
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
  // 리그를 떠나 기록에서 빠진 선수의 알림은 남기지 않는다
  if (s.inbox.some((i) => i.playerId && !s.players[i.playerId])) s.inbox = s.inbox.filter((i) => !i.playerId || !!s.players[i.playerId]);
  const out = s.inbox.filter((i) => i.expires && i.expires < s.date);
  if (!out.length) return;
  s.inbox = s.inbox.filter((i) => !out.includes(i));
  for (const i of out) file(s, i, '기한이 지남');
}

function agentContracts(s: GameState): boolean {
  let stop = false;
  for (const p of clients(s)) {
    const left = diffDays(s.date, p.agent!.end);
    if (left <= 0) {
      const next = p.rel?.suitor;
      leave(s, p, '계약 만료');
      if (s.tally) s.tally.failed++;
      addReputation(s, -0.5);
      addNews(s, '에이전시', `${josa(p.name, '과/와')}의 에이전트 계약 만료`, '갱신하지 않아 자유로운 신분이 됐습니다.', { playerId: p.id, mine: true });
      joinSuitor(s, p, next);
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

/** 하루를 진행한다. 승인할 일이 남아 있으면 아무것도 바꾸지 않는다. why는 멈춘 이유 */
export function nextDay(s: GameState): { moved: boolean; stop: boolean; msg?: string; why?: string[] } {
  if (s.gameOver) return { moved: false, stop: true, msg: s.gameOver };
  if (blockers(s).length) return { moved: false, stop: true, msg: '먼저 승인하거나 결정할 일이 있습니다.' };
  const inboxBefore = new Set(s.inbox.map((i) => i.id));
  const grade = s.legacy.grade;
  s.date = addDays(s.date, 1);
  const md = s.date.slice(5), dow = weekday(s.date);
  let stop = false;
  const why: string[] = [];

  if (md === '01-01') { rollover(s); scoutYear(s); rivalsYearly(s); yearlyArcs(s); reviewGoals(s); stop = true; }
  discharge(s);
  recover(s);
  expireInbox(s);

  if (dow === 1) {
    s.agency.ap = maxAp(s);
    rivalsWeekly(s);
    scoutWeek(s);
    rivalsOnFinds(s);
    youthWeek(s);
    weeklyForm(s);
    if (s.date >= openingDay(s) && s.date <= closingDay(s)) TEAMS.forEach((t) => setSquad(s, t.id, true));
  }
  if (md.endsWith('-01')) {
    const m = Number(md.slice(0, 2));
    if (m >= 2 && m <= 10) monthlyGrowth(s);
    rivalsMonthly(s);
    // 명성은 가만히 두면 잊힌다. 높을수록 지키기 어렵다
    addReputation(s, -s.agency.reputation * 0.009 * (0.6 + s.agency.reputation / 60));
    addReputation(s, buzz(s));
    monthlyClients(s);
    monthlyPress(s);
    monthlyTrainees(s);
    nagRequests(s);
    if (m >= 5 && m <= 9) farmMoves(s);
    monthlyAdapt(s);
    if (m >= 4 && m <= 11) updateWatch(s);
  }
  if (isPayday(s.date)) { lateCase(s); payCommissions(s); payGrant(s); }

  const openNeg = (pid: string) => openNegotiation(s, pid);
  if (md === '02-01') { TEAMS.forEach((t) => setSquad(s, t.id, false)); addNews(s, '리그', '스프링캠프 시작', '10개 구단이 새 시즌 준비에 들어갔다.'); }
  if (s.date === openingDay(s)) { TEAMS.forEach((t) => setSquad(s, t.id, true)); addNews(s, '리그', `${s.year} 정규시즌 개막`, `팀당 ${gamesOf(s)}경기의 대장정이 시작됐다.`); stop = true; }
  playDay(s);
  dailyFirsts(s);
  overseasWeek(s, (p) => injure(s, p));
  playAbroad(s);
  farmNews(s);
  cupDay(s);
  if (md === '06-01') { earlyNotice(s); directNotice(s); }
  if (md === '08-20') directOthers(s);
  if (md === '09-01') earlyOthers(s);
  if (md === '08-01') recoNotice(s);
  if (md === '09-06') draftPreview(s);
  if (md === '09-13') { runDraft(s); stop = true; }
  if (s.date === closingDay(s)) { startPostseason(s); stop = true; }
  if (s.post && !s.post.champion && playPost(s)) stop = true;
  if (md === '10-01') signRookies(s);
  if (md === '10-31') rookieDeadline(s, openNeg);
  if (md === '11-01') { settleSeason(s); settleOverseas(s); recordSeason(s); rankLeagues(s); stop = true; }
  // 시장 가치 정기 평가. 계약 금액과 재정은 바뀌지 않는다
  if (s.date === openingDay(s)) revalue(s, 0); else if (md === '07-10') revalue(s, 1); else if (md === '11-02') revalue(s, 2);
  if (md === '03-20') joinIndie(s);
  if (md.endsWith('-15')) monthlyTip(s);
  if (md === '11-06') { cutTrainees(s); retireAndRelease(s); if (s.news.some((n) => n.mine && n.date === s.date)) { stop = true; why.push('소속 선수의 은퇴·방출 소식이 있습니다'); } }
  if (md === '07-15') midseasonCut(s, toFree);
  if (md === '11-07') optionDay(s);
  if (md === '11-08') { returnHome(s, toFree); nativesYear(s, (p) => { note(s, 'retired', p, `${s.year - p.birthYear}세`); leave(s, p, '은퇴'); Object.assign(p, { status: '은퇴', retired: s.year, contract: null, injury: null }); delete p.overseas; }); openFaMarket(s); stop = true; }
  if (md === '11-10') { approveFa(s); setDemand(s); postingNotice(s); }
  const faWhy = faDay(s); if (faWhy) { stop = true; why.push(faWhy); }
  const cup = intlDay(s); if (cup) for (const p of cup.list) push(s, p, 'cup', { k: cup.k });
  if (md === '03-25') springCall(s);
  if (md === '11-20') protect(s);
  if (md === '11-25') { quotaOffers(s); npcExodus(s); }
  dutyDay(s);
  winterMarket(s);
  rehireDay(s);
  if (md === '01-31' || (md.endsWith('-01') && md >= '03-01' && md < '11-01')) salaryDeadline(s, openNeg);

  let fresh = openDue(s); if (clubLong(s)) fresh = true;
  // 첫 제안이거나 지금까지보다 좋은 제안일 때만 멈춘다
  const top = (n: Negotiation) => (n.status === '진행' ? Math.max(0, ...n.offers.map(annual)) : 0);
  const best = new Map(s.negotiations.map((n) => [n.id, top(n)]));
  updateNegotiations(s); faOffers(s);
  if (s.negotiations.some((n) => top(n) > (best.get(n.id) ?? 0))) fresh = true;
  if (fresh) { stop = true; why.push('새 계약 제안이 도착했습니다'); }
  rivalsDaily(s);
  if (finishMissions(s)) { stop = true; why.push('스카우팅 결과가 나왔습니다'); }
  if (finishProbes(s)) { stop = true; why.push('POT 조사 결과가 나왔습니다'); }
  if (agentContracts(s)) stop = true;
  checkPromises(s);
  checkVows(s);
  const works = [...homeDay(s), ...dailyRaids(s), ...dailyArb(s), ...dailyWorks(s), ...dailyCases(s)];
  if (dow === 1) { weeklyRequests(s); weeklyEvents(s); const w = weeklyWorks(s); if (w) works.push(`새 업무: ${w}`); const c = weeklyCases(s); if (c) works.push(`새 분쟁: ${c}`); weeklyPress(s); }
  if (isPayday(s.date) || md === '07-15' || md === '11-01' || md === '11-07') for (const c of s.cases ?? []) if (c.d === s.date) works.push(`새 분쟁: ${s.players[c.pid].name}, ${c.who}`);
  works.push(...dailyPress(s));
  if (works.length) { stop = true; why.push(works.length > 1 ? `${works[0]} 외 업무 ${works.length - 1}건` : works[0]); }
  if (md === '12-03') changeGms(s);
  dueEvents(s);
  if (md === '02-01') alumniYear(s);
  dailyAds(s); dailyBrands(s); dailyFans(s); dailyShow(s); dailyPartners(s); dailyAnniv(s);
  // 청구서는 그날의 모든 변동이 반영된 뒤 발행한다
  if (md.endsWith('-01')) issueBill(s);

  // 오늘 프로가 된 선수에게 첫 시장 가치를 매긴다
  ensureMarket(s);
  checkLegacy(s); checkEndings(s);
  if (s.legacy.grade > grade) { stop = true; why.push(`${GRADES[s.legacy.grade].name}로 성장했습니다`); }
  const scope = recruitScope(s);
  if (scope > (s.agency.scope ?? 0)) { s.agency.scope = scope; s.agency.scopeNew = true; if (grade < s.legacy.grade) addNews(s, '에이전시', scope === 1 ? '2군·무소속 선수 영입 시작' : '1군·FA 선수 영입 시작', scope === 1 ? '회사가 성장해 이제 프로 2군 선수와 팀을 찾는 무소속 선수에게도 계약을 제안할 수 있습니다.' : '회사가 성장해 이제 1군 선수와 FA 선수까지 모든 국내 선수에게 계약을 제안할 수 있고, 소속 선수에게 해외 구단의 제안도 올 수 있습니다.', { mine: true }); }
  if (s.legacy.ending === s.date) { stop = true; why.push('세계 1위 에이전시가 됐습니다'); }

  // 광고 제안과 급하지 않은 이벤트는 기한이 넉넉하므로 알림만 남기고 진행을 멈추지 않는다
  const items = s.inbox.filter((i) => i.type !== 'sponsor' && !(i.type === 'event' && !i.data?.hi) && !inboxBefore.has(i.id));
  if (items.length) { stop = true; why.push(items.length > 1 ? `${items[0].title} 외 ${items.length - 1}건` : items[0].title); }
  return { moved: true, stop, why };
}

export type Step = 'day' | 'week' | 'month' | 'event';
/** 정한 기간만큼 진행하되, 제안·드래프트·FA·정산처럼 결정이 필요한 일이 생기면 그날 멈춘다. */
export function advance(s: GameState, mode: Step): { days: number; msg: string } {
  const event = upcoming(s, 1)[0];
  const limit = mode === 'day' ? 1 : mode === 'week' ? 7 : diffDays(s.date, mode === 'month' ? addMonth(s.date) : event.date);
  let days = 0, why: string[] = [];
  while (days < limit) {
    const r = nextDay(s);
    if (!r.moved) return { days, msg: r.msg ?? '' };
    days++;
    why = r.why ?? [];
    if (r.stop) break;
  }
  const names = keyEvents(s).filter((e) => e.date === s.date).map((e) => e.name);
  return { days, msg: [fmtDate(s.date), ...names, ...why].join(' · ') };
}

/** 처리할 일을 끝낸다. 항목은 성공했을 때만 사라진다. */
export function resolveInbox(s: GameState, id: string, opt: string): Result {
  const it = s.inbox.find((x) => x.id === id);
  if (!it) return { ok: false, msg: '이미 처리한 항목입니다.' };
  // 처리하는 동안 선택지가 바뀔 수 있으므로 고른 답의 이름을 먼저 적어 둔다
  const chosen = it.options.find((o) => o.id === opt)?.label;
  if (!chosen) return { ok: false, msg: '선택할 수 없는 항목입니다.' };
  const done = (msg: string, how = chosen): Result => { s.inbox = s.inbox.filter((x) => x.id !== id); file(s, it, how, msg === '확인했습니다.' ? '' : msg); return { ok: true, msg }; };
  const p = it.playerId ? s.players[it.playerId] : null;
  if (it.playerId && (!p || (p.agencyId !== 'me' && it.type !== 'notice'))) return done('더 이상 소속 선수가 아니어서 항목을 정리했습니다.', '정리');
  switch (it.type) {
    case 'bill': {
      const err = resolveBill(s, it, opt);
      return err ? { ok: false, msg: err } : done(opt === 'pay' ? '월 정산을 마쳤습니다.' : '지급을 다음 달로 미뤘습니다.');
    }
    case 'crisis': return resolveCrisis(s, it, opt, done);
    case 'sponsor': return it.data?.pays ? resolveAd(s, it, opt, done) : sponsor(s, it, opt, done);
    case 'option': return resolveOption(s, p!, String(it.data?.act), opt, done);
    case 'path': return done(resolvePath(s, it, opt));
    case 'convert': return done(resolveConvert(s, p!, it, opt));
    case 'event': return resolveEvent(s, it, opt, done);
    case 'request': return resolveRequest(s, it, opt, done);
    case 'faDeclare':
      if (answerFa(s, p!, opt === 'declare')) return done(opt === 'declare' ? `${p!.name}의 FA 신청서를 냈습니다. 11월 10일에 승인되고 11월 11일부터 협상합니다.` : `${josa(p!.name, '은/는')} FA를 신청하지 않고 원소속구단에 남기로 했습니다.`);
      if (opt === 'declare') { declareFa(s, p!); openNegotiation(s, p!.id); return done(`${josa(p!.name, '이/가')} FA를 선언했습니다. 계약 협상에서 제안을 확인하세요.`); }
      return done(`${josa(p!.name, '은/는')} 원소속구단에 남기로 했습니다.`);
    case 'long': return answerLong(s, it, opt, done);
    case 'aq': return done(answerQuota(s, it, opt === 'sign'));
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

/** 1.8까지 받은 일시금 광고 제안 */
function sponsor(s: GameState, it: InboxItem, opt: string, done: (m: string) => Result): Result {
  const p = s.players[it.playerId!];
  if (opt !== 'accept') return done('광고 제안을 거절했습니다.');
  const fee = feeOf(it.amount!, AD_FEE);
  post(s, `sponsor:${it.id}`, '광고 수수료', fee, `${p.name} · ${it.data?.brand} 광고 계약 ${AD_FEE}%`, p.id);
  addTrust(p, 3);
  addReputation(s, 0.3);
  p.fame = Math.min(100, p.fame + 1);
  addNews(s, '계약', `${p.name}, ${it.data?.brand} 광고 모델 발탁`, `${josa(s.agency.name, '이/가')} 계약을 주선했다.`, { playerId: p.id, ev: 'brand_photoshoot' });
  return done('광고 계약을 승인했습니다.');
}
