/** 로스터 패치 ZIP: roster.json(필수) + photos/ 폴더의 선수 사진(선택) */
import type { GameState } from '../engine/types';
import { exportRoster, type PatchPlayer, type PatchTeam, type RosterPatch } from '../engine/rosterPatch';
import { TEAMS } from '../engine/data/teams';
import { readZip, writeZip } from './zip';

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

export async function readRosterZip(buf: ArrayBuffer, toPhoto: (b: Blob) => Promise<string>): Promise<RosterPatch> {
  const files = await readZip(buf);
  const jsons = files.filter((f) => f.name.toLowerCase().endsWith('.json'));
  if (!jsons.length) throw new Error('ZIP 안에 roster.json 파일이 없습니다.');
  const players: PatchPlayer[] = [], teams: PatchTeam[] = [];
  for (const f of jsons) {
    let d: RosterPatch;
    try { d = JSON.parse(new TextDecoder().decode(f.data).replace(/^\uFEFF/, '')); } catch { throw new Error(`${f.name}: JSON 문법 오류가 있습니다.`); }
    if (d?.type !== 'baseball-agent-roster' || !(Array.isArray(d.players) || Array.isArray(d.teams))) throw new Error(`${f.name}: 로스터 양식이 아닙니다.`);
    if (Array.isArray(d.teams)) teams.push(...d.teams);
    const base = f.name.includes('/') ? f.name.slice(0, f.name.lastIndexOf('/') + 1) : '';
    for (const p of d.players ?? []) {
      if (typeof p?.photo === 'string' && !/^(https:|data:)/.test(p.photo)) {
        const path = base + p.photo.replace(/^\.\//, '');
        const img = files.find((x) => x.name === path);
        const mime = MIME[path.split('.').pop()!.toLowerCase()];
        if (!img || !mime) throw new Error(`${p.name ?? p.id ?? '선수'}의 사진을 찾을 수 없습니다: ${p.photo}`);
        players.push({ ...p, photo: await toPhoto(new Blob([img.data as BlobPart], { type: mime })) });
      } else players.push(p);
    }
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
    '5. roster.json과 photos 폴더를 다시 ZIP으로 묶어 설정 > 로스터 패치에 넣습니다. 시작 화면의 설정에서도 넣을 수 있습니다.',
    '6. 새 게임에 적용할 파일은 선수마다 name, pos, teamId, age를 남겨 두세요.', '',
    '구단 이름은 teams에서 바꿉니다. id는 그대로 두고 name(전체 이름, 20자까지)과 short(짧은 이름, 10자까지)를 고치세요.',
    '구단 이름만 바꾸려면 players를 지우고 teams만 남겨도 됩니다.', '',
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
