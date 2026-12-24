/**
 * 멀티 엔딩. 성공형 엔딩은 조건을 채우면 열리고 게임은 계속된다. 승계, 은퇴, 폐업은 사용자가 마지막으로 승인해야 일어난다.
 * 엔딩은 돈이나 명성을 주지 않는다. 결산은 저장된 기록에서만 만든다.
 */
import type { EndingId, Finale, GameState, Heir, InboxItem, Player } from './types';
import { OFFICES } from './data/config';
import { koreanName } from './data/names';
import { teamName } from './data/teams';
import { addNews, addReputation, ageOf, diffDays, hash01, josa, nextId, won } from './util';
import { bestPerson, GRADES } from './legacy';
import { canPay, post } from './finance';
import type { Result } from './recruiting';

/** 해금 조건의 초기 밸런스 값 */
export const NEED = { abroad: 20, agent: 5, rep: 80, first: 3, pros: 50, years: 20, rehabMonths: 6, rehabAgain: 3 };
export interface EndingInfo { name: string; line: string; how: string; img: string }
export const ENDINGS: Record<EndingId, EndingInfo> = {
  legend: { name: '야구계의 전설', line: '작은 사무실에서 시작된 꿈은 마침내 야구의 역사가 되었다.', how: `가장 높은 성장 단계, 해외 진출 선수 ${NEED.abroad}명, 올해의 에이전트 ${NEED.agent}회, 명성 ${NEED.rep} 이상`, img: 'ending_legend' },
  success: { name: '최고의 에이전트', line: '선수들의 성공을 위해 걸어온 길. 이제 당신은 이 시대를 대표하는 에이전트가 되었다.', how: `국내 순위 ${NEED.first}년 연속 1위`, img: 'ending_success' },
  mentor: { name: '꿈을 키운 사람', line: '당신이 발견한 가능성은 누군가의 인생을 바꾸었다.', how: `아마추어 선수 ${NEED.pros}명을 프로에 보내기`, img: 'ending_mentor' },
  successor: { name: '새로운 시대', line: '당신의 시대는 막을 내리지만, 그 유산은 다음 세대로 이어진다.', how: `${NEED.years}년 이상 운영하고 후계자에게 회사를 넘기기`, img: 'ending_successor' },
  failure: { name: '끝나지 못한 꿈', line: '모든 도전이 성공으로 끝나는 것은 아니다. 하지만 새로운 시작의 가능성은 언제나 남아 있다.', how: '운영비를 감당하지 못하고 회생에도 실패해 폐업하기', img: 'ending_failure' },
  retirement: { name: '아름다운 은퇴', line: '수많은 계약과 도전, 그리고 함께했던 선수들. 당신의 이야기는 야구와 함께 기억될 것이다.', how: '원하는 때에 에이전트 생활을 마치기', img: 'ending_retirement' },
};
export const ENDING_IDS = Object.keys(ENDINGS) as EndingId[];

const E = (s: GameState) => (s.endings ??= { got: {} });
/** 올해의 에이전트를 받은 횟수 */
export const agentWins = (s: GameState) => s.honors.filter((h) => h.win.some((w) => w.k === 'agent' && w.id === 'me')).length;
/** 마지막 확정 순위부터 거슬러 센 국내 1위 연속 횟수 */
export function topStreak(s: GameState) { let n = 0; for (const r of [...s.legacy.ranks].reverse()) { if (r.domestic !== 1) break; n++; } return n; }
/** 지금 대표가 회사를 이끈 햇수 */
export const ceoFrom = (s: GameState) => s.endings?.ceos?.at(-1)?.to ?? s.startDate;
export const ceoYears = (s: GameState) => Math.floor(diffDays(ceoFrom(s), s.date) / 365.25);
/** 조건마다 [이름, 지금 값, 필요한 값] */
export function endingSteps(s: GameState, id: EndingId): [string, number, number][] {
  const L = s.legacy;
  if (id === 'legend') return [['성장 단계', L.grade + 1, GRADES.length], ['해외 진출 선수', L.ids.abroad.length, NEED.abroad], ['올해의 에이전트', agentWins(s), NEED.agent], ['명성', Math.floor(s.agency.reputation), NEED.rep]];
  if (id === 'success') return [['국내 1위 연속', topStreak(s), NEED.first]];
  if (id === 'mentor') return [['프로에 보낸 선수', L.ids.debut.length, NEED.pros]];
  if (id === 'successor') return [['운영한 햇수', ceoYears(s), NEED.years], ['후계자 지정', s.endings?.heir ? 1 : 0, 1]];
  return [];
}
function unlock(s: GameState, id: EndingId) {
  const e = E(s), first = !e.got[id];
  e.got[id] ??= s.date;
  s.legacy.queue.push({ type: 'end', id });
  if (first) s.legacy.timeline.push({ date: s.date, text: `엔딩 “${ENDINGS[id].name}”` });
}
/** 하루에 한 번: 성공형 엔딩의 조건을 확인한다. 한 번 연 엔딩은 다시 열리지 않는다 */
export function checkEndings(s: GameState) {
  for (const id of ['legend', 'success', 'mentor'] as const) if (!s.endings?.got[id] && endingSteps(s, id).every(([, v, n]) => v >= n)) {
    unlock(s, id);
    addNews(s, '에이전시', `${s.agency.name}, ${josa(ENDINGS[id].name, '으로/로')} 기억되다`, ENDINGS[id].line, { mine: true });
  }
}

/* ---------- 승계와 은퇴 ---------- */
/** 후계자 후보: 에이전트가 된 우리 은퇴 선수, 전담팀의 수석 에이전트. 혼자 일하는 회사에는 함께 일해 온 후배가 있다 */
export function heirs(s: GameState): Heir[] {
  const old = s.legacy.people.map((x) => s.players[x.id]).filter((p) => p?.after?.k === '에이전트').map((p): Heir => ({ id: p.id, name: p.name, age: ageOf(s, p), k: '은퇴 선수 출신 에이전트' }));
  const run = s.year - Number(s.startDate.slice(0, 4)), wave = Math.floor(run / 8), used = new Set([s.agent.name, ...(s.endings?.ceos ?? []).map((c) => c.name)]), crew = OFFICES[s.agency.office].crew;
  const staff = Array.from({ length: crew ? 2 : 1 }, (_, i): Heir => { const h = hash01(`${s.id}heir${wave}${i}`); return { id: `h${wave}${i}`, name: koreanName({ rng: Math.floor(h * 2 ** 31) }, used), age: 32 + Math.floor(h * 7) + (run % 8), k: crew ? '수석 에이전트' : '함께 일한 후배' }; });
  return [...old.slice(0, 4), ...staff];
}
export function nameHeir(s: GameState, id: string | null): Result {
  const h = id ? heirs(s).find((x) => x.id === id) : null;
  if (id && !h) return { ok: false, msg: '지금 지정할 수 없는 사람입니다.' };
  if (!h) { delete E(s).heir; return { ok: true, msg: '후계자 지정을 취소했습니다.' }; }
  E(s).heir = h;
  addNews(s, '에이전시', `${s.agency.name}, 후계자로 ${h.name} 지정`, `${h.k} ${josa(h.name, '이/가')} 회사의 다음 세대를 준비한다. 대표가 최종 승인하기 전까지 경영은 그대로 이어진다.`, { mine: true });
  return { ok: true, msg: `${josa(h.name, '을/를')} 후계자로 지정했습니다.` };
}
export const handBlock = (s: GameState): string | null => (!s.endings?.heir ? '먼저 후계자를 지정하세요.' : !s.endings.over && ceoYears(s) < NEED.years ? `${NEED.years}년 이상 운영한 뒤에 넘길 수 있습니다. 지금은 ${ceoYears(s)}년째입니다.` : s.endings.over === 'failure' ? '문을 닫은 회사는 넘길 수 없습니다.' : null);
/** 회사를 후계자에게 넘긴다. 자금, 직원, 선수 계약, 명성, 기록은 그대로다. 은퇴한 뒤에도 넘겨 이어 갈 수 있다 */
export function handOver(s: GameState): Result {
  const why = handBlock(s); if (why) return { ok: false, msg: why };
  const e = E(s), h = e.heir!, was = s.agent.name, full = ceoYears(s) >= NEED.years && !e.over;
  (e.ceos ??= []).push({ name: was, from: ceoFrom(s), to: s.date });
  s.agent = { name: h.name, age: h.age }; delete e.heir;
  if (e.over) { delete e.over; delete s.gameOver; }
  s.legacy.timeline.push({ date: s.date, text: `${was} 대표에서 ${h.name} 대표로` });
  addNews(s, '에이전시', `${s.agency.name}, ${h.name} 대표 취임`, `${josa(was, '이/가')} 일군 회사를 ${josa(h.name, '이/가')} 이어받았다. 직원과 소속 선수의 계약은 모두 유지된다.`, { mine: true });
  if (full) unlock(s, 'successor');
  return { ok: true, msg: `${josa(h.name, '이/가')} 새 대표가 됐습니다.` };
}
/** 에이전트 생활을 마친다 */
export function retire(s: GameState): Result {
  if (s.gameOver) return { ok: false, msg: '이미 끝난 커리어입니다.' };
  E(s).over = 'retirement'; s.gameOver = `${s.agent.name} 대표가 에이전트 생활을 마쳤습니다.`;
  addNews(s, '에이전시', `${s.agent.name} 대표, 은퇴 발표`, `${josa(s.agency.name, '과/와')} 함께한 시간을 뒤로하고 야구장을 떠난다.`, { mine: true });
  s.legacy.queue = []; unlock(s, 'retirement');
  return { ok: true, msg: '' };
}

/* ---------- 자금난: 바로 문을 닫지 않고 회생할 기회를 준다 ---------- */
export const debtOf = (s: GameState) => (s.agency.rehab ? s.agency.rehab.debt : s.agency.overdue);
const canRehab = (s: GameState) => !s.agency.rehab && (!s.agency.rehabbed || diffDays(s.agency.rehabbed, s.date) >= NEED.rehabAgain * 365);
/** 석 달째 못 냈거나 회생 절차에서 두 번 밀렸을 때 */
export function pushCrisis(s: GameState) {
  if (s.inbox.some((i) => i.type === 'crisis')) return;
  const debt = debtOf(s), can = canRehab(s), part = Math.ceil(debt / NEED.rehabMonths);
  const it: InboxItem = {
    id: nextId(s, 'i'), type: 'crisis', blocking: true, date: s.date, amount: debt, title: s.agency.rehab ? '회생 절차가 중단될 위기입니다' : '운영비를 석 달째 내지 못했습니다',
    body: `밀린 금액은 ${won(debt)}이고 지금 자금은 ${won(s.agency.cash)}입니다. ${can ? '회생 절차를 신청하면 회사를 지킬 수 있습니다.' : '밀린 금액을 모두 내면 회사를 지킬 수 있습니다. 폐업은 승인할 때만 확정됩니다.'}`,
    options: [
      { id: 'pay', label: '밀린 금액을 모두 낸다', hint: won(debt), ...(canPay(s, debt) ? { primary: true } : {}) },
      ...(can ? [{ id: 'rehab', label: '회생 절차를 신청한다', hint: `${NEED.rehabMonths}달 동안 매달 약 ${won(part)}씩 나눠 냅니다. 연체료는 없고 명성이 3 내려갑니다. 중간에 두 번 밀리면 중단됩니다`, ...(canPay(s, debt) ? {} : { primary: true }) }] : []),
      { id: 'close', label: '폐업을 확정한다', hint: '커리어가 끝납니다. 직전 상태는 자동 백업에 남습니다' },
    ],
  };
  s.inbox.unshift(it);
}
export function resolveCrisis(s: GameState, it: InboxItem, opt: string, done: (m: string) => Result): Result {
  const a = s.agency, debt = debtOf(s);
  if (opt === 'pay') {
    if (!canPay(s, debt)) return { ok: false, msg: `자금이 ${won(debt - a.cash)} 부족합니다.` };
    post(s, `crisis:${it.id}`, '연체료', -debt, '밀린 운영비 정산');
    a.overdue = 0; a.deferCount = 0; if (a.rehab) { delete a.rehab; a.rehabbed = s.date; }
    addNews(s, '에이전시', `${a.name}, 밀린 운영비 전액 정산`, '자금난에서 벗어나 정상 운영으로 돌아왔다.', { mine: true });
    return done('밀린 금액을 모두 냈습니다.');
  }
  if (opt === 'rehab') {
    a.rehab = { d: s.date, debt, left: NEED.rehabMonths, miss: 0 }; a.overdue = 0; a.deferCount = 0;
    addReputation(s, -3);
    addNews(s, '에이전시', `${a.name}, 회생 절차 시작`, `밀린 운영비를 ${NEED.rehabMonths}달에 나눠 갚기로 했다.`, { mine: true });
    return done('회생 절차를 시작했습니다. 사무실을 줄이면 매달 나가는 돈을 아낄 수 있습니다.');
  }
  E(s).over = 'failure'; s.gameOver = '회생하지 못하고 에이전시가 문을 닫았습니다.';
  addNews(s, '에이전시', `${a.name}, 자금난으로 폐업`, s.gameOver, { mine: true });
  s.legacy.queue = []; unlock(s, 'failure');
  return done('폐업을 확정했습니다.');
}

/* ---------- 결산 ---------- */
const face = (p: Player) => ({ faceId: p.faceId, look: p.look, status: p.status, teamId: p.teamId, overseas: p.overseas, school: p.school, draft: p.draft, ...(p.photo && p.photo.length < 40000 ? { photo: p.photo } : {}) });
/** 엔딩에서 보여 줄 기록. 게임이 없어도 다시 볼 수 있게 필요한 값만 따로 담는다 */
export function finale(s: GameState, id: EndingId | null, now = id ? s.endings?.got[id] ?? s.date : s.date): Finale {
  const L = s.legacy, F = L.feats, a = s.agency, best = bestPerson(s), star = best && s.players[best.id], ceos = s.endings?.ceos ?? [], last = ceos.at(-1), first = L.people[0];
  const top = [...(L.deals ?? []), ...s.reports.flatMap((r) => (r.top ? [r.top] : [])), ...(s.tally?.deals ?? [])].sort((x, y) => y.v - x.v)[0], handed = id === 'successor' && last;
  const kid = L.ids.debut.map((x) => s.players[x]).filter((p): p is Player => !!p);
  return {
    id, d: now, gid: s.id, agency: a.name, ...(a.logo && a.logo.length < 60000 ? { logo: a.logo } : {}), ...(a.color ? { color: a.color } : {}), ceo: handed ? last.name : s.agent.name, ...(handed ? { heir: s.agent.name } : {}),
    from: s.startDate, grade: L.grade, rep: Math.round(a.reputation * 10) / 10, people: L.people.length, pros: L.ids.debut.length, abroad: L.ids.abroad.length, total: F.total,
    income: s.ledger.reduce((n, l) => n + (l.amount > 0 && l.category !== '에디터 조정' ? l.amount : 0), 0), cash: a.cash, wins: agentWins(s),
    ...(top ? { top: { name: top.name, team: teamName(top.team), y: top.y, v: top.v } } : {}),
    honors: [['MVP', F.mvp], ['신인왕', F.roy], ['개인 타이틀', F.titles], ['베스트9', F.best], ['국가대표', F.nat], ['영구결번', L.ids.numbers.length], ['명예의 전당', L.ids.hof.length]],
    ...(first ? { first: { name: first.name, d: first.from } } : {}), ...(best ? { best: { name: best.name, pos: best.pos, peak: best.peak, seasons: best.seasons, awards: best.awards, ...(star ? { face: face(star) } : {}) } } : {}),
    kids: kid.slice(-8).map((p) => ({ name: p.name, face: face(p) })), time: L.timeline.length > 40 ? [L.timeline[0], ...L.timeline.slice(-39)] : [...L.timeline],
    got: ENDING_IDS.filter((x) => s.endings?.got[x]),
  };
}
