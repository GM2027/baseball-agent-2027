/** 시상, 결산, 은퇴·방출, FA, 연도 전환 */
import { queueScene } from './data/visuals';
import { keepTeam } from './clubs';
import { COLLEGES } from './data/names';
import type { BatLine, GameState, InboxItem, PitLine, Player, Position, SeasonSummary } from './types';
import { RULES, teamName, TEAMS } from './data/teams';
import { addNews, addReputation, addTrust, ageOf, chance, clamp, clients, hash01, isPitcher, josa, nextId, pick, range, shuffle, tidy, won } from './util';
import { avg, batScore, era, pitScore, rate3 } from './stats';
import { faLeft, valueOvr } from './value';
import { summarize } from './finance';
import { contract, makeAmateur, makeAsian, makeForeigner, pickGoal } from './playerGen';
import { FOREIGN, foreignPay, isAsia } from './worth';
import { japaneseName } from './world';
import { activeNeg, npcSign, payroll, sweeten } from './negotiation';
import { gamesOf, standings, setSquad, makeSchedule, shiftPotential, turnPoint, serviceDays, closeReg } from './season';
import { leave } from './recruiting';
import { assignFaces } from './faces';
import { confirmRanks, myRank } from './rivals';
import { gradeReview, hallOfFame, onRetire, pickNational, recordAward } from './legacy';
import { rolloverWorld } from './world';
import { payIncentives, starterDue } from './options';
import { addRing } from './rings';
import { playShare } from './relations';
import { fillNatives, quotaMen, toTaiwan } from './foreign';
import { storyRelease, storySeason } from './story';
import { closeAll } from './gems';
import { askPath, MIN_POS, toFree } from './draft';
import { closeReport, note, openYear } from './report';
import { holdGala } from './gala';
import { hitGoal } from './goals';
import { waitsHome } from './trip';
import { enroll, faEntry, listFa, markFa } from './fa';

/** 144경기 기준의 값을 올해 경기 수에 맞춘다 */
const per = (s: GameState, n: number) => Math.round((n * gamesOf(s)) / 144);
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로');

/* ---------- 11월 1일: 시상과 시즌 결산 ---------- */
export function settleSeason(s: GameState) {
  if (s.done[`settle:${s.year}`]) return;
  s.done[`settle:${s.year}`] = true;
  const list = pros(s);
  const bats = list.filter((p) => p.bat && p.bat.pa > 0);
  const pits = list.filter((p) => p.pit && p.pit.bf > 0);
  const qb = bats.filter((p) => p.bat!.pa >= per(s, 446));
  const qp = pits.filter((p) => p.pit!.outs >= per(s, 432));
  const awards: SeasonSummary['awards'] = [];
  const give = (name: string, p: Player | undefined, note: string, rep = 1.2) => {
    if (!p) return;
    p.seasonAwards.push(name);
    p.awards.push(`${s.year} ${name}`);
    awards.push({ name, playerId: p.id, playerName: p.name, teamId: p.teamId, note });
    recordAward(s, p, name);
    if (p.agencyId === 'me') { addReputation(s, rep); addTrust(p, 2); addNews(s, '선수', `${p.name}, ${name} 수상`, note, { playerId: p.id }); }
  };
  const top = (a: Player[], f: (p: Player) => number) => (a.length ? a.reduce((x, y) => (f(y) > f(x) ? y : x)) : undefined);
  const bt = (name: string, a: Player[], f: (b: BatLine) => number, u: (b: BatLine) => string) => { const p = top(a, (x) => f(x.bat!)); give(name, p, p ? u(p.bat!) : ''); };
  const pt = (name: string, a: Player[], f: (b: PitLine) => number, u: (b: PitLine) => string) => { const p = top(a, (x) => f(x.pit!)); give(name, p, p ? u(p.pit!) : ''); };

  const all = [...bats, ...pits];
  const vs = (p: Player) => (p.bat ? batScore(p.bat) : 0) + (p.pit ? pitScore(p.pit) : 0);
  const mvp = top(all, (p) => vs(p) + (standings(s).findIndex((t) => t.id === p.teamId) < 5 ? 6 : 0));
  give('MVP', mvp, mvp ? `${teamName(mvp.teamId)} ${mvp.pos}` : '', 5);
  const rookies = all.filter((p) => p.service === 0 && p.nationality === '대한민국' && ((p.bat?.pa ?? 0) >= 150 || (p.pit?.outs ?? 0) >= 120));
  const roy = top(rookies, vs);
  give('신인왕', roy, roy ? `${teamName(roy.teamId)} ${roy.pos}` : '', 3);
  bt('타격왕', qb, avg, (b) => `타율 ${rate3(avg(b))}`);
  bt('홈런왕', bats, (b) => b.hr, (b) => `${b.hr}홈런`);
  bt('타점왕', bats, (b) => b.rbi, (b) => `${b.rbi}타점`);
  bt('도루왕', bats, (b) => b.sb, (b) => `${b.sb}도루`);
  pt('평균자책점 1위', qp, (b) => -era(b), (b) => `ERA ${era(b).toFixed(2)}`);
  pt('다승왕', pits, (b) => b.w, (b) => `${b.w}승`);
  pt('탈삼진왕', pits, (b) => b.so, (b) => `${b.so}탈삼진`);
  pt('세이브왕', pits, (b) => b.sv, (b) => `${b.sv}세이브`);
  const gg = (name: string, a: Player[]) => { const p = top(a, vs); give(`베스트9 ${name}`, p, p ? teamName(p.teamId) : '', 1); };
  gg('투수', pits);
  for (const [pos, label] of [['C', '포수'], ['1B', '1루수'], ['2B', '2루수'], ['3B', '3루수'], ['SS', '유격수']] as [Position, string][]) gg(label, bats.filter((p) => p.pos === pos));
  bats.filter((p) => ['LF', 'CF', 'RF'].includes(p.pos)).sort((a, b) => vs(b) - vs(a)).slice(0, 3).forEach((p) => give('베스트9 외야수', p, teamName(p.teamId), 1));

  addNews(s, '리그', `${s.year}시즌 시상식, MVP ${mvp?.name ?? '-'}`, `신인왕은 ${roy?.name ?? '해당자 없음'}. ${awards.slice(2, 10).map((a) => `${a.name} ${a.playerName}`).join(', ')}.`, { playerId: mvp?.id });

  pickNational(s);
  const champion = s.post?.champion ?? standings(s)[0].id;
  for (const p of list) {
    // 인센티브
    const c = p.contract;
    if (p.teamId === champion && p.regDays > 0 && !p.duty?.until) addRing(p, s.year, champion);
    payIncentives(s, p, p.bat, p.pit);
    if (p.agencyId === 'me') checkGoal(s, p, champion);
    // 인지도
    const aim = clamp((valueOvr(p) - 55) * 2.3 + p.service * 1.2 + p.seasonAwards.length * 9 + (p.teamId === champion ? 4 : 0), 1, 100);
    p.fame = Math.round(p.fame + (aim - p.fame) * 0.4);
    // 기록 보관 (연 1회)
    if (c && c.startYear <= s.year) {
      p.career.push({
        year: s.year, ovr: p.ovr, teamId: p.teamId, regDays: p.regDays, salary: p.duty?.until ? 0 : c.salary, awards: p.seasonAwards, ...(p.duty?.until ? { mil: p.duty.sm ? 'SM' as const : 'army' as const } : {}),
        ...(p.bat ? { bat: p.bat } : {}), ...(p.pit ? { pit: p.pit } : {}), ...(p.minorBat ? { minorBat: p.minorBat } : {}), ...(p.minorPit ? { minorPit: p.minorPit } : {}),
      });
      storySeason(s, p);
      starterDue(s, p, playShare(s, p));
      closeReg(s, p);
    }
    p.seasonAwards = []; p.regDays = 0; p.form = 0;
    delete p.bat; delete p.pit; delete p.minorBat; delete p.minorPit;
  }
  closeAll(s, '무소속');
  s.history.unshift({
    year: s.year, champion, awards, standings: standings(s).map((t) => ({ teamId: t.id, w: t.w, l: t.l, t: t.t })),
    agencyRank: myRank(s), revenue: 0, expense: 0,
  });
}

function checkGoal(s: GameState, p: Player, champion: string) {
  if (p.goalDone) return;
  const hit = p.goal === '1군 정착' ? p.regDays >= serviceDays(s)
    : p.goal === '주전 확보' ? (p.bat?.pa ?? 0) >= per(s, 446) || (p.pit?.outs ?? 0) >= per(s, p.pos === 'SP' ? 360 : 165)
      : p.goal === '개인 타이틀' ? p.seasonAwards.length > 0
        : p.goal === '우승' ? p.teamId === champion
          : p.goal === '신인왕' ? p.seasonAwards.includes('신인왕') : p.goal === '베스트9' ? p.seasonAwards.some((a) => a.startsWith('베스트9')) : p.goal === '국가대표 발탁' ? p.awards.some((a) => a.startsWith(`${s.year} `) && a.endsWith('국가대표')) : false;
  if (hit) hitGoal(s, p);
}

/* ---------- 신인 계약 (드래프트는 draft.ts) ---------- */
export function signRookies(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.status === '아마추어' && p.draft?.year === s.year && !p.contract && p.agencyId !== 'me') npcSign(s, p, '신인', s.year + 1);
  }
}
/** 지명 구단과 계약하지 않은 선수 처리 */
export function refuseRookie(s: GameState, p: Player) {
  const hs = p.school?.level === '고교', early = !!p.early && p.school?.level === '대학', ask = hs && p.agencyId === 'me';
  delete p.draft; delete p.early; p.turned = s.year;
  // 얼리 드래프트로 나온 선수는 다니던 학교로 돌아간다
  if (early) void 0; else if (ask) askPath(s, p, true); else if (hs) { keepTeam(s, p); p.school = { name: pick(s, COLLEGES), level: '대학', grade: 0 }; p.college = true; } else toFree(s, p);
  s.negotiations.forEach((n) => { if (n.playerId === p.id && n.status === '진행') n.status = '종료'; });
  addTrust(p, -8);
  addNews(s, '드래프트', `${p.name}, 신인 계약 결렬`, early ? '학교에 남아 4학년에 다시 드래프트에 나간다.' : ask ? '대학 진학과 독립리그 입단을 놓고 진로를 정한다.' : hs ? '대학에 진학해 다시 드래프트를 준비한다.' : '무소속으로 남아 새 팀을 찾는다.', { playerId: p.id, ev: 'negotiation_failed' });
}

/* ---------- 11월 6일: 은퇴와 방출 ---------- */
export function endCareer(p: Player) {
  p.status = '은퇴'; p.teamId = null; p.contract = null; p.nextContract = null; p.agencyId = null; p.agent = null; p.injury = null;
  for (const c of p.career) { delete c.minorBat; delete c.minorPit; }
  delete p.faMarket; delete p.recent; delete p.indie;
}
export function retireAndRelease(s: GameState) {
  if (s.done[`retire:${s.year}`]) return;
  s.done[`retire:${s.year}`] = true;
  const names: string[] = [];
  for (const p of Object.values(s.players)) {
    if (p.status === '은퇴' || p.status === '아마추어' || p.status === '해외' || p.duty?.until) continue;
    if (p.nationality !== '대한민국') {
      const aq = isAsia(p);
      // 우리가 맡은 대만 선수는 한 시즌 계약을 마치면 대만으로 돌아가 다음 계약을 찾는다
      if (p.agencyId === 'me') { const was = teamName(p.teamId); if (toTaiwan(s, p, 0)) addNews(s, '계약', `${p.name}, ${josa(was, '과/와')} 계약 만료`, `아시아쿼터 계약을 마치고 ${josa(teamName(p.overseas), '으로/로')} 돌아간다. 11월 8일부터 다음 계약을 협상할 수 있다.`, { playerId: p.id, mine: true }); continue; }
      // 다시 부르는 선수의 연봉은 성적을 따르되 한 번에 크게 오르내리지 않는다
      if (valueOvr(p) < (aq ? 66 : 74) || !chance(s, 0.6)) { if (valueOvr(p) < 63 || (p.nationality !== '대만' && !chance(s, 0.3)) || !toTaiwan(s, p)) delete s.players[p.id]; }
      else { const was = p.contract!.salary, pay = clamp(foreignPay(p) * range(s, 0.95, 1.1), was * 0.8, was * 1.45); p.contract = { ...contract(p.teamId!, '외국인', Math.min(aq ? FOREIGN.asia : FOREIGN.again, pay), s.year + 1, s.year + 1, s.date), ...(aq ? { aq: true as const } : {}) }; }
      continue;
    }
    const age = ageOf(s, p);
    const mine = p.agencyId === 'me';
    const locked = !!p.contract && p.contract.endYear > s.year;
    const jobless = p.status === '무소속' && !p.faMarket && (p.releasedYear ?? s.year) < s.year;
    let retire = age >= 43;
    if (!retire && age >= 34 && !(locked && age < 40)) retire = chance(s, clamp((age - 34) * 0.06 + (60 - p.ovr) * 0.045, 0, 0.95) * (mine && p.rel?.keepOn === s.year ? 0.5 : 1));
    // 선수와 함께 은퇴를 준비하기로 한 경우
    if (mine && p.rel?.farewell === s.year && !locked) retire = true;
    // 독립리그에서 뛰는 젊은 선수는 한 해 더 도전한다
    if (jobless) retire = mine ? age >= 30 || (p.releasedYear ?? 0) <= s.year - 2 : !(p.indie && age <= 27 && (p.releasedYear ?? 0) >= s.year - 1);
    // 유예기간이나 드래프트를 기다리는 해외파는 소속팀이 없어도 도전을 이어간다
    if (jobless && waitsHome(s, p)) retire = false;
    if (!retire) continue;
    if (mine || (p.service >= 7 && p.fame >= 45)) {
      if (p.service >= 5 && p.fame >= 45) names.push(p.name);
      onRetire(s, p, mine);
      if (mine) { addNews(s, '선수', `${p.name}, 은퇴 선언`, `${age}세로 선수 생활을 마무리했다. 에이전트 계약도 종료된다.`, { playerId: p.id, mine: true, ev: 'retirement_ceremony' }); note(s, 'retired', p, `${age}세`); queueScene(s, 'retire', p.id, { team: p.teamId ?? p.formerTeam }); leave(s, p, '은퇴'); }
      endCareer(p);
    } else delete s.players[p.id];
  }
  hallOfFame(s);
  if (names.length) addNews(s, '리그', `${names[0]}${names.length > 1 ? ` 등 ${names.length}명` : ''} 은퇴`, `${names.join(', ')} 선수가 그라운드를 떠난다.`);

  for (const t of TEAMS) {
    // 육성선수는 등록 선수 정원에 들지 않는다. 남길지는 cutTrainees가 정한다
    const roster = pros(s).filter((p) => p.teamId === t.id && p.nationality === '대한민국' && !p.duty?.until && !(p.contract?.trainee && p.agencyId !== 'me'));
    const cnt: Record<string, number> = {};
    roster.forEach((p) => { cnt[p.pos] = (cnt[p.pos] ?? 0) + 1; });
    const keep = (p: Player) => { const a = ageOf(s, p); return p.ovr + Math.max(0, p.pot - p.ovr) * (a <= 23 ? 0.85 : a <= 26 ? 0.5 : 0.2) - Math.max(0, a - 30) * 0.6; };
    const cand = roster.filter((p) => p.contract && p.contract.startYear <= s.year && p.contract.endYear === s.year && !p.nextContract && p.contract.opt !== '선수' && p.contract.opt !== '연장').sort((a, b) => keep(a) - keep(b));
    // 계약이 남은 선수가 많아 자리가 안 나면, 우리 소속이 아닌 최하위 선수는 계약 중에도 내보낸다
    const extra = roster.filter((p) => p.agencyId !== 'me' && !p.nextContract && p.contract && p.contract.startYear <= s.year && p.contract.endYear > s.year && p.contract.type !== 'FA').sort((a, b) => keep(a) - keep(b)).slice(0, 12), late = new Set(extra);
    let size = roster.length;
    for (const p of [...cand, ...extra]) {
      if (size <= (late.has(p) ? 52 : 50)) break;
      if (cnt[p.pos] <= MIN_POS[p.pos]) continue;
      cnt[p.pos]--; size--;
      storyRelease(s, p);
      toFree(s, p);
      if (p.agencyId === 'me') { note(s, 'released', p, t.name); queueScene(s, 'release', p.id, { team: t.id }); }
      if (p.agencyId === 'me') addNews(s, '계약', `${t.name}, ${p.name} 방출`, '보류 선수 명단에서 제외됐다. 계약 협상에서 새 구단을 찾을 수 있습니다.', { playerId: p.id, teamId: t.id, ev: 'player_release' });
    }
  }
}

/* ---------- FA ---------- */
export const canDeclareFa = (s: GameState, p: Player) =>
  p.status === '프로' && p.nationality === '대한민국' && !!p.contract && p.contract.endYear === s.year && !p.nextContract && faLeft(p) === 0;
export function declareFa(s: GameState, p: Player) {
  markFa(s, p);
  p.formerTeam = p.teamId ?? undefined;
  p.faMarket = true;
  toFree(s, p);
  enroll(s, p);
}
/** 리그 평균 연봉이 오르면 이듬해 샐러리캡도 따라 오른다. 한 해에 최대 5%이고 내리지는 않는다 */
function raiseCap(s: GameState) {
  const list = Object.values(s.teams), avg = (f: (id: string) => number) => list.reduce((n, t) => n + f(t.id), 0) / list.length;
  const pay = avg((id) => payroll(s, id)), cap = avg((id) => s.teams[id].cap);
  for (const t of list) t.cap = Math.round(clamp(pay * 1.2 * (t.cap / cap), t.cap, t.cap * 1.05) / 1000) * 1000;
  const next = avg((id) => s.teams[id].cap);
  if (next > cap * 1.01) addNews(s, '리그', `샐러리캡 ${Math.round((next / cap - 1) * 100)}% 인상`, `리그 평균 연봉 상승에 맞춰 구단별 총연봉 한도를 평균 ${won(Math.round(next / 1000) * 1000)}으로 올렸다.`);
}
export function openFaMarket(s: GameState) {
  if (s.done[`fa:${s.year}`]) return;
  s.done[`fa:${s.year}`] = true;
  raiseCap(s);
  listFa(s);
}

/* ---------- 겨울 시장: 매일 조금씩 ---------- */
export function winterMarket(s: GameState) {
  const md = s.date.slice(5);
  const fall = md >= '11-11';
  // 연봉 계약이 끝난 채 우리 회사를 떠난 선수는 구단과 바로 계약을 맺는다
  if (!fall && md > '01-31') for (const p of Object.values(s.players)) if (p.agencyId !== 'me' && p.status === '프로' && p.nationality === '대한민국' && p.contract && !p.nextContract && p.contract.endYear < s.year) npcSign(s, p, '연봉', s.year);
  if (!fall && md > '02-28') return;
  const next = fall ? s.year + 1 : s.year;
  const last = md === '01-31';
  for (const p of Object.values(s.players)) {
    if (p.agencyId === 'me' || p.nationality !== '대한민국' || p.duty?.until) continue;
    if (p.status === '무소속' && p.faMarket) {
      // 원하는 구단이 거의 없는 선수는 해를 넘기고, 끝내 계약하지 못하기도 한다
      if (chance(s, (md >= '01-10' && !fall ? 0.15 : 0.045) * ((faEntry(s, p.id)?.eye?.length ?? 2) < 2 ? 0.4 : 1))) npcSign(s, p, 'FA', next);
      else if (md === '02-01') delete p.faMarket;
    } else if (p.status === '무소속' && (md >= '12-10' || !fall) && chance(s, 0.03)) {
      const need = TEAMS.some((t) => pros(s).filter((x) => x.teamId === t.id && x.nationality === '대한민국' && !x.duty?.until && !x.contract?.trainee).length < 47);
      if (need && p.ovr >= 46) npcSign(s, p, '입단', next);
    } else if (p.status === '프로' && p.contract && !p.nextContract && (md >= '12-01' || !fall) && p.contract.endYear < next && (last || chance(s, 0.028))) {
      npcSign(s, p, '연봉', next);
    }
  }
}

/** 1월 31일과 이후 매월 1일: 미계약 소속 선수 결정 요청 */
export function salaryDeadline(s: GameState, open: (pid: string) => unknown) {
  for (const p of clients(s)) {
    if (p.status !== '프로' || !p.contract || p.contract.endYear >= s.year) continue;
    open(p.id);
    const n = activeNeg(s, p.id);
    if (!n || s.inbox.some((i) => i.negId === n.id && i.type === 'negDeadline')) continue;
    const o = n.offers[0];
    // 마감을 넘긴 뒤에는 달마다 구단이 조금 나은 조건을 들고 온다
    if (s.date.slice(5) !== '01-31') sweeten(s, n, o);
    s.inbox.unshift({
      id: nextId(s, 'i'), type: 'negDeadline', blocking: true, date: s.date, playerId: p.id, negId: n.id, title: `${p.name} 연봉 협상 마감`,
      body: `${teamName(o.teamId)}의 현재 제안은 ${o.years}년, 연봉 ${won(o.salary)}입니다. 미계약 상태로 두면 경기에 출전할 수 없고 연봉도 지급되지 않습니다.`,
      options: [{ id: 'accept', label: '현재 제안으로 계약', primary: true }, { id: 'hold', label: '미계약으로 계속 협상', hint: '신뢰도 -3' }],
    });
  }
}
export function rookieDeadline(s: GameState, open: (pid: string) => unknown) {
  for (const p of clients(s)) {
    if (p.status !== '아마추어' || p.draft?.year !== s.year || p.contract) continue;
    open(p.id);
    const n = activeNeg(s, p.id);
    if (!n) continue;
    const o = n.offers[0];
    s.inbox.unshift({
      id: nextId(s, 'i'), type: 'negDeadline', blocking: true, date: s.date, playerId: p.id, negId: n.id, title: `${p.name} 신인 계약 마감`,
      body: `${teamName(o.teamId)}의 현재 제안은 계약금 ${won(o.bonus)}, 연봉 ${won(o.salary)}입니다. 오늘이 계약 마감일입니다. 선수가 동의하지 않으면 계약 협상에서 선수를 설득하거나 재협상을 요청할 수 있습니다.`,
      options: [{ id: 'accept', label: '현재 제안으로 계약', primary: true }, { id: 'refuse', label: '입단 거부', hint: p.early ? '학교에 남아 4학년에 다시 나갑니다' : '고졸은 대학 진학, 대졸은 무소속' }],
    });
  }
}

/* ---------- 1월 1일 ---------- */
export function addForeigners(s: GameState) {
  for (const t of TEAMS) {
    const cur = pros(s).filter((p) => p.teamId === t.id && p.nationality !== '대한민국' && !isAsia(p));
    const sp = cur.filter(isPitcher).length;
    const want: Position[] = [];
    const arms = Math.min(2, Math.ceil((RULES.foreign * 2) / 3));
    for (let i = sp; i < arms; i++) want.push('SP');
    for (let i = cur.length - sp; i < RULES.foreign - arms; i++) want.push(pick(s, ['1B', 'LF', 'RF', '3B'] as Position[]));
    for (const pos of want) { const p = makeForeigner(s, t.id, pos, s.date); s.players[p.id] = p; }
  }
  addAsians(s);
}
/** 대만 선수를 아시아쿼터로 등록한다 */
export function signQuota(s: GameState, p: Player, teamId: string, year: number, salary?: number) {
  for (const n of s.negotiations) if (n.playerId === p.id && n.status === '진행') n.status = '종료';
  const from = teamName(p.overseas);
  Object.assign(p, { status: '프로', teamId, squad: '1군', agencyId: p.agencyId === 'me' ? 'me' : 'overseas', hadFa: true, regDays: 0 });
  for (const k of ['overseas', 'homeTeam', 'adapt', 'watch', 'minor'] as const) delete p[k];
  p.contract = { ...contract(teamId, '외국인', 0, year, year, s.date), aq: true };
  p.contract.salary = salary ?? Math.min(FOREIGN.asia, tidy(foreignPay(p)));
  addNews(s, '계약', `${p.name}, ${teamName(teamId)} 입단`, `${from}에서 뛰던 대만 ${p.pos}이 아시아쿼터로 국내 무대에 선다. 연봉은 ${won(p.contract.salary)}이다.`, { playerId: p.id, teamId, ...(p.agencyId === 'me' ? { mine: true } : {}) });
}
const openQuota = (s: GameState) => { const has = new Set(pros(s).filter(isAsia).map((p) => p.teamId)); return TEAMS.filter((t) => !has.has(t.id)); };
/** 11월 25일: 국내 구단이 우리가 맡은 대만 선수에게 아시아쿼터 자리를 제안한다. 계약은 사용자가 정한다 */
export function quotaOffers(s: GameState) {
  if (!RULES.foreign) return;
  const open = openQuota(s);
  for (const p of quotaMen(s).filter((x) => x.agencyId === 'me')) {
    const t = open.shift(); if (!t) return;
    const probe = { ...p, contract: { ...p.contract!, aq: true as const } }, pay = Math.min(FOREIGN.asia, tidy(foreignPay(probe) * range(s, 0.9, 1.05)));
    s.inbox.unshift({ id: nextId(s, 'i'), type: 'aq', blocking: false, date: s.date, expires: `${s.year}-12-31`, playerId: p.id, data: { team: t.id }, amount: pay, title: `${t.name}, ${p.name}에게 아시아쿼터 제안`, body: `${s.year + 1}년 한 시즌, 연봉 ${won(pay)}. 계약하면 바로 국내 구단 소속이 되고, 시즌이 끝나면 대만으로 돌아가 다음 계약을 찾습니다. 지금 진행 중인 협상은 끝납니다.`, options: [{ id: 'sign', label: '계약', primary: true }, { id: 'no', label: '거절' }] });
  }
}
export function answerQuota(s: GameState, it: InboxItem, yes: boolean): string {
  const p = s.players[it.playerId!], to = String(it.data?.team ?? ''); if (!yes) return '제안을 거절했습니다.';
  if (!p || p.agencyId !== 'me' || p.status !== '해외' || !openQuota(s).some((t) => t.id === to)) return '제안이 이미 사라졌습니다.';
  signQuota(s, p, to, s.year + 1, it.amount); addTrust(p, 3);
  return `${p.name} 선수가 ${josa(teamName(to), '과/와')} 계약했습니다.`;
}
/** 아시아쿼터 자리를 채운다. 난수는 따로 써서 다른 선수의 결과를 바꾸지 않는다 */
function addAsians(s: GameState) {
  if (!RULES.foreign) return;
  const c = { rng: Math.floor(hash01(`${s.rng}asia${s.year}`) * 2 ** 31), seq: s.seq, year: s.year }, has = new Set(pros(s).filter(isAsia).map((p) => p.teamId));
  // 대만 리그에서 자리를 잡은 선수를 먼저 살핀다. 우리 선수에게는 11월에 따로 제안한다
  const tw = quotaMen(s).filter((p) => p.agencyId !== 'me');
  for (const t of TEAMS) if (!has.has(t.id) && tw.length && chance(c, 0.3)) { signQuota(s, tw.shift()!, t.id, s.year); has.add(t.id); }
  for (const t of TEAMS) if (!has.has(t.id)) { const p = makeAsian(c, t.id, s.date, japaneseName); s.players[p.id] = p; }
  s.seq = c.seq;
}
export function addAmateurs(s: GameState, n: number, level: '고교' | '대학', grade: number) {
  const used = new Set(Object.values(s.players).map((p) => p.name));
  for (let i = 0; i < n; i++) { const p = makeAmateur(s, used, level, grade); s.players[p.id] = p; }
}

export function rollover(s: GameState) {
  const prev = s.year;
  const sum = s.history.find((h) => h.year === prev);
  if (sum) {
    const f = summarize(s, `${prev}-01-01`, `${prev}-12-31`);
    sum.revenue = f.revenue; sum.expense = f.expense; sum.agencyRank = myRank(s);
  }
  gradeReview(s);
  confirmRanks(s, prev);
  // 보고서의 기말 명성은 수상 효과를 받기 전 값이다. 수상 효과는 새해의 변화로 잡힌다
  closeReport(s, prev);
  const rep = s.agency.reputation, grade = s.legacy.grade;
  holdGala(s, prev);
  s.year = prev + 1;
  s.agent.age++;
  for (const p of Object.values(s.players)) {
    // 뜸해진 관계는 해마다 옅어진다
    if (p.tie) p.tie = Math.round(p.tie * 0.6);
    if (p.nextContract && p.nextContract.startYear <= s.year) { p.contract = p.nextContract; p.nextContract = null; }
    if (p.school) p.school.grade++;
    if (p.status === '프로') p.goal ??= pickGoal(s, p);
    turnPoint(s, p);
    shiftPotential(s, p);
    p.lastOvr = p.ovr;
    delete p.psBat; delete p.psPit; delete p.lastPitch;
  }
  rolloverWorld(s);
  s.post = null; delete s.fut;
  for (const t of Object.values(s.teams)) Object.assign(t, { w: 0, l: 0, t: 0, rs: 0, ra: 0, streak: 0 });
  s.schedule = makeSchedule(s, s.year);
  // 아시아쿼터로 떠난 대만 선수의 자리까지 채우도록 외국인 계약을 먼저 한다
  addForeigners(s);
  fillNatives(s);
  addAmateurs(s, 90, '고교', 2);
  assignFaces(s);
  // 오래된 연례 기록 키 정리 (정산 키는 장부에 따로 남는다)
  for (const k of Object.keys(s.done)) { const m = k.match(/(\d{4})(-\d{2})?$/); if (m && Number(m[1]) < prev) delete s.done[k]; }
  shuffle(s, TEAMS).forEach((t) => setSquad(s, t.id, false));
  openYear(s);
  Object.assign(s.tally!, { rep, grade });
  addNews(s, '리그', `${s.year}년 새해`, `${josa(s.agency.name, '이/가')} 국내 ${s.legacy.ranks.at(-1)!.domestic}위, 세계 ${s.legacy.ranks.at(-1)!.world}위로 새해를 맞았습니다. 연봉 협상은 1월 31일까지입니다.`, { mine: true });
}
