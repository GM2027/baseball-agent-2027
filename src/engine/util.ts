import type { GameState, NewsCategory, Player, NewsItem } from './types';
import { OFFICES } from './data/config';

type Rng = { rng: number };

/** 저장되는 시드 기반 난수 (mulberry32). 같은 세이브는 항상 같은 결과를 낸다. */
export function rnd(s: Rng): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const range = (s: Rng, lo: number, hi: number) => lo + rnd(s) * (hi - lo);
export const int = (s: Rng, lo: number, hi: number) => Math.floor(range(s, lo, hi + 1));
export const chance = (s: Rng, p: number) => rnd(s) < p;
export const pick = <T>(s: Rng, a: readonly T[]): T => a[Math.floor(rnd(s) * a.length)];
export function gauss(s: Rng, mean: number, sd: number): number {
  const u = Math.max(1e-9, rnd(s));
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd(s));
}
export function shuffle<T>(s: Rng, a: readonly T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(s) * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 문자열 해시 → 0~1. 난수 상태를 소비하지 않는 고정 편차에 사용한다. */
export function hash01(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export const nextId = (s: { seq: number }, prefix: string) => `${prefix}${++s.seq}`;

/* ---------- 날짜 ---------- */
const DAY = 86400000;
const toMs = (d: string) => Date.parse(d + 'T00:00:00Z');
const fromMs = (n: number) => new Date(n).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fromMs(toMs(d) + n * DAY);
export const diffDays = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY);
/** 0=일 … 6=토 */
export const weekday = (d: string) => new Date(toMs(d)).getUTCDay();
export const addYears = (d: string, n: number) =>
  `${Number(d.slice(0, 4)) + n}${d.slice(4) === '-02-29' ? '-02-28' : d.slice(4)}`;
/** 한 달 뒤 같은 날. 없는 날짜면 그달의 마지막 날 */
export function addMonth(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10);
}
export const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const fmtShort = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
export const fmtDate = (d: string) => `${Number(d.slice(0, 4))}년 ${fmtShort(d)}`;

/* ---------- 금액 (만원) ---------- */
export function won(v: number): string {
  const n = Math.abs(Math.round(v));
  if (!n) return '0원';
  const e = Math.floor(n / 10000);
  const m = n % 10000;
  const body = e && m ? `${e.toLocaleString()}억 ${m.toLocaleString()}만` : e ? `${e.toLocaleString()}억` : `${m.toLocaleString()}만`;
  return `${v < 0 ? '-' : ''}${body} 원`;
}
/** 계약 금액을 읽기 좋은 단위로 반올림 */
export function tidy(v: number): number {
  const step = v >= 100000 ? 1000 : v >= 10000 ? 500 : v >= 3000 ? 100 : 50;
  return Math.max(0, Math.round(v / step) * step);
}

/* ---------- 조회 ---------- */
export const ageOf = (s: { year: number }, p: Player) => s.year - p.birthYear;
/** 국내 또는 해외 소속 구단 id */
/** 인센티브를 모두 달성했을 때의 계약 총액 */
/** 한 해에 받을 수 있는 인센티브 합계: 출장, 성적, 수상, 우승 */
export const incOf = (o: { incentive: number; perf?: number; honor?: number; ring?: number }) => o.incentive + (o.perf ?? 0) + (o.honor ?? 0) + (o.ring ?? 0);
export const dealTotal = (o: { salary: number; bonus: number; incentive: number; perf?: number; honor?: number; ring?: number }, years: number) => (o.salary + incOf(o)) * years + o.bonus;
/** 군 복무 중인지 */
export const onDuty = (s: { date: string }, p: Pick<Player, 'duty'>) => !!p.duty?.until && p.duty.until > s.date;
export const clubOf = (p: Player) => p.teamId ?? p.overseas ?? null;
export const isPitcher = (p: { pos: string }) => p.pos === 'SP' || p.pos === 'RP';
export const clients = (s: GameState) => Object.values(s.players).filter((p) => p.agencyId === 'me' && p.status !== '은퇴');
/** 전담팀 실력. 사무실 등급에 따라 자동으로 정해진다. */
export const teamSkill = (s: { agency: { office: number } }) => OFFICES[s.agency.office].team;

/** 한글 조사. 받침 유무에 따라 고른다. 예: josa('김민수', '이/가') → 김민수가 */
export function josa(word: string, pair: string): string {
  const [a, b] = pair.split('/');
  // 숫자는 읽는 소리의 받침을 따른다: 영, 일, 삼, 육, 칠, 팔
  const num = '영일이삼사오육칠팔구'[Number(word.at(-1)! >= '0' && word.at(-1)! <= '9' ? word.at(-1) : NaN)];
  const c = (num ?? word).charCodeAt(num ? 0 : word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return word + b;
  const jong = (c - 0xac00) % 28;
  if (a === '으로') return word + (jong === 0 || jong === 8 ? b : a);
  return word + (jong ? a : b);
}

export function addNews(
  s: GameState, category: NewsCategory, title: string, body: string,
  opt: { playerId?: string; teamId?: string; mine?: boolean; ev?: NewsItem['ev']; nt?: string } = {},
) {
  const mine = opt.mine ?? (opt.playerId ? s.players[opt.playerId]?.agencyId === 'me' : false);
  s.news.unshift({ id: nextId(s, 'n'), date: s.date, category, title, body, playerId: opt.playerId, teamId: opt.teamId, mine, read: false, ...(opt.ev ? { ev: opt.ev } : {}), ...(opt.nt ? { nt: opt.nt } : {}) });
  if (s.news.length > 400) s.news.length = 400;
}

export function addReputation(s: GameState, v: number) {
  const cur = s.agency.reputation;
  const next = v > 0 ? cur + v * 0.65 * (1 + s.legacy.grade * 0.03) * (1 - cur / 108) ** 2 : cur + v;
  s.agency.reputation = Math.round(clamp(next, 0, 100) * 10) / 10;
}
/** 한 해에 여러 신인을 맡으면 뒤로 갈수록 화제가 줄어든다. k는 올해 먼저 나온 우리 선수 수 */
export const rookieFade = (k: number) => 1 / (1 + k * 0.25);
export function addTrust(p: Player, v: number) {
  p.trust = clamp(Math.round((p.trust + v) * 10) / 10, 0, 100);
}
