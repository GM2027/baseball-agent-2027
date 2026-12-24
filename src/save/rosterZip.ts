/** 로스터 패치 ZIP: roster.json + photos/ 폴더의 선수 사진(선택) + logos/ 폴더의 구단 로고(선택). 로고만 있으면 roster.json은 없어도 된다 */
import type { GameState } from '../engine/types';
import { exportRoster, type PatchPlayer, type PatchTeam, type RosterPatch } from '../engine/rosterPatch';
import { TEAM, TEAMS } from '../engine/data/teams';
import { readZip, writeZip } from './zip';

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

export async function readRosterZip(buf: ArrayBuffer, toPhoto: (b: Blob) => Promise<string>, toLogo = toPhoto): Promise<RosterPatch> {
  const files = await readZip(buf);
  const jsons = files.filter((f) => f.name.toLowerCase().endsWith('.json'));
  const mimeOf = (path: string) => MIME[path.split('.').pop()!.toLowerCase()], blob = (f: { data: Uint8Array }, mime: string) => new Blob([f.data as BlobPart], { type: mime });
  // logos 폴더의 파일 이름이 구단 코드이면 roster.json에 적지 않아도 그 구단의 로고가 된다
  const marks = files.flatMap((f) => { const m = f.name.match(/(?:^|\/)logos\/([^/]+)\.(png|jpe?g|webp)$/i); return m ? [{ f, id: m[1].toUpperCase() }] : []; });
  if (!jsons.length && !marks.length) throw new Error('ZIP 안에 roster.json이나 logos 폴더의 로고가 없습니다.');
  const players: PatchPlayer[] = [], teams: PatchTeam[] = [], used = new Set<string>();
  for (const f of jsons) {
    let d: RosterPatch;
    try { d = JSON.parse(new TextDecoder().decode(f.data).replace(/^\uFEFF/, '')); } catch { throw new Error(`${f.name}: JSON 문법 오류가 있습니다.`); }
    if (d?.type !== 'baseball-agent-roster' || !(Array.isArray(d.players) || Array.isArray(d.teams))) throw new Error(`${f.name}: 로스터 양식이 아닙니다.`);
    const base = f.name.includes('/') ? f.name.slice(0, f.name.lastIndexOf('/') + 1) : '';
    for (const t of Array.isArray(d.teams) ? d.teams : []) {
      if (typeof t?.logo !== 'string' || !t.logo || t.logo.startsWith('data:')) { teams.push(t); continue; }
      const path = base + t.logo.replace(/^\.\//, ''), img = files.find((x) => x.name === path), mime = mimeOf(path);
      if (!img || !mime) throw new Error(`${t.name ?? t.id}의 로고를 찾을 수 없습니다: ${t.logo}`);
      used.add(path); teams.push({ ...t, logo: await toLogo(blob(img, mime)) });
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
    if (!TEAM[id]) throw new Error(`${f.name}: 로고 파일 이름은 구단 코드여야 합니다. (${TEAMS.map((t) => t.id).join(', ')})`);
    const own = teams.find((t) => t?.id === id), logo = await toLogo(blob(f, mimeOf(f.name)));
    if (own?.logo === undefined) { if (own) own.logo = logo; else teams.push({ id, logo }); }
  }
  return { type: 'baseball-agent-roster', ...(teams.length ? { teams } : {}), players };
}

export function makeRosterZip(s: GameState, hidden = false): Uint8Array {
  const enc = new TextEncoder();
  const guide = [
    'BASEBALL AGENT 2027 로스터 패치 양식', '',
    '1. roster.json을 메모장이나 편집기로 열어 값을 바꿉니다.',
    '2. 바꾸지 않을 선수나 항목은 지워도 됩니다. id는 그대로 두세요.',
    '3. 새 선수는 id 없이 name, pos, teamId, age를 적어 추가합니다.',
    '4. 사진은 photos 폴더에 넣고 해당 선수에 "photo": "photos/파일이름.png"를 추가합니다. (png, jpg, webp)',
    '5. roster.json과 photos, logos 폴더를 다시 ZIP으로 묶어 설정 > 로스터 패치에 넣습니다. 시작 화면의 설정에서도 넣을 수 있습니다.',
    '6. 새 게임에 적용할 파일은 선수마다 name, pos, teamId, age를 남겨 두세요.', '',
    '구단 이름은 teams에서 바꿉니다. id는 그대로 두고 name(전체 이름, 20자까지)과 short(짧은 이름, 10자까지)를 고치세요.',
    '구단 이름만 바꾸려면 players를 지우고 teams만 남겨도 됩니다.', '',
    '구단 로고는 logos 폴더에 구단 코드를 이름으로 한 이미지를 넣으면 바뀝니다. 예: logos/SD.png (png, jpg, webp)',
    '정사각형에 배경이 투명한 png를 권합니다. 로고만 바꾸려면 roster.json 없이 logos 폴더만 ZIP으로 묶어도 됩니다.',
    '원래 로고로 되돌리려면 roster.json의 teams에서 그 구단에 "logo": ""를 적습니다.', '',
    '구단 코드: ' + TEAMS.map((t) => `${t.id}=${t.name}`).join(', '),
    '포지션: SP, RP, C, 1B, 2B, 3B, SS, LF, CF, RF',
    '투수 능력치: velocity 구위, control 제구, breaking 변화구, stamina 체력, mental 정신력',
    '야수 능력치: contact 컨택, power 파워, eye 선구안, speed 주력, defense 수비',
    ...(hidden ? ['pot(잠재력)은 20~99이며 LIVE EDITOR를 켠 상태에서만 적용됩니다.'] : []),
    '능력치는 20~99, salary(연봉)는 만원 단위이며 최저 3000입니다.',
  ].join('\r\n');
  return writeZip([
    { name: 'roster.json', data: enc.encode(JSON.stringify(exportRoster(s, hidden), null, 1)) },
    { name: '읽어보세요.txt', data: enc.encode('\uFEFF' + guide) },
  ]);
}
