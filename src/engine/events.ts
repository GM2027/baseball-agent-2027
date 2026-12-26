/**
 * 이벤트: 선수와 회사의 실제 상태에 맞는 일을 골라 처리할 일에 올린다. 고르기 전에는 아무것도 바뀌지 않는다.
 * 한 주에 선수 일 하나, 회사 일은 3주에 하나까지만 생기고 같은 일은 every일 안에 되풀이하지 않는다.
 */
import { talkEvent } from './data/visuals';
import type { GameState, InboxItem, Personality, Player } from './types';
import { FIRM_EVENTS, PLAYER_EVENTS, type Ctx, type EvFx, type EvOpt, type FEvent, type Firm, type PEvent, type Tone } from './data/events';
import { TEAMS, teamName } from './data/teams';
import { addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, clients, diffDays, josa, nextId, pick, rnd, shuffle, won } from './util';
import { canPay, post } from './finance';
import { era, ops } from './stats';
import { addClubRel, addClubSat, addDealSat, addSat, clubRel, games, playShare, relOf } from './relations';
import { push, slumping, tradePartner } from './requests';
import { offerAd } from './ads';
import { addFind } from './gems';
import { found, recruitBlock, type Result } from './recruiting';
import { closingDay, openingDay } from './season';

export const FIRM_GAP = 21, PLAYER_GAP = 35, OPEN_MAX = 5, KEEP_DAYS = 35;
const TONES: Record<Tone, Partial<Record<Personality, number>>> = {
  bold: { 야심: 2, 다혈질: 2, 신중: -2, 의리: -1 }, calm: { 신중: 2, 성실: 1, 야심: -1, 다혈질: -2 }, warm: { 의리: 3, 낙천: 1, 야심: -1 },
  work: { 성실: 2, 신중: 1, 야심: 1, 낙천: -1 }, show: { 낙천: 2, 야심: 2, 신중: -2, 성실: -1 }, quiet: { 신중: 2, 성실: 1, 야심: -2, 낙천: -1 },
};
const NAME: [keyof EvFx, string][] = [['t', '신뢰도'], ['deal', '계약 만족도'], ['club', '구단 만족도'], ['play', '출전 만족도'], ['career', '커리어 만족도'], ['rel', '구단과의 관계'], ['rep', '명성'], ['fame', '인지도'], ['all', '소속 선수 신뢰도']];

export function ctxOf(s: GameState, p: Player): Ctx {
  const pro = p.status === '프로' && !!p.contract, t = s.teams[p.teamId ?? ''], g = games(s, p.teamId), x = p.injuries[0];
  const foe = pro && p.squad === '1군' ? Object.values(s.players).find((q) => q.id !== p.id && q.teamId === p.teamId && q.pos === p.pos && q.squad === '1군' && Math.abs(q.ovr - p.ovr) <= 4) : undefined;
  return {
    md: s.date.slice(5), season: s.date >= openingDay(s) && s.date <= closingDay(s), age: ageOf(s, p), ovr: p.ovr, fame: p.fame, trust: p.trust, deal: relOf(p).deal, club: relOf(p).club, per: p.personality,
    am: p.status === '아마추어' && !p.draft, hs: p.school?.level === '고교', last: p.status === '아마추어' && !p.draft && !!p.school && p.school.grade === (p.school.level === '고교' ? 3 : 4), pitcher: p.pos === 'SP' || p.pos === 'RP',
    pro, first: pro && p.squad === '1군', farm: pro && p.squad === '2군', os: p.status === '해외', free: p.status === '무소속', indie: p.status === '무소속' && !!p.indie, trainee: pro && !!p.contract!.trainee,
    share: pro ? playShare(s, p) : 0, games: g, win: t && t.w + t.l ? t.w / (t.w + t.l) : 0.5, slump: pro && slumping(p), hot: p.pit ? p.pit.outs >= 90 && era(p.pit) < 2.9 : p.bat ? p.bat.pa >= 120 && ops(p.bat) > 0.9 : false,
    hurt: p.injury ? Math.max(1, diffDays(s.date, p.injury.until)) : 0, healed: !p.injury && x ? diffDays(addDays(x.from, x.days), s.date) : 0, service: p.service, years: p.career.length, salary: p.contract && (pro || p.status === '해외') ? p.contract.salary : 0,
    endYear: !!p.contract && p.contract.endYear === s.year && !p.nextContract, left: p.agent ? diffDays(s.date, p.agent.end) : 0, since: p.agent ? diffDays(p.agent.since, s.date) : 0, released: p.releasedYear === s.year, fav: p.favTeams.includes(p.teamId ?? ''),
    adapt: p.adapt?.v ?? 100, mate: clients(s).some((q) => q.id !== p.id && q.status === '프로' && ageOf(s, q) <= 25), foe: foe?.name ?? '',
  };
}
export function firmOf(s: GameState): Firm {
  const l = clients(s);
  return { md: s.date.slice(5), n: l.length, am: l.filter((p) => p.status === '아마추어').length, pro: l.filter((p) => p.status === '프로').length, free: l.filter((p) => p.status === '무소속').length, rep: s.agency.reputation, grade: s.legacy.grade, office: s.agency.office, people: s.legacy.people.length, cash: s.agency.cash, season: s.date >= openingDay(s) && s.date <= closingDay(s) };
}

/* ---------- 은퇴한 선수의 다음 길 ---------- */
export type AfterKind = '지도자' | '해설위원' | '스카우트' | '에이전트' | '야구 아카데미' | '야구계 은퇴';
const AFTER: [AfterKind, string, string, Partial<Record<Personality, number>>][] = [
  ['지도자', '몸담았던 구단과의 관계가 해마다 좋아집니다', '코치로 새 출발합니다.', { 성실: 3, 의리: 2 }], ['해설위원', '방송에서 우리 회사의 이름을 알려 줍니다', '마이크 앞에 앉습니다.', { 낙천: 3, 야심: 1 }],
  ['스카우트', '해마다 눈여겨본 유망주를 알려 줍니다', '전국의 야구장을 누빕니다.', { 신중: 3, 성실: 1 }], ['에이전트', '우리 회사의 선수들을 곁에서 돕습니다', '선수를 돕는 일을 배웁니다.', { 야심: 3, 의리: 1 }],
  ['야구 아카데미', '해마다 가르친 학생을 소개해 줍니다', '아이들을 가르칩니다.', { 의리: 3, 낙천: 1 }], ['야구계 은퇴', '야구를 떠나 새로운 삶을 시작합니다', '가족 곁에서 새 삶을 시작합니다.', { 다혈질: 2, 신중: 1 }],
];
/** 은퇴를 앞두고 선수가 마음에 둔 길 */
const wish = (p: Player) => [...AFTER].sort((a, b) => (b[3][p.personality] ?? 0) - (a[3][p.personality] ?? 0))[0][0];
function pushAfter(s: GameState, p: Player) {
  if (p.after || p.status !== '은퇴' || s.inbox.some((i) => i.data?.kind === 'after' && i.data.pid === p.id)) return;
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'event', blocking: false, date: s.date, title: `${p.name}, 은퇴 후의 진로 상담`, data: { kind: 'after', pid: p.id, hi: 1 },
    body: `유니폼을 벗은 뒤의 삶을 의논하고 싶어 합니다. 마음에 두고 있는 길은 ${wish(p)}입니다. 선수 시절의 기록은 그대로 남습니다.`, options: AFTER.map(([k, hint]) => ({ id: k, label: k, hint, ...(k === wish(p) ? { primary: true } : {}) })),
  });
}
function resolveAfter(s: GameState, p: Player | undefined, k: string, done: (m: string) => Result): Result {
  const a = AFTER.find((x) => x[0] === k);
  if (!p || !a) return done('확인했습니다.');
  const own = wish(p) === a[0], team = [...p.career].reverse().find((c) => c.teamId)?.teamId ?? undefined;
  p.after = { k: a[0], y: s.year, ...(a[0] === '지도자' && team ? { t: team } : {}) };
  (p.story ??= []).push({ d: s.date, k: 'after', t: `은퇴 후 ${a[0] === '야구계 은퇴' ? '야구계를 떠남' : `${a[0]}의 길`}` });
  addTrust(p, own ? 6 : 1); addReputation(s, own ? 0.4 : 0.2);
  addNews(s, '선수', `${p.name}, ${a[0] === '야구계 은퇴' ? '야구계를 떠나 새 삶으로' : `${josa(a[0], '으로/로')} 새 출발`}`, `${josa(s.agency.name, '과/와')} 함께 두 번째 인생을 준비했다. ${a[2]}`, { playerId: p.id, mine: true });
  return done(`${josa(p.name, '이/가')} ${a[2]}${own ? ' 마음에 두었던 길을 응원해 준 데 고마워했습니다.' : ''} (명성 +${own ? 0.4 : 0.2})`);
}
/** 해마다 2월 1일: 우리와 인연을 이어 가는 은퇴 선수의 도움. 한 해 세 명까지 */
export function alumniYear(s: GameState) {
  const list = shuffle(s, s.legacy.people.map((x) => s.players[x.id]).filter((p) => p?.after && p.after.k !== '야구계 은퇴' && s.year - p.after.y <= 15)).slice(0, 3);
  for (const p of list) {
    const k = p.after!.k; let t = '';
    if (k === '지도자') { addClubRel(s, p.after!.t, 3, `${p.name}, 지도자로 활동`); t = `${teamName(p.after!.t ?? null)}에서 후배들을 가르치며 우리 회사의 좋은 이야기를 전했다.`; }
    else if (k === '해설위원') { addReputation(s, 0.4); t = '방송에서 우리 회사와 함께한 시간을 이야기했다.'; }
    else if (k === '에이전트') { for (const q of clients(s)) addTrust(q, 0.5); t = '소속 선수들의 고민을 들어 주는 선배가 됐다.'; }
    else { const q = findOne(s); if (!q) continue; t = `눈여겨본 유망주 ${q.name} 선수를 우리 회사에 알려 주었다.`; }
    addNews(s, '선수', `${p.name}, 은퇴 후에도 이어지는 인연`, t, { playerId: p.id, mine: true });
  }
}
function findOne(s: GameState): Player | null {
  const l = Object.values(s.players).filter((p) => p.status === '아마추어' && !p.agencyId && !p.draft && p.nationality === '대한민국' && !found(p) && !recruitBlock(s, p)).sort((a, b) => b.ovr - a.ovr).slice(0, 60);
  if (!l.length) return null;
  const p = pick(s, l); addFind(s, p, '제보', 65); return p;
}

/* ---------- 올리기 ---------- */
const E = (s: GameState) => (s.events ??= { at: {}, due: [] });
const PE = new Map(PLAYER_EVENTS.map((x) => [x.id, x])), FE = new Map(FIRM_EVENTS.map((x) => [x.id, x]));
const costText = (f: EvFx) => [f.cost ? `비용 ${won(f.cost)}` : '', f.ap ? `활동력 ${f.ap}` : ''].filter(Boolean).join(', ');
function add(s: GameState, ev: PEvent | FEvent, fill: (t: string) => string, x: { p?: Player; t?: string }) {
  E(s).at[`${x.p?.id ?? ''}|${ev.id}`] = s.date;
  if (x.p) E(s).at[x.p.id] = s.date; else E(s).firm = s.date;
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'event', blocking: false, date: s.date, expires: addDays(s.date, KEEP_DAYS), ...(x.p ? { playerId: x.p.id } : {}), title: x.p ? `${x.p.name}, ${fill(ev.title)}` : fill(ev.title), body: fill(ev.body),
    data: { kind: ev.id, ...(ev.hi ? { hi: 1 } : {}), ...(x.t ? { t: x.t } : {}) }, options: ev.opts.map((o, i) => ({ id: `${i}`, label: o[0], hint: [o[1], costText(o[3])].filter(Boolean).join('. ') })),
  });
}
export function pushPlayer(s: GameState, p: Player, id: string) { const ev = PE.get(id), foe = ctxOf(s, p).foe; if (ev) add(s, ev, (t) => t.replaceAll('{foe}', foe), { p }); }
export function pushFirm(s: GameState, id: string) {
  const ev = FE.get(id); if (!ev) return;
  const own = [...new Set(clients(s).filter((p) => p.status === '프로' && p.teamId).map((p) => p.teamId!))], t = ev.team ? pick(s, own.length ? own : TEAMS.map((x) => x.id)) : undefined;
  add(s, ev, (x) => x.replaceAll('{club}', teamName(t ?? null)), { t });
}
const draw = <T extends { w: number }>(s: GameState, l: T[]): T => { let v = rnd(s) * l.reduce((n, x) => n + x.w, 0); return l.find((x) => (v -= x.w) <= 0) ?? l[l.length - 1]; };
const fresh = (s: GameState, key: string, every: number) => { const d = E(s).at[key]; return !d || diffDays(d, s.date) >= every; };
export const openTalks = (s: GameState) => s.inbox.filter((i) => i.type === 'request' || i.type === 'event').length;

/** 매일: 앞선 선택에서 이어지는 일. 그사이 상황이 바뀌었으면 조용히 접는다 */
export function dueEvents(s: GameState) {
  const x = s.events; if (!x?.due.length) return;
  const now = x.due.filter((d) => d.on <= s.date); if (!now.length) return;
  x.due = x.due.filter((d) => d.on > s.date);
  for (const d of now) {
    const p = s.players[d.pid]; if (!p) continue;
    if (d.e === 'after') { pushAfter(s, p); continue; }
    if (p.agencyId === 'me' && PE.get(d.e)?.when(ctxOf(s, p))) pushPlayer(s, p, d.e);
  }
}
/** 월요일마다. 선수 요청이 먼저이고, 같은 주에 두 가지가 겹치지 않는다 */
export function weeklyEvents(s: GameState) {
  const x = E(s), md = s.date.slice(5);
  if (md < '01-08') for (const [k, d] of Object.entries(x.at)) if (diffDays(d, s.date) > 1600) delete x.at[k];
  if (openTalks(s) >= OPEN_MAX) return;
  if ((!x.firm || diffDays(x.firm, s.date) >= FIRM_GAP) && diffDays(s.startDate, s.date) >= 14 && chance(s, 0.45)) {
    const f = firmOf(s), l = FIRM_EVENTS.filter((ev) => fresh(s, `|${ev.id}`, ev.every) && ev.when(f));
    if (l.length) { pushFirm(s, draw(s, l).id); return; }
  }
  if (s.inbox.some((i) => i.type === 'request' && i.date === s.date)) return;
  const mine = clients(s); if (!mine.length || !chance(s, Math.min(0.6, 0.22 + mine.length * 0.035))) return;
  for (const p of shuffle(s, mine)) {
    const asked = Object.entries(p.rel?.asked ?? {}).filter(([k]) => k !== 'rehabOf').map(([, d]) => d).sort().at(-1);
    if (p.duty?.until || !fresh(s, p.id, PLAYER_GAP) || (asked && diffDays(asked, s.date) < 28) || s.inbox.some((i) => i.playerId === p.id && (i.type === 'request' || i.type === 'event')) || x.due.some((d) => d.pid === p.id)) continue;
    const c = ctxOf(s, p), l = PLAYER_EVENTS.filter((ev) => !ev.chain && fresh(s, `${p.id}|${ev.id}`, ev.every) && ev.when(c));
    if (l.length) { pushPlayer(s, p, draw(s, l).id); return; }
  }
}

/* ---------- 답하기 ---------- */
function doAct(s: GameState, a: EvFx['act'], p?: Player): boolean {
  if (a === 'find') return !!findOne(s);
  if (!p) return true;
  if (a === 'calm') { p.form = Math.max(p.form, 0); return true; }
  if (a === 'favor') { p.favorUntil = addDays(s.date, 30); return true; }
  if (a === 'ad') return offerAd(s, p);
  if (a === 'trade') {
    const ok = p.status === '프로' && !!p.contract && !p.nextContract && !p.injury, q = ok && chance(s, 0.6) ? tradePartner(s, p) : null;
    if (q) push(s, p, 'trade', { qid: q.id, to: q.teamId! });
    return !!q;
  }
  return true;
}
/** 성격에 따라 달라지는 신뢰도 변화. 한 번의 상담으로 크게 떨어지지 않는다 */
export const trustOf = (p: Player, o: EvOpt, f: EvFx) => clamp((f.t ?? 0) + (o[4] ? TONES[o[4]][p.personality] ?? 0 : 0), -5, 9);
export function resolveEvent(s: GameState, it: InboxItem, opt: string, done: (m: string) => Result): Result {
  const kind = String(it.data?.kind ?? '');
  if (kind === 'after') return resolveAfter(s, s.players[String(it.data?.pid)], opt, done);
  const p = it.playerId ? s.players[it.playerId] : undefined, o = (p ? PE.get(kind) : FE.get(kind))?.opts[Number(opt)];
  if (!o) return done('확인했습니다.');
  const f = o[3], team = p?.teamId ?? (it.data?.t as string | undefined);
  if (f.cost && !canPay(s, f.cost)) return { ok: false, msg: `비용이 ${won(f.cost - s.agency.cash)} 부족합니다.` };
  if (f.ap && s.agency.ap < f.ap) return { ok: false, msg: `활동력 ${josa(String(f.ap), '이/가')} 필요합니다. 월요일에 회복됩니다.` };
  if (f.ap) s.agency.ap -= f.ap;
  if (f.cost) post(s, `event:${it.id}`, p ? '선수 관리비' : '행사·후원', -f.cost, it.title, p?.id);
  const odds = f.p === undefined ? 1 : clamp(f.p + (team ? (clubRel(s, team) - 50) / 200 : 0) + s.agency.reputation / 500, 0.1, 0.92);
  const good = chance(s, odds) && (!f.act || doAct(s, f.act, p)), [text, x] = good ? [o[2], f] : o[5] ?? [o[2], f];
  const out: EvFx = { ...x }; if (p) out.t = trustOf(p, o, x);
  if (p) { if (out.t) addTrust(p, out.t); if (x.deal) addDealSat(p, x.deal); if (x.club) addClubSat(p, x.club); if (x.play) addSat(p, 'play', x.play); if (x.career) addSat(p, 'career', x.career); if (x.fame) p.fame = clamp(p.fame + x.fame, 0, 100); }
  if (x.rel) addClubRel(s, team, x.rel, it.title);
  if (x.rep) addReputation(s, x.rep);
  if (x.all) for (const q of clients(s)) addTrust(q, x.all);
  if (x.next && p) E(s).due.push({ e: x.next[0], pid: p.id, on: addDays(s.date, x.next[1]) });
  if (good && x.news) addNews(s, p ? '선수' : '에이전시', p ? `${p.name}, ${x.news}` : `${s.agency.name}, ${x.news}`, text, { ...(p ? { playerId: p.id } : {}), mine: true, ev: talkEvent(kind) });
  const list = NAME.filter(([k]) => out[k] && !(k === 'rel' && !team)).map(([k, n]) => `${n} ${(out[k] as number) > 0 ? '+' : ''}${out[k] as number}`);
  return done(`${text}${list.length ? ` (${list.join(', ')})` : ''}`);
}
