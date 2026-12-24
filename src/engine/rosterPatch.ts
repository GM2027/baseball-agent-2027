/**
 * 로스터 패치: 실제 또는 사용자 제작 로스터를 진행 중인 게임에 적용한다.
 * - id 또는 (match.teamId + match.name)으로 기존 선수를 찾아 지정한 값만 바꾼다.
 * - 찾을 조건이 없으면(match·id 생략) 새 선수를 추가한다.
 * 하나라도 잘못된 항목이 있으면 아무것도 바꾸지 않는다.
 */
import type { GameState, Position, Ratings } from './types';
import { clubBase, TEAM, TEAMS, type ClubNames } from './data/teams';
import { MIN_SALARY } from './data/config';
import { contract, makePlayer } from './playerGen';
import { calcOvr, ratingKeys } from './value';
import { clamp } from './util';
import { assignFaces } from './faces';
import { refreshValue } from './market';

export interface PatchPlayer {
  id?: string;
  match?: { teamId: string; name: string };
  name?: string; age?: number; nationality?: string; pos?: Position; teamId?: string; hand?: string;
  ratings?: Record<string, number>; pot?: number; salary?: number; endYear?: number; fame?: number; service?: number; photo?: string;
}
/** 이름과 로고는 따로 바꿀 수 있다. logo를 빈 문자열로 적으면 원래 로고로 돌아간다 */
export interface PatchTeam { id: string; name?: string; short?: string; logo?: string }
export interface RosterPatch { type: 'baseball-agent-roster'; name?: string; teams?: PatchTeam[]; players: PatchPlayer[] }

/** 구단 이름과 로고를 확인해 저장할 형태로 바꾼다. 짧은 이름을 비우면 이름의 마지막 낱말을 쓴다 */
function patchClubs(state: GameState, teams: PatchTeam[]): { names: ClubNames; n: number; logos: Record<string, string>; ln: number } {
  const now: ClubNames = Object.fromEntries(TEAMS.map((t) => [t.id, state.clubNames?.[t.id] ?? clubBase(t.id)]));
  const logos = { ...state.clubLogos };
  let n = 0, ln = 0;
  teams.forEach((x, i) => {
    const at = `${i + 1}번째 구단`;
    if (!x || !TEAM[x.id]) throw new Error(`${at}: 알 수 없는 구단 코드 ${x?.id ?? ''}`);
    if (x.logo !== undefined) {
      if (typeof x.logo !== 'string' || (x.logo && !/^data:image\/(png|jpeg|webp);base64,/.test(x.logo))) throw new Error(`${at}(${x.id}): 로고는 ZIP의 logos 폴더에 넣은 png, jpg, webp 이미지여야 합니다.`);
      if ((logos[x.id] ?? '') !== x.logo) ln++;
      if (x.logo) logos[x.id] = x.logo; else delete logos[x.id];
    }
    if (x.name === undefined && x.short === undefined && x.logo !== undefined) return;
    const name = x.name === undefined && x.short !== undefined ? now[x.id].name : typeof x.name === 'string' ? x.name.trim().replace(/\s+/g, ' ') : '', short = x.short === undefined ? name.split(' ').at(-1)! : typeof x.short === 'string' ? x.short.trim() : '';
    if (!name || name.length > 20) throw new Error(`${at}(${x.id}): 이름은 1~20자여야 합니다.`);
    if (!short || short.length > 10) throw new Error(`${at}(${x.id}): 짧은 이름(short)은 1~10자여야 합니다.`);
    if (now[x.id].name !== name || now[x.id].short !== short) n++;
    now[x.id] = { name, short };
  });
  for (const k of ['name', 'short'] as const) if (new Set(Object.values(now).map((t) => t[k])).size !== TEAMS.length) throw new Error('같은 이름을 쓰는 구단이 있습니다. 구단마다 name과 short를 다르게 적어 주세요.');
  return { names: now, n, logos, ln };
}

const POS = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

export function applyRosterPatch(state: GameState, raw: unknown, opt: { create?: boolean } = {}): { state: GameState; updated: number; added: number; clubs: number; logos: number } {
  const patch = raw as RosterPatch;
  if (patch?.type !== 'baseball-agent-roster' || !Array.isArray(patch.players ?? []) || !Array.isArray(patch.teams ?? []) || !(patch.players || patch.teams)) throw new Error('로스터 패치 파일이 아닙니다.');
  const s = structuredClone(state);
  let updated = 0, added = 0, clubs = 0, logos = 0;
  if (patch.teams?.length) { const r = patchClubs(s, patch.teams); clubs = r.n; logos = r.ln; if (r.n) s.clubNames = r.names; if (r.ln) { if (Object.keys(r.logos).length) s.clubLogos = r.logos; else delete s.clubLogos; } }
  (patch.players ?? []).forEach((x, i) => {
    const at = `${i + 1}번째 선수${x?.name ? `(${x.name})` : ''}`;
    const num = (v: unknown, lo: number, hi: number, label: string) => {
      if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi)) throw new Error(`${at}: ${label} 값은 ${lo}~${hi}여야 합니다.`);
    };
    if (!x || typeof x !== 'object') throw new Error(`${at}: 형식이 잘못됐습니다.`);
    if (x.pos !== undefined && !POS.includes(x.pos)) throw new Error(`${at}: 알 수 없는 포지션 ${x.pos}`);
    if (x.teamId !== undefined && !TEAM[x.teamId]) throw new Error(`${at}: 알 수 없는 구단 ${x.teamId}`);
    if (x.name !== undefined && (typeof x.name !== 'string' || !x.name.trim() || x.name.length > 30)) throw new Error(`${at}: 이름이 잘못됐습니다.`);
    if (x.photo !== undefined && !/^(https:\/\/|data:image\/)/.test(x.photo)) throw new Error(`${at}: 사진은 https 주소 또는 이미지 데이터여야 합니다.`);
    num(x.age, 15, 50, '나이'); num(x.pot, 20, 99, '잠재력'); num(x.salary, MIN_SALARY, 1000000, '연봉');
    num(x.endYear, s.year, s.year + 10, '계약 종료 연도'); num(x.fame, 0, 100, '인지도'); num(x.service, 0, 25, '1군 시즌');
    let p = x.id ? s.players[x.id] : x.match ? Object.values(s.players).find((q) => q.teamId === x.match!.teamId && q.name === x.match!.name) : undefined;
    // 새 게임에서는 선수 id가 다른 게임의 것이므로, 맞는 프로 선수가 없으면 새로 추가한다
    const full = x.name && x.pos && x.teamId && x.age !== undefined, arm = (v?: string) => v === 'SP' || v === 'RP';
    if (opt.create && x.id && !full) throw new Error(`${at}: 새 게임에 적용할 때는 name, pos, teamId, age가 모두 필요합니다.`);
    if (opt.create && full && (p?.status !== '프로' || (!x.ratings && arm(x.pos) !== arm(p.pos)))) p = undefined;
    else if ((x.id || x.match) && !p) throw new Error(`${at}: 대상 선수를 찾을 수 없습니다.`);
    if (!p) {
      if (!x.name || !x.pos || !x.teamId || x.age === undefined) throw new Error(`${at}: 새 선수에는 name, pos, teamId, age가 필요합니다.`);
      p = makePlayer(s, new Set(), { pos: x.pos, age: x.age, ovr: 55, teamId: x.teamId });
      p.contract = contract(x.teamId, '연봉', x.salary ?? MIN_SALARY, s.year, x.endYear ?? s.year, s.date);
      s.players[p.id] = p;
      added++;
    } else updated++;
    if (x.pos && x.pos !== p.pos) {
      const pit = (v: string) => v === 'SP' || v === 'RP';
      if (pit(x.pos) !== pit(p.pos) && !x.ratings) throw new Error(`${at}: 투수와 야수를 바꿀 때는 ratings가 필요합니다.`);
      if (pit(x.pos) !== pit(p.pos)) p.ratings = {} as Ratings;
      p.pos = x.pos;
    }
    if (x.name) p.name = x.name.trim();
    if (x.age !== undefined) p.birthYear = s.year - x.age;
    if (x.nationality && x.nationality !== p.nationality) {
      const home = (n: string) => n === '대한민국';
      if (home(x.nationality) !== home(p.nationality)) { p.agencyId = home(x.nationality) ? null : 'overseas'; p.agent = null; delete p.faceId; delete p.rivalBid; }
      p.nationality = String(x.nationality);
    }
    if (x.hand) p.hand = String(x.hand);
    if (x.photo) p.photo = x.photo;
    if (x.fame !== undefined) p.fame = x.fame;
    if (x.service !== undefined) { p.service = x.service; p.faService = Math.min(x.service, 8); }
    if (x.ratings) {
      const r = p.ratings as unknown as Record<string, number>;
      const keys = ratingKeys(p).map(([k]) => k);
      for (const [k, v] of Object.entries(x.ratings)) {
        if (!keys.includes(k)) throw new Error(`${at}: ${p.pos} 포지션에 없는 능력치 ${k}`);
        num(v, 20, 99, k);
        r[k] = v;
      }
      const miss = keys.filter((k) => r[k] === undefined);
      if (miss.length) throw new Error(`${at}: 능력치 ${miss.join(', ')}이(가) 없습니다.`);
      const was = p.ovr;
      p.ovr = Math.round(calcOvr(p.pos, p.ratings));
      // 편집으로 바뀐 만큼은 성장으로 보이지 않게 한다
      if (p.lastOvr !== undefined) p.lastOvr += p.ovr - was;
      delete p.yr;
    }
    p.pot = clamp(x.pot ?? p.pot, p.ovr, 99);
    if (x.teamId && p.status === '프로') { p.teamId = x.teamId; if (p.contract) p.contract.teamId = x.teamId; }
    if (p.contract) {
      if (x.salary !== undefined) p.contract.salary = Math.round(x.salary);
      if (x.endYear !== undefined) p.contract.endYear = x.endYear;
    }
    refreshValue(s, p);
  });
  assignFaces(s);
  return { state: s, updated, added, clubs, logos };
}
/** 적용 결과에서 구단 부분을 알리는 말 */
export const clubText = (r: { clubs: number; logos: number }) => [r.clubs && `구단 이름 ${r.clubs}곳`, r.logos && `구단 로고 ${r.logos}곳`].filter(Boolean).join(', ');

/** 비공개 값을 뺀 패치. 편집 모드가 꺼져 있을 때 쓴다. hid는 뺀 값이 있었는지 */
export function dropHidden(patch: RosterPatch): { patch: RosterPatch; hid: boolean } {
  if (!patch.players) return { hid: false, patch: { ...patch, players: [] } };
  return { hid: patch.players.some((p) => p?.pot !== undefined), patch: { ...patch, players: patch.players.map(({ pot: _, ...p }) => p) } };
}
/** 현재 로스터를 패치 형식으로 내보낸다. 비공개인 잠재력은 편집 모드에서만 넣는다. */
export function exportRoster(s: GameState, hidden = false): RosterPatch {
  return {
    type: 'baseball-agent-roster', name: `${s.year} 로스터`,
    teams: TEAMS.map((t) => ({ id: t.id, ...(s.clubNames?.[t.id] ?? clubBase(t.id)) })),
    players: Object.values(s.players).filter((p) => p.status === '프로').map((p) => ({
      id: p.id, name: p.name, age: s.year - p.birthYear, nationality: p.nationality, pos: p.pos, teamId: p.teamId!, hand: p.hand,
      ratings: Object.fromEntries(Object.entries(p.ratings).map(([k, v]) => [k, Math.round(v as number)])), ...(hidden ? { pot: p.pot } : {}), fame: p.fame, service: p.service,
      ...(p.contract ? { salary: p.contract.salary, ...(p.contract.endYear >= s.year ? { endYear: p.contract.endYear } : {}) } : {}),
    })),
  };
}
