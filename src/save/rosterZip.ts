/** 로스터 패치 ZIP: roster.json + photos/ 폴더의 선수 사진(선택) + logos/ 폴더의 구단 로고(선택). 로고만 있으면 roster.json은 없어도 된다 */
import type { GameState } from '../engine/types';
import { exportRoster, KINDS, type PatchAgency, type PatchPlayer, type PatchTeam, type RosterPatch } from '../engine/rosterPatch';
import { FUT_CLUB, FUT_CLUBS, LEAGUE_NAMES, TEAM, TEAMS } from '../engine/data/teams';
import { isMajor, LEAGUES, OVERSEAS_CLUBS } from '../engine/data/overseas';
import { abroadClub, FARM_CLUBS } from '../engine/data/farm';
import { INDIE, INDIE_IDS } from '../engine/data/indie';
import { readZip, writeZip } from './zip';

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

const GROUPS = ['teams', 'overseas', 'indie', 'leagues'] as const;
type Group = (typeof GROUPS)[number];
const groupOf = (id: string): Group | null => (TEAM[id] || FUT_CLUB[id] ? 'teams' : abroadClub(id) ? 'overseas' : INDIE_IDS.includes(id) ? 'indie' : id in LEAGUE_NAMES ? 'leagues' : null);

export async function readRosterZip(buf: ArrayBuffer, toPhoto: (b: Blob) => Promise<string>, toLogo = toPhoto): Promise<RosterPatch> {
  const files = await readZip(buf);
  const jsons = files.filter((f) => f.name.toLowerCase().endsWith('.json'));
  const mimeOf = (path: string) => MIME[path.split('.').pop()!.toLowerCase()], blob = (f: { data: Uint8Array }, mime: string) => new Blob([f.data as BlobPart], { type: mime });
  // logos 폴더(퓨처스 전용 구단은 futures_assets 폴더도)의 파일 이름이 구단 코드이면 roster.json에 적지 않아도 그 구단의 로고가 된다
  const marks = files.flatMap((f) => { const m = f.name.match(/(?:^|\/)(logos|futures_assets)\/([^/]+)\.(png|jpe?g|webp)$/i), id = m?.[2].toUpperCase() ?? ''; return m && (m[1].toLowerCase() === 'logos' || FUT_CLUB[id]) ? [{ f, id }] : []; });
  if (!jsons.length && !marks.length) throw new Error('ZIP 안에 roster.json이나 logos 폴더의 로고가 없습니다.');
  const players: PatchPlayer[] = [], clubs: Record<Group, PatchTeam[]> = { teams: [], overseas: [], indie: [], leagues: [] }, agencies: PatchAgency[] = [], used = new Set<string>();
  for (const f of jsons) {
    let d: RosterPatch;
    try { d = JSON.parse(new TextDecoder().decode(f.data).replace(/^\uFEFF/, '')); } catch { throw new Error(`${f.name}: JSON 문법 오류가 있습니다.`); }
    if (d?.type !== 'baseball-agent-roster' || !KINDS.some((k) => Array.isArray(d[k]))) throw new Error(`${f.name}: 로스터 양식이 아닙니다.`);
    const base = f.name.includes('/') ? f.name.slice(0, f.name.lastIndexOf('/') + 1) : '';
    for (const a of Array.isArray(d.agencies) ? d.agencies : []) {
      if (typeof a?.logo !== 'string' || !a.logo || a.logo.startsWith('data:')) { agencies.push(a); continue; }
      const path = base + a.logo.replace(/^\.\//, ''), img = files.find((x) => x.name === path), mime = mimeOf(path);
      if (!img || !mime) throw new Error(`${a.name ?? a.id}의 로고를 찾을 수 없습니다: ${a.logo}`);
      used.add(path); agencies.push({ ...a, logo: await toLogo(blob(img, mime)) });
    }
    for (const k of GROUPS) for (const t of Array.isArray(d[k]) ? d[k] : []) {
      if (typeof t?.logo !== 'string' || !t.logo || t.logo.startsWith('data:')) { clubs[k].push(t); continue; }
      const path = base + t.logo.replace(/^\.\//, ''), img = files.find((x) => x.name === path), mime = mimeOf(path);
      if (!img || !mime) throw new Error(`${t.name ?? t.id}의 로고를 찾을 수 없습니다: ${t.logo}`);
      used.add(path); clubs[k].push({ ...t, logo: await toLogo(blob(img, mime)) });
    }
    for (const p of d.players ?? []) {
      if (typeof p?.photo === 'string' && !/^(https:|data:)/.test(p.photo)) {
        const path = base + p.photo.replace(/^\.\//, '');
        const img = files.find((x) => x.name === path);
        const mime = mimeOf(path);
        if (!img || !mime) throw new Error(`${p.name ?? p.id ?? '선수'}의 사진을 찾을 수 없습니다: ${p.photo}`);
        players.push({ ...p, photo: await toPhoto(blob(img, mime)) });
      } else players.push(p);
    }
  }
  for (const { f, id } of marks) {
    if (used.has(f.name)) continue;
    const k = groupOf(id);
    if (!k) throw new Error(`${f.name}: 로고 파일 이름은 구단 코드여야 합니다. 국내 구단은 ${[...TEAMS, ...FUT_CLUBS].map((t) => t.id).join(', ')}이고, 해외와 독립리그 구단 코드는 양식 ZIP의 읽어보세요.txt에 있습니다.`);
    const own = clubs[k].find((t) => t?.id === id), logo = await toLogo(blob(f, mimeOf(f.name)));
    if (own?.logo === undefined) { if (own) own.logo = logo; else clubs[k].push({ id, logo }); }
  }
  return { type: 'baseball-agent-roster', ...(agencies.length ? { agencies } : {}), ...Object.fromEntries(GROUPS.filter((k) => clubs[k].length).map((k) => [k, clubs[k]])), players };
}

export function makeRosterZip(s: GameState, hidden = false): Uint8Array {
  const enc = new TextEncoder();
  const guide = [
    'BASEBALL AGENT 2027 로스터 패치 양식', '',
    '1. roster.json을 메모장이나 편집기로 열어 값을 바꿉니다.',
    '2. 바꾸지 않을 선수나 항목은 지워도 됩니다. id는 그대로 두세요.',
    '3. 새 선수는 id 없이 name, pos, teamId, age를 적어 추가합니다. 한 명만 적어도 됩니다. ovr에 능력을 한 숫자로 적거나 ratings에 자세히 적을 수 있습니다.',
    '   예: {"type":"baseball-agent-roster","players":[{"name":"홍길동","pos":"SP","teamId":"SD","age":24,"ovr":68}]}',
    '   선수를 빼려면 id(또는 match의 teamId와 name)와 함께 "remove": true를 적습니다.',
    '4. 사진은 photos 폴더에 넣고 해당 선수에 "photo": "photos/파일이름.png"를 추가합니다. (png, jpg, webp)',
    '5. roster.json과 photos, logos 폴더를 다시 ZIP으로 묶어 에디터 > 로스터 관리에 넣습니다. 누적하거나 완전히 새로 적용할 수 있습니다.',
    '6. 새 게임에 적용할 파일은 선수마다 name, pos, teamId, age를 남겨 두세요.', '',
    '구단 이름은 teams에서 바꿉니다. id는 그대로 두고 name(전체 이름, 20자까지)과 short(짧은 이름, 10자까지)를 고치세요. stadium은 홈구장 이름, city는 연고지, color는 상징 색입니다.',
    '리그 명칭은 leagues의 name을, 해외 구단은 overseas의 name, short, color(로고가 없을 때 쓰는 색)를, 독립리그 구단은 indie의 name을, 경쟁 에이전시는 agencies의 name과 logo를 고칩니다.',
    '바꾸지 않을 목록은 지워도 됩니다. 예를 들어 구단 이름만 바꾸려면 teams만 남깁니다.', '',
    '구단 로고는 logos 폴더에 구단 코드를 이름으로 한 이미지를 넣으면 바뀝니다. 예: logos/SD.png (png, jpg, webp)',
    '해외 구단과 독립리그 구단도 같습니다. 예: logos/AMB-NY.png, logos/IND-PJ.png. 리그 로고는 logos/KPB.png처럼 리그 코드를 씁니다.',
    '정사각형에 배경이 투명한 png를 권합니다. 로고만 바꾸려면 roster.json 없이 logos 폴더만 ZIP으로 묶어도 됩니다.',
    '원래 로고로 되돌리려면 roster.json에서 그 구단에 "logo": ""를 적습니다.',
    '퓨처스 전용 구단의 로고는 futures_assets/SM.png, futures_assets/UL.png에 넣어도 됩니다.', '',
    '구단 코드: ' + TEAMS.map((t) => `${t.id}=${t.name}`).join(', '),
    '퓨처스 전용 구단 코드(teams에 적습니다. 이름, 짧은 이름, 색, 로고만 바꿀 수 있습니다): ' + FUT_CLUBS.map((c) => `${c.id}=${c.name}`).join(', '),
    '해외 구단 코드: ' + OVERSEAS_CLUBS.filter((c) => isMajor(c.league)).map((c) => `${c.id}=${c.name}`).join(', '),
    '미국 하부리그와 일본 2군 구단 코드(overseas에 적습니다): ' + FARM_CLUBS.map((c) => `${c.id}=${c.name}`).join(', '),
    '독립리그 구단 코드: ' + INDIE_IDS.map((id, i) => `${id}=${INDIE[i]}`).join(', '),
    '리그 코드: ' + Object.entries(LEAGUE_NAMES).filter(([id]) => !(id in LEAGUES) || isMajor(id)).map(([id, n]) => `${id}=${n}`).join(', '),
    '포지션: SP, RP, C, 1B, 2B, 3B, SS, LF, CF, RF',
    '투수 능력치: velocity 구위, control 제구, breaking 변화구, stamina 체력, mental 정신력',
    '야수 능력치: contact 컨택, power 파워, eye 선구안, speed 주력, defense 수비',
    ...(hidden ? ['pot(잠재력)은 20~99이며 에디터에서만 적용됩니다.'] : []),
    '능력치는 20~99, salary(연봉)는 만원 단위이며 최저 3000입니다.',
  ].join('\r\n');
  return writeZip([
    { name: 'roster.json', data: enc.encode(JSON.stringify(exportRoster(s, hidden), null, 1)) },
    { name: '읽어보세요.txt', data: enc.encode('\uFEFF' + guide) },
  ]);
}
