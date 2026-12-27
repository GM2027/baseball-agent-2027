/**
 * 로스터 패치: 실제 또는 사용자 제작 로스터를 진행 중인 게임에 적용한다.
 * - id 또는 (match.teamId + match.name)으로 기존 선수를 찾아 지정한 값만 바꾼다.
 * - 찾을 조건이 없으면(match·id 생략) 새 선수를 추가한다.
 * 하나라도 잘못된 항목이 있으면 아무것도 바꾸지 않는다.
 */
import type { GameState, Player, Position, Ratings } from './types';
import { leave } from './recruiting';
import { fillRivals } from './rivals';
import { FUT_BASE, clubBase, LEAGUE_NAMES, TEAM, TEAMS, type ClubNames } from './data/teams';
import { isOpen, LEAGUES, OVERSEAS } from './data/overseas';
import { ABROAD_ALL, ALL_BASE } from './data/farm';
import { INDIE_BASE, INDIE_IDS } from './data/indie';
import { MIN_SALARY } from './data/config';
import { contract, makePlayer } from './playerGen';
import { calcOvr, ratingKeys } from './value';
import { clamp } from './util';
import { assignFaces } from './faces';
import { refreshValue } from './market';

export interface PatchPlayer {
  /** true면 이 선수를 로스터에서 뺀다 */
  remove?: boolean;
  /** 새 선수의 능력을 한 숫자로 적을 때. ratings가 있으면 쓰지 않는다 */
  ovr?: number;
  id?: string;
  match?: { teamId: string; name: string };
  name?: string; age?: number; nationality?: string; pos?: Position; teamId?: string; hand?: string;
  ratings?: Record<string, number>; pot?: number; salary?: number; endYear?: number; fame?: number; service?: number; photo?: string;
}
/** 이름과 로고는 따로 바꿀 수 있다. logo를 빈 문자열로 적으면 원래 로고로 돌아간다 */
export interface PatchTeam { id: string; name?: string; short?: string; logo?: string; /** 국내 구단만 */ stadium?: string; city?: string; /** 상징 색 */ color?: string }
/** 경쟁 에이전시. id 대신 지금 이름(match)으로도 찾는다 */
export interface PatchAgency { id?: string; match?: string; name?: string; logo?: string }
export interface RosterPatch { type: 'baseball-agent-roster'; name?: string; leagues?: { id: string; name?: string; logo?: string }[]; agencies?: PatchAgency[]; teams?: PatchTeam[]; overseas?: PatchTeam[]; indie?: PatchTeam[]; players: PatchPlayer[] }
export interface ClubCounts { clubs: number; logos: number; parks: number; leagues: number; agencies: number }

const abroadOf = (s: GameState) => Object.fromEntries(ABROAD_ALL.map((c, i) => [c.id, s.labels?.abroad?.[c.id] ?? { ...ALL_BASE[i] }]));
const futOf = (s: GameState) => Object.fromEntries(FUT_BASE.map(({ id, ...x }) => [id, { ...x, ...s.labels?.fut?.[id] }]));
const indieOf = (s: GameState) => Object.fromEntries(INDIE_IDS.map((id, i) => [id, s.labels?.indie?.[id] ?? INDIE_BASE[i]]));
const leaguesOf = (s: GameState) => ({ ...LEAGUE_NAMES, ...s.labels?.leagues });

/** 구단, 구장, 리그의 이름과 로고를 확인해 저장한다. 적지 않은 항목은 그대로 두고, 짧은 이름을 비우면 새 이름의 마지막 낱말을 쓴다 */
function patchClubs(s: GameState, patch: RosterPatch): ClubCounts {
  const n: ClubCounts = { clubs: 0, logos: 0, parks: 0, leagues: 0, agencies: 0 }, logos = { ...s.clubLogos };
  const text = (v: unknown, max: number, at: string, label: string) => {
    const t = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
    if (!t || t.length > max) throw new Error(`${at}: ${label} 1~${max}자여야 합니다.`);
    return t;
  };
  const logo = (x: { id: string; logo?: string }, at: string) => {
    if (x.logo === undefined) return;
    if (typeof x.logo !== 'string' || (x.logo && !/^data:image\/(png|jpeg|webp);base64,/.test(x.logo))) throw new Error(`${at}: 로고는 ZIP의 logos 폴더에 넣은 png, jpg, webp 이미지여야 합니다.`);
    if ((logos[x.id] ?? '') !== x.logo) n.logos++;
    if (x.logo) logos[x.id] = x.logo; else delete logos[x.id];
  };
  const names = (x: PatchTeam, old: { name: string; short: string }, at: string) => {
    const name = x.name === undefined ? old.name : text(x.name, 20, at, '이름은');
    return { name, short: x.short !== undefined ? text(x.short, 10, at, '짧은 이름(short)은') : name === old.name ? old.short : text(name.split(' ').at(-1), 10, at, '짧은 이름(short)은') };
  };
  const once = (list: string[], what: string) => { if (new Set(list).size !== list.length) throw new Error(`같은 이름을 쓰는 ${what}이 있습니다. 서로 다르게 적어 주세요.`); };
  /** 항목마다 코드를 확인하고 처리한다 */
  const each = <T extends { id: string }>(list: T[] | undefined, known: object, label: string, fn: (x: T, at: string) => void) => (list ?? []).forEach((x, i) => {
    if (!x || typeof x.id !== 'string' || !Object.hasOwn(known, x.id)) throw new Error(`${i + 1}번째 ${label}: 알 수 없는 코드 ${x?.id ?? ''}`);
    fn(x, `${i + 1}번째 ${label}(${x.id})`);
  });

  const home: ClubNames = Object.fromEntries(TEAMS.map((t) => [t.id, { ...clubBase(t.id), ...s.clubNames?.[t.id] }]));
  const fut = futOf(s); let futNew = false;
  each(patch.teams, { ...home, ...fut }, '구단', (x, at) => {
    logo(x, at);
    // 상무와 울산은 1군이 없어 이름, 짧은 이름, 색, 로고만 있다
    if (fut[x.id]) {
      if (x.stadium !== undefined || x.city !== undefined) throw new Error(`${at}: 퓨처스 전용 구단은 이름, 색, 로고만 바꿀 수 있습니다.`);
      const old = fut[x.id], now = { ...names(x, old, at), color: x.color ?? old.color };
      if (!/^#[0-9a-f]{6}$/i.test(now.color)) throw new Error(`${at}: 색(color)은 #4f8fd9 형식이어야 합니다.`);
      if (now.name !== old.name || now.short !== old.short || now.color !== old.color) { n.clubs++; futNew = true; }
      fut[x.id] = now;
      return;
    }
    const old = home[x.id], now = { ...names(x, old, at), stadium: x.stadium === undefined ? old.stadium! : text(x.stadium, 20, at, '구장 이름(stadium)은'), city: x.city === undefined ? old.city! : text(x.city, 10, at, '연고지(city)는'), color: x.color ?? old.color! };
    if (!/^#[0-9a-f]{6}$/i.test(now.color)) throw new Error(`${at}: 색(color)은 #4f8fd9 형식이어야 합니다.`);
    if (now.name !== old.name || now.short !== old.short || now.city !== old.city || now.color !== old.color) n.clubs++;
    if (now.stadium !== old.stadium) n.parks++;
    home[x.id] = now;
  });
  if (futNew) s.labels = { ...s.labels, fut: Object.fromEntries(FUT_BASE.flatMap(({ id, ...y }) => { const x = fut[id]; return x.name === y.name && x.short === y.short && x.color === y.color ? [] : [[id, x]]; })) };
  if (n.clubs || n.parks) s.clubNames = Object.fromEntries(Object.entries(home).map(([id, x]) => { const o = clubBase(id); return [id, { name: x.name, short: x.short, ...(x.stadium !== o.stadium && { stadium: x.stadium }), ...(x.city !== o.city && { city: x.city }), ...(x.color !== o.color && { color: x.color }) }]; }));
  const all = [...Object.values(home), ...Object.values(fut)];
  once(all.map((t) => t.name), '구단'); once(all.map((t) => t.short), '구단');

  const abroad = abroadOf(s), was = n.clubs;
  each(patch.overseas, abroad, '해외 구단', (x, at) => {
    logo(x, at);
    const old = abroad[x.id], now = { ...names(x, old, at), color: x.color ?? old.color };
    if (!/^#[0-9a-f]{6}$/i.test(now.color)) throw new Error(`${at}: 색(color)은 #4f8fd9 형식이어야 합니다.`);
    if (now.name !== old.name || now.short !== old.short || now.color !== old.color) n.clubs++;
    abroad[x.id] = now;
  });
  once(Object.values(abroad).map((t) => t.name), '해외 구단');
  // 바꾼 구단만 저장해, 게임의 원래 이름이 바뀌어도 따라가게 한다
  if (n.clubs > was) s.labels = { ...s.labels, abroad: Object.fromEntries(ABROAD_ALL.flatMap((c, i) => { const x = abroad[c.id], y = ALL_BASE[i]; return x.name === y.name && x.short === y.short && x.color === y.color ? [] : [[c.id, x]]; })) };

  const indie = indieOf(s), renamed = new Map<string, string>();
  each(patch.indie, indie, '독립리그 구단', (x, at) => {
    logo(x, at);
    const name = x.name === undefined ? indie[x.id] : text(x.name, 20, at, '이름은');
    if (name === indie[x.id]) return;
    renamed.set(indie[x.id], name); indie[x.id] = name; n.clubs++;
  });
  once(Object.values(indie), '독립리그 구단');
  if (renamed.size) {
    s.labels = { ...s.labels, indie };
    for (const p of Object.values(s.players)) {
      if (p.indie) p.indie = renamed.get(p.indie) ?? p.indie;
      for (const x of p.past ?? []) if (!x.id && x.name) x.name = renamed.get(x.name) ?? x.name;
      for (const x of p.youth ?? []) x.at = renamed.get(x.at) ?? x.at;
    }
  }

  const leagues = leaguesOf(s);
  each(patch.leagues, leagues, '리그', (x, at) => { logo(x, at); if (x.name === undefined) return; const name = text(x.name, 20, at, '이름은'); if (name !== leagues[x.id]) { leagues[x.id] = name; n.leagues++; } });
  once(Object.values(leagues), '리그');
  if (n.leagues) s.labels = { ...s.labels, leagues: Object.fromEntries(Object.entries(leagues).filter(([id, name]) => name !== LEAGUE_NAMES[id])) };

  (patch.agencies ?? []).forEach((x, i) => {
    const at = `${i + 1}번째 에이전시`, r = s.rivals.find((a) => (x?.id ? a.id === x.id : a.name === x?.match));
    if (!r) throw new Error(`${at}: 찾을 수 없는 에이전시 ${x?.id ?? x?.match ?? ''}`);
    if (x.name !== undefined) { const name = text(x.name, 20, at, '이름은'); if (name !== r.name) { r.name = name; n.agencies++; } }
    if (x.logo) { if (!/^data:image\/(png|jpeg|webp);base64,/.test(x.logo)) throw new Error(`${at}: 로고는 ZIP에 넣은 png, jpg, webp 이미지여야 합니다.`); if (r.logo !== x.logo) { r.logo = x.logo; n.logos++; } }
    else if (x.logo === '' && r.logo?.startsWith('data:')) { r.logo = undefined as never; n.logos++; }
  });
  if (n.agencies) once([s.agency.name, ...s.rivals.map((r) => r.name)], '에이전시');

  if (n.logos) { if (Object.keys(logos).length) s.clubLogos = logos; else delete s.clubLogos; }
  return n;
}

/** 패치 파일에 적을 수 있는 목록 */
export const KINDS = ['players', 'teams', 'overseas', 'indie', 'leagues', 'agencies'] as const;
const POS = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

export interface PatchCounts extends ClubCounts { updated: number; added: number; removed: number }
/** 원본을 바꾸지 않고 적용한 결과를 돌려준다 */
export function applyRosterPatch(state: GameState, raw: unknown, opt: { create?: boolean } = {}): { state: GameState } & PatchCounts { const s = structuredClone(state); return { state: s, ...patchInto(s, raw, opt) }; }

/** 선수를 로스터에서 없앤다. 우리 소속이면 계약을 먼저 끝낸다. 지난 기록에 남은 이름은 그대로다 */
export function dropPlayer(s: GameState, p: Player) {
  if (p.agencyId === 'me') { leave(s, p, '선수 제거'); if (s.legacy?.base) s.legacy.base.lost--; }
  s.inbox = s.inbox.filter((i) => i.playerId !== p.id);
  s.negotiations = s.negotiations.filter((x) => x.playerId !== p.id);
  s.finds = s.finds.filter((x) => x.pid !== p.id);
  for (const a of s.ads) if (a.playerId === p.id && a.status === '진행') a.status = '해지';
  delete s.players[p.id];
}
/** 지금까지의 로스터 패치를 걷어 낸다. 넣은 선수를 빼고 이름, 사진, 구단, 리그를 원래대로 돌린다. 진행하며 자란 능력치와 계약은 그대로 둔다 */
export function clearPatch(s: GameState): number {
  const added = Object.values(s.players).filter((p) => p.custom);
  for (const p of added) dropPlayer(s, p);
  for (const p of Object.values(s.players)) if (p.was) { const { photo, ...x } = p.was; Object.assign(p, x); if (photo) p.photo = photo; else delete p.photo; delete p.was; }
  if (s.labels?.indie) patchClubs(s, { type: 'baseball-agent-roster', players: [], indie: INDIE_IDS.map((id, i) => ({ id, name: INDIE_BASE[i] })) });
  for (const r of s.rivals) if (r.logo?.startsWith('data:')) delete (r as { logo?: string }).logo;
  delete s.clubNames; delete s.clubLogos; delete s.labels;
  fillRivals(s);
  return added.length;
}

export function patchInto(s: GameState, raw: unknown, opt: { create?: boolean } = {}): PatchCounts {
  const patch = raw as RosterPatch;
  if (patch?.type !== 'baseball-agent-roster' || KINDS.some((k) => !Array.isArray(patch[k] ?? [])) || KINDS.every((k) => !patch[k])) throw new Error('로스터 패치 파일이 아닙니다.');
  let updated = 0, added = 0, removed = 0;
  const counts = patchClubs(s, patch);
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
    if (x.remove) { if (!p) { if (opt.create) return; throw new Error(`${at}: 뺄 선수를 찾을 수 없습니다.`); } dropPlayer(s, p); removed++; return; }
    num(x.ovr, 20, 99, 'OVR');
    if (opt.create && x.id && !full) throw new Error(`${at}: 새 게임에 적용할 때는 name, pos, teamId, age가 모두 필요합니다.`);
    if (opt.create && full && (p?.status !== '프로' || (!x.ratings && arm(x.pos) !== arm(p.pos)))) p = undefined;
    else if ((x.id || x.match) && !p) throw new Error(`${at}: 대상 선수를 찾을 수 없습니다.`);
    if (!p) {
      if (!x.name || !x.pos || !x.teamId || x.age === undefined) throw new Error(`${at}: 새 선수에는 name, pos, teamId, age가 필요합니다.`);
      p = makePlayer(s, new Set(), { pos: x.pos, age: x.age, ovr: x.ovr ?? 55, teamId: x.teamId });
      p.custom = true;
      if (x.nationality && x.nationality !== '대한민국') { p.nationality = String(x.nationality); p.agencyId = 'overseas'; p.hadFa = true; }
      p.contract = contract(x.teamId, '연봉', x.salary ?? MIN_SALARY, s.year, x.endYear ?? s.year, s.date);
      s.players[p.id] = p;
      added++;
    } else {
      updated++;
      if (!p.custom && ((x.name && x.name.trim() !== p.name) || x.photo || (x.hand && x.hand !== p.hand) || (x.nationality && x.nationality !== p.nationality))) p.was ??= { name: p.name, nationality: p.nationality, hand: p.hand, ...(p.photo ? { photo: p.photo } : {}) };
    }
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
    if (x.service !== undefined) { p.service = x.service; p.faService = Math.min(x.service, 8); delete p.faDays; }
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
    p.pot = clamp(x.pot ?? p.pot, p.ovr, 99); if (x.pot !== undefined || x.ovr !== undefined || x.ratings) delete p.probe;
    if (x.teamId && p.status === '프로') { p.teamId = x.teamId; if (p.contract) p.contract.teamId = x.teamId; }
    if (p.contract) {
      if (x.salary !== undefined) p.contract.salary = Math.round(x.salary);
      if (x.endYear !== undefined) p.contract.endYear = x.endYear;
    }
    refreshValue(s, p);
  });
  assignFaces(s);
  if (patch.agencies) fillRivals(s);
  return { updated, added, removed, ...counts };
}
/** 적용 결과에서 구단 부분을 알리는 말 */
export const clubText = (r: ClubCounts) => [r.leagues && `리그 명칭 ${r.leagues}개`, r.clubs && `구단 정보 ${r.clubs}곳`, r.parks && `구장 이름 ${r.parks}곳`, r.agencies && `에이전시 ${r.agencies}곳`, r.logos && `로고 ${r.logos}개`].filter(Boolean).join(', ');
/** 파일에 무엇이 들었는지 알리는 말 */
export const patchText = (x: RosterPatch) => { const c = (x.teams?.length ?? 0) + (x.overseas?.length ?? 0) + (x.indie?.length ?? 0); return [x.leagues?.length && `리그 ${x.leagues.length}개`, c && `구단 ${c}곳`, x.agencies?.length && `에이전시 ${x.agencies.length}곳`, `선수 ${x.players.length}명`].filter(Boolean).join(', '); };

/** 비공개 값을 뺀 패치. 에디터 밖에서 넣을 때 쓴다. hid는 뺀 값이 있었는지 */
export function dropHidden(patch: RosterPatch): { patch: RosterPatch; hid: boolean } {
  if (!patch.players) return { hid: false, patch: { ...patch, players: [] } };
  return { hid: patch.players.some((p) => p?.pot !== undefined), patch: { ...patch, players: patch.players.map(({ pot: _, ...p }) => p) } };
}
/** 현재 로스터를 패치 형식으로 내보낸다. 비공개인 잠재력은 에디터에서만 넣는다. */
export function exportRoster(s: GameState, hidden = false): RosterPatch {
  return {
    type: 'baseball-agent-roster', name: `${s.year} 로스터`,
    leagues: Object.entries(leaguesOf(s)).filter(([id]) => !(id in LEAGUES) || isOpen(id)).map(([id, name]) => ({ id, name })),
    teams: [...TEAMS.map((t) => ({ id: t.id, ...clubBase(t.id), ...s.clubNames?.[t.id] })), ...Object.entries(futOf(s)).map(([id, x]) => ({ id, ...x }))],
    overseas: Object.entries(abroadOf(s)).filter(([id]) => !OVERSEAS[id] || isOpen(OVERSEAS[id].league)).map(([id, x]) => ({ id, ...x })),
    agencies: s.rivals.map((r) => ({ id: r.id, name: r.name })),
    indie: Object.entries(indieOf(s)).map(([id, name]) => ({ id, name })),
    players: Object.values(s.players).filter((p) => p.status === '프로').map((p) => ({
      id: p.id, name: p.name, age: s.year - p.birthYear, nationality: p.nationality, pos: p.pos, teamId: p.teamId!, hand: p.hand,
      ratings: Object.fromEntries(Object.entries(p.ratings).map(([k, v]) => [k, Math.round(v as number)])), ...(hidden ? { pot: p.pot } : {}), fame: p.fame, service: p.service,
      ...(p.contract ? { salary: p.contract.salary, ...(p.contract.endYear >= s.year ? { endYear: p.contract.endYear } : {}) } : {}),
    })),
  };
}
