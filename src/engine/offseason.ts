/** 시상, 결산, 드래프트, 은퇴·방출, FA, 연도 전환 */
import { COLLEGES } from './data/names';
import type { BatLine, GameState, PitLine, Player, Position, SeasonSummary } from './types';
import { teamName, TEAMS } from './data/teams';
import { addNews, addReputation, addTrust, ageOf, chance, clamp, clients, gauss, isPitcher, josa, nextId, pick, range, shuffle, won } from './util';
import { avg, batScore, era, pitScore, rate3 } from './stats';
import { faLeft, valueOvr } from './value';
import { feeOf, post, summarize } from './finance';
import { contract, makeAmateur, makeForeigner, pickGoal } from './playerGen';
import { activeNeg, npcSign, payroll, sweeten } from './negotiation';
import { standings, setSquad, makeSchedule, shiftPotential, turnPoint } from './season';
import { leave } from './recruiting';
import { assignFaces } from './faces';
import { confirmRanks, myRank } from './rivals';
import { gradeReview, hallOfFame, onRetire, pickNational, recordAward, recordFirstPick } from './legacy';
import { rolloverWorld } from './world';
import { storyRelease, storySeason } from './story';
import { closeAll } from './gems';
import { closeReport, note, openYear } from './report';
import { holdGala } from './gala';

const SERVICE_DAYS = 145;
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로');

/* ---------- 11월 1일: 시상과 시즌 결산 ---------- */
export function settleSeason(s: GameState) {
  if (s.done[`settle:${s.year}`]) return;
  s.done[`settle:${s.year}`] = true;
  const list = pros(s);
  const bats = list.filter((p) => p.bat && p.bat.pa > 0);
  const pits = list.filter((p) => p.pit && p.pit.bf > 0);
  const qb = bats.filter((p) => p.bat!.pa >= 446);
  const qp = pits.filter((p) => p.pit!.outs >= 432);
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
    const met = p.bat ? p.bat.pa >= 446 : p.pit ? (p.pos === 'SP' ? p.pit.outs >= 360 : p.pit.g >= 50) : false;
    if (p.agencyId === 'me' && c?.incentive && c.startYear <= s.year && met && p.agent) {
      if (post(s, `inc:${p.id}:${s.year}`, '인센티브 수수료', feeOf(c.incentive, p.agent.fee), `${p.name} ${s.year} 인센티브 ${won(c.incentive)} 달성`, p.id)) addTrust(p, 2);
    }
    if (p.agencyId === 'me') checkGoal(s, p, champion);
    // 인지도
    const aim = clamp((valueOvr(p) - 55) * 2.3 + p.service * 1.2 + p.seasonAwards.length * 9 + (p.teamId === champion ? 4 : 0), 1, 100);
    p.fame = Math.round(p.fame + (aim - p.fame) * 0.4);
    // 기록 보관 (연 1회)
    if (c && c.startYear <= s.year) {
      p.career.push({
        year: s.year, ovr: p.ovr, teamId: p.teamId, regDays: p.regDays, salary: c.salary, awards: p.seasonAwards,
        ...(p.bat ? { bat: p.bat } : {}), ...(p.pit ? { pit: p.pit } : {}), ...(p.minorBat ? { minorBat: p.minorBat } : {}), ...(p.minorPit ? { minorPit: p.minorPit } : {}),
      });
      storySeason(s, p);
      if (p.regDays >= SERVICE_DAYS) { p.service++; p.faService++; }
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
  const hit = p.goal === '1군 정착' ? p.regDays >= SERVICE_DAYS
    : p.goal === '주전 확보' ? (p.bat?.pa ?? 0) >= 446 || (p.pit?.outs ?? 0) >= (p.pos === 'SP' ? 360 : 165)
      : p.goal === '개인 타이틀' ? p.seasonAwards.length > 0
        : p.goal === '우승' ? p.teamId === champion : false;
  if (!hit) return;
  addNews(s, '선수', `${p.name}, 커리어 목표 "${p.goal}" 달성`, '신뢰도와 에이전시 명성이 올랐다.', { playerId: p.id });
  addTrust(p, 8);
  addReputation(s, 1);
  // 다음 단계의 목표를 세운다
  const old = p.goal;
  p.goal = pickGoal(s, { ...p, service: p.service + 1 });
  if (p.goal === old) p.goal = pick(s, ['주전 확보', '개인 타이틀', '우승', 'FA 대박'] as const);
}

/* ---------- 9월: 신인 드래프트 ---------- */
export const eligible = (p: Player) => p.status === '아마추어' && !p.draft && ((p.school?.level === '고교' && p.school.grade === 3) || (p.school?.level === '대학' && p.school.grade === 4));
const MIN_POS: Record<string, number> = { SP: 9, RP: 11, C: 3, '1B': 2, '2B': 2, '3B': 2, SS: 3, LF: 2, CF: 2, RF: 2 };
export const DRAFT_ROUNDS = 8;

export function runDraft(s: GameState) {
  if (s.done[`draft:${s.year}`]) return;
  s.done[`draft:${s.year}`] = true;
  // 학교를 떠나기 전에 올해 아마추어 성적을 기록으로 남긴다
  closeAll(s, '아마추어');
  const pool = new Set(Object.values(s.players).filter(eligible));
  const order = standings(s).map((t) => t.id).reverse();
  const count: Record<string, Record<string, number>> = {};
  for (const t of TEAMS) count[t.id] = {};
  for (const p of pros(s)) if (p.teamId && p.nationality === '대한민국' && ageOf(s, p) <= 35) count[p.teamId][p.pos] = (count[p.teamId][p.pos] ?? 0) + 1;
  const first: string[] = [];
  for (let r = 1; r <= DRAFT_ROUNDS; r++) {
    order.forEach((tid, i) => {
      let best: Player | null = null, bv = -1e9;
      for (const p of pool) {
        const need = Math.max(0, (MIN_POS[p.pos] ?? 2) + 1 - (count[tid][p.pos] ?? 0));
        const v = p.pot * 0.6 + p.ovr * 0.55 + need * (r <= 2 ? 1 : 2.6) + gauss(s, 0, 2.2);
        if (v > bv) { bv = v; best = p; }
      }
      if (!best) return;
      const p = best as Player;
      pool.delete(p);
      count[tid][p.pos] = (count[tid][p.pos] ?? 0) + 1;
      p.draft = { year: s.year, round: r, pick: i + 1, teamId: tid, ...(p.agencyId ? { by: p.agencyId } : {}) };
      p.fame = Math.round(clamp(p.fame + (r === 1 ? 16 - i : r <= 3 ? 4 : 1), 0, 50));
      if (r === 1 && !i && p.agencyId === 'me') recordFirstPick(s, p);
      if (r === 1) first.push(`${i + 1}. ${p.name}(${teamName(tid)})`);
      if (p.agencyId === 'me') {
        note(s, 'drafted', p, `${teamName(tid)} ${r}라운드 ${i + 1}순위`);
        addReputation(s, r === 1 ? 2.5 : r <= 3 ? 1.2 : 0.5);
        addNews(s, '드래프트', `${p.name}, ${r}라운드 ${i + 1}순위로 ${teamName(tid)} 지명`, '구단의 제안이 도착했습니다. 10월 31일까지 계약 협상에서 신인 계약을 맺을 수 있습니다.', { playerId: p.id, teamId: tid });
      }
    });
  }
  addNews(s, '드래프트', `${s.year} 신인 드래프트, 전체 1순위 ${first[0]?.slice(3) ?? '-'}`, `1라운드: ${first.join(', ')}`);
  for (const p of pool) {
    if (p.agencyId === 'me') {
      toFree(s, p);
      addNews(s, '드래프트', `${p.name}, 드래프트 미지명`, '무소속 신분이 됐습니다. 계약 협상에서 입단 테스트를 볼 구단을 찾을 수 있습니다.', { playerId: p.id });
    } else if (p.school!.level === '고교' && chance(s, 0.5)) p.school = { name: pick(s, COLLEGES), level: '대학', grade: 0 };
    else if (p.pot >= 62 && chance(s, 0.5)) toFree(s, p);
    else delete s.players[p.id];
  }
}
export function toFree(s: GameState, p: Player) {
  p.status = '무소속'; p.teamId = null; p.contract = null; p.nextContract = null; p.releasedYear = s.year;
  delete p.school;
}
export function signRookies(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.status === '아마추어' && p.draft?.year === s.year && !p.contract && p.agencyId !== 'me') npcSign(s, p, '신인', s.year + 1);
  }
}
/** 지명 구단과 계약하지 않은 선수 처리 */
export function refuseRookie(s: GameState, p: Player) {
  const hs = p.school?.level === '고교';
  delete p.draft;
  if (hs) { p.school = { name: pick(s, COLLEGES), level: '대학', grade: 0 }; p.college = true; } else toFree(s, p);
  s.negotiations.forEach((n) => { if (n.playerId === p.id && n.status === '진행') n.status = '종료'; });
  addTrust(p, -8);
  addNews(s, '드래프트', `${p.name}, 신인 계약 결렬`, hs ? '대학에 진학해 다시 드래프트를 준비한다.' : '무소속으로 남아 새 팀을 찾는다.', { playerId: p.id });
}

/* ---------- 11월 6일: 은퇴와 방출 ---------- */
export function retireAndRelease(s: GameState) {
  if (s.done[`retire:${s.year}`]) return;
  s.done[`retire:${s.year}`] = true;
  const names: string[] = [];
  for (const p of Object.values(s.players)) {
    if (p.status === '은퇴' || p.status === '아마추어' || p.status === '해외') continue;
    if (p.nationality !== '대한민국') {
      if (valueOvr(p) < 74 || !chance(s, 0.6)) delete s.players[p.id];
      else p.contract = contract(p.teamId!, '외국인', p.contract!.salary * range(s, 1, 1.25), s.year + 1, s.year + 1, s.date);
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
    if (!retire) continue;
    if (mine || (p.service >= 7 && p.fame >= 45)) {
      if (p.service >= 5 && p.fame >= 45) names.push(p.name);
      onRetire(s, p, mine);
      if (mine) { addNews(s, '선수', `${p.name}, 은퇴 선언`, `${age}세로 선수 생활을 마무리했다. 에이전트 계약도 종료된다.`, { playerId: p.id, mine: true }); note(s, 'retired', p, `${age}세`); leave(s, p, '은퇴'); }
      p.status = '은퇴'; p.teamId = null; p.contract = null; p.nextContract = null; p.agencyId = null; p.agent = null; p.injury = null;
      for (const c of p.career) { delete c.minorBat; delete c.minorPit; }
      delete p.faMarket; delete p.recent; delete p.indie;
    } else delete s.players[p.id];
  }
  hallOfFame(s);
  if (names.length) addNews(s, '리그', `${names[0]}${names.length > 1 ? ` 등 ${names.length}명` : ''} 은퇴`, `${names.join(', ')} 선수가 그라운드를 떠난다.`);

  for (const t of TEAMS) {
    const roster = pros(s).filter((p) => p.teamId === t.id && p.nationality === '대한민국');
    const cnt: Record<string, number> = {};
    roster.forEach((p) => { cnt[p.pos] = (cnt[p.pos] ?? 0) + 1; });
    const keep = (p: Player) => { const a = ageOf(s, p); return p.ovr + Math.max(0, p.pot - p.ovr) * (a <= 23 ? 0.85 : a <= 26 ? 0.5 : 0.2) - Math.max(0, a - 30) * 0.6; };
    const cand = roster.filter((p) => p.contract && p.contract.startYear <= s.year && p.contract.endYear === s.year && !p.nextContract).sort((a, b) => keep(a) - keep(b));
    let size = roster.length;
    for (const p of cand) {
      if (size <= 50) break;
      if (cnt[p.pos] <= MIN_POS[p.pos]) continue;
      cnt[p.pos]--; size--;
      storyRelease(s, p);
      toFree(s, p);
      if (p.agencyId === 'me') note(s, 'released', p, t.name);
      if (p.agencyId === 'me') addNews(s, '계약', `${t.name}, ${p.name} 방출`, '보류 선수 명단에서 제외됐다. 계약 협상에서 새 구단을 찾을 수 있습니다.', { playerId: p.id, teamId: t.id });
    }
  }
}

/* ---------- FA ---------- */
export const canDeclareFa = (s: GameState, p: Player) =>
  p.status === '프로' && p.nationality === '대한민국' && !!p.contract && p.contract.endYear === s.year && !p.nextContract && faLeft(p) === 0;
export function declareFa(s: GameState, p: Player) {
  p.formerTeam = p.teamId ?? undefined;
  p.faMarket = true;
  toFree(s, p);
}
/** 리그 평균 연봉이 오르면 이듬해 샐러리캡도 따라 오른다. 한 해에 최대 15%이고 내리지는 않는다 */
function raiseCap(s: GameState) {
  const list = Object.values(s.teams), avg = (f: (id: string) => number) => list.reduce((n, t) => n + f(t.id), 0) / list.length;
  const pay = avg((id) => payroll(s, id)), cap = avg((id) => s.teams[id].cap);
  for (const t of list) t.cap = Math.round(clamp(pay * 1.2 * (t.cap / cap), t.cap, t.cap * 1.15) / 1000) * 1000;
  const next = avg((id) => s.teams[id].cap);
  if (next > cap * 1.01) addNews(s, '리그', `샐러리캡 ${Math.round((next / cap - 1) * 100)}% 인상`, `리그 평균 연봉 상승에 맞춰 구단별 총연봉 한도를 평균 ${won(Math.round(next / 1000) * 1000)}으로 올렸다.`);
}
export function openFaMarket(s: GameState) {
  if (s.done[`fa:${s.year}`]) return;
  s.done[`fa:${s.year}`] = true;
  raiseCap(s);
  const names: string[] = [];
  for (const p of pros(s)) {
    if (!canDeclareFa(s, p)) continue;
    if (p.agencyId === 'me') {
      s.inbox.unshift({
        id: nextId(s, 'i'), type: 'faDeclare', blocking: true, date: s.date, playerId: p.id, title: `${p.name}, FA 자격 취득`,
        body: 'FA를 선언하면 모든 구단과 협상할 수 있습니다. 잔류하면 12월에 원소속구단과 1년 연봉 협상을 합니다.',
        options: [{ id: 'declare', label: 'FA 선언', primary: true }, { id: 'stay', label: '잔류' }],
      });
    } else if (p.ovr >= 62 || chance(s, 0.35)) { if (p.ovr >= 68) names.push(p.name); declareFa(s, p); }
  }
  addNews(s, '리그', 'FA 시장 개장', names.length ? `${names.slice(0, 8).join(', ')} 등이 시장에 나왔다.` : '올해는 대형 FA가 적다.');
}

/* ---------- 겨울 시장: 매일 조금씩 ---------- */
export function winterMarket(s: GameState) {
  const md = s.date.slice(5);
  const fall = md >= '11-10';
  if (!fall && md > '02-28') return;
  const next = fall ? s.year + 1 : s.year;
  const last = md === '01-31';
  for (const p of Object.values(s.players)) {
    if (p.agencyId === 'me' || p.nationality !== '대한민국') continue;
    if (p.status === '무소속' && p.faMarket) {
      if (chance(s, md >= '01-10' && !fall ? 0.15 : 0.045)) npcSign(s, p, 'FA', next);
      else if (md === '02-01') delete p.faMarket;
    } else if (p.status === '무소속' && (md >= '12-10' || !fall) && chance(s, 0.03)) {
      const need = TEAMS.some((t) => pros(s).filter((x) => x.teamId === t.id && x.nationality === '대한민국').length < 47);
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
      body: `${teamName(o.teamId)}의 현재 제안은 연봉 ${won(o.salary)}입니다. 미계약 상태로 두면 경기에 출전할 수 없고 연봉도 지급되지 않습니다.`,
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
      body: `${teamName(o.teamId)}의 현재 제안은 계약금 ${won(o.bonus)}, 연봉 ${won(o.salary)}입니다. 오늘이 계약 마감일입니다.`,
      options: [{ id: 'accept', label: '현재 제안으로 계약', primary: true }, { id: 'refuse', label: '입단 거부', hint: '고졸은 대학 진학, 대졸은 무소속' }],
    });
  }
}

/* ---------- 1월 1일 ---------- */
export function addForeigners(s: GameState) {
  for (const t of TEAMS) {
    const cur = pros(s).filter((p) => p.teamId === t.id && p.nationality !== '대한민국');
    const sp = cur.filter(isPitcher).length;
    const want: Position[] = [];
    for (let i = sp; i < 2; i++) want.push('SP');
    if (cur.length - sp < 1) want.push(pick(s, ['1B', 'LF', 'RF', '3B'] as Position[]));
    for (const pos of want) { const p = makeForeigner(s, t.id, pos, s.date); s.players[p.id] = p; }
  }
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
  s.post = null;
  for (const t of Object.values(s.teams)) Object.assign(t, { w: 0, l: 0, t: 0, rs: 0, ra: 0, streak: 0 });
  s.schedule = makeSchedule(s, s.year);
  addForeigners(s);
  addAmateurs(s, 90, '고교', 2);
  assignFaces(s);
  // 오래된 연례 기록 키 정리 (정산 키는 장부에 따로 남는다)
  for (const k of Object.keys(s.done)) { const m = k.match(/(\d{4})(-\d{2})?$/); if (m && Number(m[1]) < prev) delete s.done[k]; }
  shuffle(s, TEAMS).forEach((t) => setSquad(s, t.id, false));
  openYear(s);
  Object.assign(s.tally!, { rep, grade });
  addNews(s, '리그', `${s.year}년 새해`, `${josa(s.agency.name, '이/가')} 국내 ${s.legacy.ranks.at(-1)!.domestic}위, 세계 ${s.legacy.ranks.at(-1)!.world}위로 새해를 맞았습니다. 연봉 협상은 1월 31일까지입니다.`, { mine: true });
}
