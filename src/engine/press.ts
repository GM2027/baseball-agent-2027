/**
 * 언론 대응과 기자회견. 실제로 일어난 일과 저장된 수치에서만 취재가 시작된다.
 * 확인된 사실, 언론의 추측, 공식 발표를 나눠 보여 주며, 우리가 고르기 전에는 아무것도 발표하지 않는다.
 */
import { gain } from './skill';
import type { GameState, NewsItem, Player, Press, PressKind } from './types';
import { LAST, PRESS, TONES, type Question, type Tone } from './data/press';
import { teamName } from './data/teams';
import { addClubRel, clubRel } from './desk';
import { addClubSat } from './relations';
import { leagueOf } from './data/overseas';
import type { Result } from './recruiting';
import { addDays, addNews, addReputation, addTrust, clamp, clients, diffDays, hash01, josa, nextId } from './util';

/** 밸런스 설정값: 동시에 받는 취재 수, 회사 전체와 선수별 간격, 답할 기한 */
export const PRESSES = { max: 2, gap: 12, each: 60, days: 9, keep: 30 };
export const mediaOf = (s: GameState) => s.agency.media ?? 50;
export const mediaName = (v: number) => (v >= 75 ? '매우 우호적' : v >= 58 ? '우호적' : v >= 42 ? '보통' : v >= 25 ? '비판적' : '매우 비판적');
export const addMedia = (s: GameState, v: number) => { s.agency.media = Math.round(clamp(mediaOf(s) + v, 0, 100) * 10) / 10; };
export const openPress = (s: GameState) => (s.press ?? []).filter((x) => !x.end);
export const pressAt = (s: GameState, id: string) => s.press?.find((x) => x.id === id);
const clubOf = (p: Player) => p.teamId ?? p.overseas ?? undefined;

/** 매월 1일: 언론 평가는 보통으로 돌아가며, 명성에 아주 조금 영향을 준다 */
export function monthlyPress(s: GameState) {
  if (s.agency.media === undefined) return;
  addReputation(s, (mediaOf(s) - 50) / 300); addMedia(s, (50 - mediaOf(s)) * 0.05);
}

/* ---------- 취재가 시작되는 일 ---------- */
/** 오늘 실제로 나온 소식 가운데 기자들이 물어볼 만한 것 */
const FROM: { k: PressKind; re: RegExp; cat: NewsItem['category']; b: Press['b']; big?: true; t: (n: string) => string }[] = [
  { k: 'deal', re: /^\[대형 FA\].*계약$/, cat: '계약', b: '공식 발표', big: true, t: (n) => `${n}의 대형 계약에 취재 요청이 몰렸습니다` },
  { k: 'abroad', re: /해외 진출 포스팅 공시$/, cat: '계약', b: '공식 발표', big: true, t: (n) => `${n}의 해외 진출 도전에 관심이 쏠립니다` },
  { k: 'extend', re: /다년 계약 협상 결렬$/, cat: '계약', b: '확인된 사실', t: (n) => `${n}의 다년 계약이 무산된 이유를 묻습니다` },
  { k: 'trade', re: /, 트레이드로 .*행$/, cat: '계약', b: '공식 발표', t: (n) => `${n}의 트레이드에 대한 입장을 묻습니다` },
  { k: 'rookie', re: /라운드 \d+순위로 .* 지명$/, cat: '드래프트', b: '공식 발표', t: (n) => `지명받은 ${n}에 대한 취재 요청입니다` },
  { k: 'comeback', re: /, 부상 회복$/, cat: '부상', b: '확인된 사실', t: (n) => `돌아온 ${n}의 상태를 묻습니다` },
  { k: 'retire', re: /, 은퇴 선언$/, cat: '선수', b: '공식 발표', t: (n) => `은퇴하는 ${n}의 이야기를 듣고 싶어 합니다` },
];
function add(s: GameState, p: Player, k: PressKind, x: Pick<Press, 'b' | 't' | 'x' | 'big'>): Press | null {
  const l = s.press ?? [], last = l[0];
  // 큰 계약과 해외 진출은 간격과 상관없이 취재가 온다
  if (l.some((y) => y.pid === p.id && (!y.end || (diffDays(y.d, s.date) < PRESSES.each && (!x.big || y.k === k)))) || (!x.big && (openPress(s).length >= PRESSES.max || (last && diffDays(last.d, s.date) < PRESSES.gap)))) return null;
  const y: Press = { id: nextId(s, 'q'), k, pid: p.id, tid: clubOf(p), d: s.date, due: addDays(s.date, PRESSES.days), ...x };
  if (!y.big) delete y.big;
  s.press = [y, ...l];
  return y;
}
/** 매일: 오늘 소식에서 취재 요청을 만들고, 기한이 지난 요청을 닫는다. 특별한 취재만 날짜를 멈출 소식으로 돌려준다 */
export function dailyPress(s: GameState): string[] {
  const out: string[] = [];
  for (const y of openPress(s)) if (y.due < s.date) { y.end = s.date; y.res = '답하지 않고 지나갔습니다.'; addMedia(s, -1); }
  for (const n of s.news) {
    if (n.date !== s.date) break;
    const p = n.playerId ? s.players[n.playerId] : undefined, R = n.mine && p && FROM.find((r) => r.cat === n.category && r.re.test(n.title));
    if (!p || !R || (p.agencyId !== 'me' && R.k !== 'retire') || (!R.big && R.k !== 'retire' && p.fame < 20 && hash01(p.id + s.date) < 0.6)) continue;
    if (add(s, p, R.k, { b: R.b, big: R.big, t: R.t(p.name), x: `근거가 된 소식: ${n.title}` }) && R.big) out.push(`${p.name} 취재 요청`);
  }
  const l = s.press ?? [], done = l.filter((y) => y.end); if (done.length > PRESSES.keep) { const cut = new Set(done.slice(PRESSES.keep)); s.press = l.filter((y) => !cut.has(y)); }
  return out;
}
/** 월요일: 진행 중인 일에 대한 언론의 추측. 추측이라고 분명히 적는다 */
export function weeklyPress(s: GameState) {
  for (const p of clients(s)) {
    if (p.fame < 15 || p.duty?.until || hash01(`${p.id}${s.date}press`) > 0.12) continue;
    const n = s.negotiations.find((x) => x.playerId === p.id && x.status === '진행'), home = n?.offers.filter((o) => !leagueOf(o.teamId)).length ?? 0, away = n?.offers.some((o) => leagueOf(o.teamId));
    if (n?.kind === 'FA' && home >= 2) add(s, p, 'fa', { b: '언론의 추측', t: `${p.name}, 여러 구단이 관심을 보인다는 보도`, x: '구단 이름과 금액은 확인되지 않은 추측입니다. 실제 제안은 계약 협상 화면에 있습니다.' });
    else if (n && away) add(s, p, 'abroad', { b: '언론의 추측', t: `${p.name}, 해외로 떠날 수 있다는 보도`, x: '해외 구단과 이야기하고 있지만 정해진 계약은 없습니다.' });
    else if (p.teamId && p.rel && p.rel.club < 33) add(s, p, 'conflict', { b: '언론의 추측', t: `${josa(p.name, '과/와')} 구단의 사이가 멀어졌다는 보도`, x: `선수의 구단 만족도가 ${Math.round(p.rel.club)}까지 내려갔습니다. 갈등이 확정됐다는 보도는 추측입니다.` });
    else if (p.teamId && s.works?.some((w) => !w.end && w.k === 'trade' && w.pid === p.id)) add(s, p, 'rumor', { b: '언론의 추측', t: `${p.name}의 트레이드 가능성을 다룬 보도`, x: '구단이 트레이드를 결정한 사실은 없습니다.' });
  }
}

/* ---------- 대응 ---------- */
export type PressAct = 'talk' | 'check' | 'state' | 'fix' | 'conf' | 'joint' | 'hold';
export function pressActs(s: GameState, y: Press): { id: PressAct; label: string; hint: string; block?: string; primary?: true }[] {
  if (y.end) return [];
  const ap = s.agency.ap < 1 ? { block: '활동력 부족' } : {}, p = s.players[y.pid], mine = p.agencyId === 'me', rel = clubRel(s, y.tid);
  return [
    { id: 'conf', label: '기자회견 개최', hint: '활동력 1. 질문 세 개에 직접 답합니다', primary: true, ...ap },
    { id: 'state', label: '공식 입장 발표', hint: '짧은 입장문을 냅니다. 효과는 작고 위험도 작습니다' },
    ...(y.b === '언론의 추측' ? [{ id: 'fix' as const, label: '사실관계 정정', hint: '추측을 바로잡습니다', ...(y.chk ? {} : { block: '먼저 사실을 확인해야 함' }) }] : []),
    ...(y.tid && mine ? [{ id: 'joint' as const, label: '구단과 공동 발표', hint: '활동력 1. 구단과의 관계가 좋아집니다', ...(rel < 50 ? { block: '구단 관계 50부터' } : ap) }] : []),
    { id: 'talk', label: '선수와 사전 면담', hint: '활동력 1. 답변이 선수의 뜻과 어긋나도 이해해 줍니다', ...(y.met ? { block: '면담함' } : mine ? ap : { block: '이미 회사를 떠난 선수' }) },
    { id: 'check', label: '추가 확인 후 발표', hint: '활동력 1. 사실관계를 말할 때 신뢰를 얻습니다', ...(y.chk ? { block: '확인함' } : ap) },
    { id: 'hold', label: '공식 입장 보류', hint: '답하지 않고 마칩니다. 언론 평가가 조금 내려갑니다' },
  ];
}
interface Fx { trust: number; media: number; rel: number; rep: number; fame: number }
const zero = (): Fx => ({ trust: 0, media: 0, rel: 0, rep: 0, fame: 0 });
/** 답변의 효과. 성격, 사전 면담, 사실 확인, 구단 만족도에 따라 달라져 언제나 좋은 답은 없다 */
export function toneFx(p: Player, y: Press, t: Tone): Fx {
  const bold = p.personality === '야심' || p.personality === '다혈질', calm = p.personality === '신중' || p.personality === '의리', f: Fx = {
    신중: { trust: bold ? -0.6 : calm ? 0.9 : 0.4, media: -0.4, rel: 0.3, rep: 0.1, fame: 0 },
    '선수 권익': { trust: bold ? 1.8 : 1, media: 0.8, rel: -1.4, rep: 0, fame: 0.6 },
    '구단 협력': { trust: (p.rel?.club ?? 50) < 40 ? -1 : 0.4, media: 0.3, rel: 1.4, rep: 0.1, fame: 0 },
    사실관계: y.chk ? { trust: 0.4, media: 1.8, rel: 0, rep: 0.2, fame: 0.2 } : { trust: 0, media: -0.8, rel: -0.3, rep: -0.1, fame: 0 },
    비공개: { trust: calm ? 1.2 : 0.3, media: -1.4, rel: 0.2, rep: 0, fame: -0.2 },
  }[t];
  if (y.met && f.trust < 0) f.trust *= 0.3;
  return f;
}
const NAME: Record<keyof Fx, string> = { trust: '신뢰도', media: '언론 평가', rel: '구단 관계', rep: '명성', fame: '인지도' };
function finish(s: GameState, y: Press, f: Fx, how: string, title: string, body: string): string {
  const p = s.players[y.pid], r = (v: number) => Math.round(v * 10) / 10, k = y.big ? 1.5 : 1, x: Fx = { trust: p.agencyId === 'me' ? r(clamp(f.trust, -3, 4)) : 0, media: r(clamp(f.media * k, -6, 6)), rel: y.tid ? r(clamp(f.rel, -3, 3)) : 0, rep: r(f.rep * k), fame: Math.round(f.fame * k) };
  if (x.trust) addTrust(p, x.trust); addMedia(s, x.media); if (x.rel) addClubRel(s, y.tid, x.rel, `${p.name} ${how}`); if (x.rep) addReputation(s, x.rep); if (x.fame) p.fame = clamp(Math.round(p.fame + x.fame), 0, 100);
  const l = (Object.keys(x) as (keyof Fx)[]).filter((a) => x[a]).map((a) => `${NAME[a]} ${x[a] > 0 ? '+' : ''}${x[a]}`);
  gain(s, 'brand', y.big ? 4 : 2);
  y.end = s.date; y.res = `${how}${l.length ? ` (${l.join(', ')})` : ''}`; y.art = { t: title, x: body };
  addNews(s, '에이전시', title, body, { playerId: p.id, mine: true, ev: y.conf || y.big ? 'press_conference' : 'broadcast_interview' });
  return y.res;
}
export function actPress(s: GameState, id: string, a: PressAct): Result {
  const y = pressAt(s, id), p = y && s.players[y.pid], o = y && pressActs(s, y).find((x) => x.id === a);
  if (!y || !p || y.end) return { ok: false, msg: '이미 끝난 취재입니다.' };
  if (!o) return { ok: false, msg: '지금은 고를 수 없습니다.' };
  if (o.block) return { ok: false, msg: o.block };
  const N = PRESS[y.k].name;
  if (a === 'hold') { y.end = s.date; y.res = '공식 입장을 내지 않았습니다. (언론 평가 -0.8)'; addMedia(s, -0.8); return { ok: true, msg: y.res }; }
  if (a === 'state') return { ok: true, msg: finish(s, y, { ...zero(), trust: 0.4, media: 0.6, rep: 0.1 }, '공식 입장 발표', `${s.agency.name}, ${p.name} 관련 공식 입장`, `${N}에 관해 “선수에게 가장 좋은 결정을 하겠다. 정해지는 대로 알리겠다”고 밝혔다.`) };
  if (a === 'fix') return { ok: true, msg: finish(s, y, { ...zero(), trust: 0.6, media: 1.6, rep: 0.2 }, '사실관계 정정', `${s.agency.name}, ${p.name} 보도 사실관계 정정`, `“${y.x}”라고 설명했다.`) };
  s.agency.ap--;
  if (a === 'talk') { y.met = true; addTrust(p, 0.5); return { ok: true, msg: `${josa(p.name, '과/와')} 어떤 이야기를 할지 미리 맞췄습니다.` }; }
  if (a === 'check') { y.chk = true; return { ok: true, msg: `사실을 확인했습니다. ${y.x}` }; }
  if (a === 'joint') { addClubSat(p, 2); return { ok: true, msg: finish(s, y, { ...zero(), trust: 0.3, media: 0.8, rel: 2, rep: 0.1 }, '구단과 공동 발표', `${s.agency.name}·${teamName(y.tid)}, ${p.name} 관련 공동 발표`, `${N}에 관해 양측이 같은 뜻을 확인했다고 밝혔다.`) }; }
  y.conf = []; return { ok: true, msg: '기자회견을 시작합니다.' };
}

/* ---------- 기자회견 ---------- */
export const questions = (y: Press): Question[] => [...PRESS[y.k].q, LAST[Math.floor(hash01(y.id) * LAST.length)]];
export const attendees = (s: GameState, y: Press): string[] => [`${s.agent.name} 에이전트`, ...(s.players[y.pid].agencyId === 'me' && y.met ? [`${s.players[y.pid].name} 선수`] : []), '취재 기자단'];
/** 답변하거나(번호) 답변을 보류한다(-1). 마지막 질문에 답하면 결과와 기사가 나온다 */
export function answer(s: GameState, id: string, i: number): Result {
  const y = pressAt(s, id); if (!y || !y.conf || y.end) return { ok: false, msg: '진행 중인 기자회견이 아닙니다.' };
  const l = questions(y), q = l[y.conf.length]; if (!q || (i !== -1 && !q.a[i])) return { ok: false, msg: '답변을 다시 고르세요.' };
  y.conf.push(i);
  if (y.conf.length < l.length) return { ok: true, msg: '' };
  const p = s.players[y.pid], f = zero(), said = y.conf.map((n, j) => l[j].a[n]).filter((x): x is [Tone, string] => !!x), used = said.map(([t]) => t);
  for (const t of used) { const x = toneFx(p, y, t); for (const k of Object.keys(f) as (keyof Fx)[]) f[k] += x[k]; }
  f.media -= (l.length - said.length) * 1.2;
  // 같은 태도만 되풀이하면 준비한 말만 한다는 평을 듣는다
  if (used.length === 3 && new Set(used).size === 1) f.media -= 1.5;
  if (said.length) { f.fame += 0.6; f.rep += 0.1; }
  const top = [...new Set(used)].sort((a, b) => used.filter((x) => x === b).length - used.filter((x) => x === a).length)[0];
  return { ok: true, msg: finish(s, y, f, '기자회견', `${s.agency.name}, ${p.name} ${PRESS[y.k].name} 기자회견`, said.length ? `${s.agent.name} 에이전트는 ${TONES[top]} 답했다. ${said.map(([, x]) => `“${x}”`).join(' ')}` : '모든 질문에 답변을 보류했다.') };
}
/** 답변 하나에 대한 기자단의 반응. 실제 효과와 같은 방향이다 */
export function reaction(p: Player, y: Press, i: number, n: number): string {
  if (n < 0) return '기자들이 아쉬워하며 다음 질문으로 넘어갑니다.';
  const m = toneFx(p, y, questions(y)[i].a[n][0]).media;
  return m >= 1 ? '기자들이 고개를 끄덕이며 받아 적습니다.' : m >= 0 ? '카메라 셔터 소리가 이어집니다.' : m > -1 ? '기자들이 조금 더 자세한 답을 바라는 눈치입니다.' : '회견장이 술렁입니다.';
}
