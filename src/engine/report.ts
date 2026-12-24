/**
 * 연간 결산 보고서. 한 해 동안 일어난 일을 tally에 적어 두었다가 1월 1일에 보고서로 굳힌다.
 * 금액은 장부에서 다시 더하므로 재정에 영향을 주지 않는다. 순위와 시상식 점수는 legacy.ranks와 honors에 있는 값을 화면에서 함께 보여 준다.
 */
import type { AnnualReport, GameState, Named, Player, Tally } from './types';
import { OFFICES } from './data/config';
import { teamName } from './data/teams';
import { clubAt } from './data/farm';
import { feeOf, isPaid, monthlyCosts, summarize } from './finance';
import { GRADES, myScore } from './legacy';
import { fairSalary } from './relations';
import { lineText } from './stats';
import { faLeft } from './value';
import { addNews, clients, dealTotal, nextId, won } from './util';

const FEES = ['연봉 수수료', '계약금 수수료', '인센티브 수수료', '광고 수수료'];
const named = (p: Player, t?: string): Named => ({ id: p.id, name: p.name, ...(t ? { t } : {}) });

export const openTally = (s: GameState): Tally => ({ year: s.year, cash: s.agency.cash, rep: s.agency.reputation, grade: s.legacy.grade, joined: [], left: [], renewed: 0, failed: 0, deals: [], awards: [], nat: [], drafted: [], retired: [], released: [] });
/** 이 시스템 이전의 저장: 장부, 연혁, 계약에서 되살릴 수 있는 만큼 채우고 일부만 집계됐다고 표시한다 */
export function ensureTally(s: GameState) {
  if (s.tally) return;
  const t = s.tally = openTally(s), y0 = `${s.year}-01-01`;
  if (s.date <= s.startDate) return;
  t.partial = true;
  t.cash = s.agency.cash - s.ledger.reduce((n, l) => n + (l.date >= y0 ? l.amount : 0), 0);
  for (const x of s.legacy.people) if (x.from >= y0) t.joined.push({ id: x.id, name: x.name });
  for (const p of clients(s)) {
    const own = s.legacy.people.find((x) => x.id === p.id)?.from ?? '';
    for (const c of [p.contract, p.nextContract]) if (c && c.signedOn >= y0 && c.signedOn >= own) t.deals.push({ id: p.id, name: p.name, k: c.type, team: c.teamId, y: c.endYear - c.startYear + 1, v: dealTotal(c, c.endYear - c.startYear + 1) });
    for (const a of p.awards) if (a.startsWith(`${s.year} `)) { if (a.endsWith('국가대표')) t.nat.push(named(p)); else t.awards.push(named(p, a.slice(5))); }
    if (p.draft?.year === s.year) t.drafted.push(named(p, `${p.draft.round}라운드 ${p.draft.pick}순위`));
  }
}
/** 은퇴, 방출, 수상처럼 이름을 남기는 일 */
export const note = (s: GameState, k: 'joined' | 'left' | 'awards' | 'nat' | 'drafted' | 'retired' | 'released', p: Player, t?: string) => { s.tally?.[k].push(named(p, t)); };

/** 1월 1일, 해가 바뀌기 직전: 지난해 기록을 보고서로 굳힌다. 해마다 한 번만 만든다 */
export function closeReport(s: GameState, year: number): AnnualReport | null {
  if (s.reports.some((r) => r.year === year) || !s.tally) return null;
  const t = s.tally, f = summarize(s, `${year}-01-01`, `${year}-12-31`), mine = clients(s), known = mine.filter((p) => p.lastOvr !== undefined);
  const avg = (g: (p: Player) => number) => (known.length ? Math.round((known.reduce((n, p) => n + g(p), 0) / known.length) * 10) / 10 : 0);
  const kinds: AnnualReport['kinds'] = {};
  for (const d of t.deals) { const k = (kinds[d.k] ??= [0, 0]); k[0]++; k[1] += d.v; }
  const ads = s.ads.filter((a) => a.start.startsWith(`${year}`)), up = [...known].sort((a, b) => b.ovr - b.lastOvr! - (a.ovr - a.lastOvr!) || b.ovr - a.ovr)[0];
  const rate = (p: Player) => { const c = p.career.find((x) => x.year === year); return p.ovr + (c?.awards.length ?? 0) * 3; }, best = [...mine].sort((a, b) => rate(b) - rate(a))[0], line = best?.career.find((x) => x.year === year);
  const top = [...t.deals].sort((a, b) => b.v - a.v)[0], debut = t.deals.filter((d) => d.k === '신인' || d.k === '입단' || d.k === '육성').map(({ id, name }) => ({ id, name }));
  const r: AnnualReport = {
    year, ...(t.partial ? { partial: true as const } : {}), grade: [t.grade, s.legacy.grade], rep: [t.rep, s.agency.reputation], cash: [t.cash, s.agency.cash], revenue: f.revenue, expense: f.expense, by: f.by,
    fees: FEES.reduce((n, k) => n + (f.by[k] ?? 0), 0), joined: t.joined, left: t.left, renewed: t.renewed, failed: t.failed, kinds, ads: [ads.length, ads.reduce((n, a) => n + a.total, 0)], ...(top ? { top } : {}),
    n: mine.length, debut, drafted: t.drafted, nat: t.nat, awards: t.awards, abroad: mine.filter((p) => p.status === '해외').map((p) => named(p, teamName(clubAt(p)))),
    ovr: [avg((p) => p.lastOvr!), avg((p) => p.ovr)], retired: t.retired, released: t.released, ...(t.works ? { works: t.works } : {}),
    ...(up && up.ovr > up.lastOvr! ? { grown: named(up, `OVR ${up.lastOvr} → ${up.ovr}`) } : {}),
    ...(best ? { best: named(best, `OVR ${best.ovr}${line ? `, ${lineText(line.bat ?? line.osBat, line.pit ?? line.osPit)}` : ''}`) } : {}),
    plan: { agents: [], clubs: [], fa: [], watch: [], sure: 0, maybe: 0, cost: 0, goals: [] },
  };
  s.reports.push(r);
  return r;
}

/** 해가 바뀐 뒤: 새해 전망을 채우고 새 집계를 연다. 전망은 모두 추정이다 */
export function openYear(s: GameState) {
  s.tally = openTally(s);
  const r = s.reports.at(-1), mine = clients(s);
  if (!r || r.year !== s.year - 1) return;
  const ends = (p: Player) => !!p.contract && p.contract.endYear <= s.year && !p.nextContract, fa = mine.filter((p) => p.status === '프로' && ends(p) && faLeft(p) <= 1), agents = mine.filter((p) => p.agent!.end < `${s.year + 1}-01-01`);
  let sure = 0, maybe = 0;
  for (const p of mine) { if (isPaid(s, p)) sure += feeOf(p.contract!.salary, p.agent!.fee); else if (p.status === '프로' && p.contract) maybe += feeOf(fairSalary(s, p), p.agent!.fee); }
  for (const a of s.ads) if (a.status === '진행') maybe += feeOf(Math.round((a.total * (a.pays - a.paid)) / a.pays), a.feePct);
  const next = GRADES[s.legacy.grade + 1], room = OFFICES[s.agency.office].clients - mine.length, low = mine.filter((p) => p.trust < 40).length;
  r.plan = {
    agents: agents.map((p) => named(p, p.agent!.end)), clubs: mine.filter((p) => (p.status === '프로' || p.status === '해외') && ends(p)).map((p) => named(p, `${teamName(clubAt(p))} ${p.contract!.endYear < s.year ? '재계약 협상 중' : `${p.contract!.endYear}년 만료`}`)),
    fa: fa.map((p) => named(p, `${p.pos}, OVR ${p.ovr}`)),
    watch: Object.values(s.players).filter((p) => p.shortlist && p.agencyId !== 'me' && p.status !== '은퇴').sort((a, b) => b.ovr - a.ovr).slice(0, 8).map((p) => named(p, `${p.pos}, OVR ${p.ovr}`)),
    sure, maybe, cost: monthlyCosts(s).total * 12,
    goals: [next && `${next.name}로 성장하기까지 ${Math.max(0.1, next.min - myScore(s)).toFixed(1)}점`, fa.length && `FA를 앞둔 선수 ${fa.length}명의 시장 준비`, agents.length && `에이전트 계약이 끝나는 선수 ${agents.length}명 재계약`, low && `신뢰도가 낮은 선수 ${low}명과 관계 회복`,
      room > 0 ? `빈자리 ${room}명 영입` : '사무실 확장으로 선수 정원 늘리기'].filter((x): x is string => !!x).slice(0, 4),
  };
  s.inbox = s.inbox.filter((i) => !i.options.some((o) => o.id === 'annual'));
  s.inbox.unshift({ id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: `${s.year}-03-31`, title: `${r.year} 연간 보고서가 나왔습니다`, body: `순이익 ${won(r.revenue - r.expense)}, 기말 자산 ${won(r.cash[1])}, 신규 영입 ${r.joined.length}명, 구단 계약 ${Object.values(r.kinds).reduce((n, k) => n + k[0], 0)}건.`, options: [{ id: 'annual', label: '보고서 보기', primary: true }, { id: 'ok', label: '확인' }] });
  addNews(s, '에이전시', `${s.agency.name}, ${r.year} 연간 보고서 발행`, `연간 수입 ${won(r.revenue)}, 지출 ${won(r.expense)}.`, { mine: true });
}
