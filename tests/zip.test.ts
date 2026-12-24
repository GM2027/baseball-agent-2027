import { deflateRawSync, crc32 } from 'node:zlib';
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { applyRosterPatch } from '../src/engine/rosterPatch';
import { readZip, writeZip } from '../src/save/zip';
import { makeRosterZip, readRosterZip } from '../src/save/rosterZip';
import { clubLogo, HOME, setClubs, TEAM, TEAMS, teamName } from '../src/engine/data/teams';
import { LEAGUES, OVERSEAS } from '../src/engine/data/overseas';
import { INDIE } from '../src/engine/data/indie';
import { newsArt } from '../src/ui/Art';
import { fromJson, toJson } from '../src/save/db';

const enc = (t: string) => new TextEncoder().encode(t);
const buf = (u: Uint8Array) => u.slice().buffer as ArrayBuffer;
const photo = async (b: Blob) => `data:${b.type};base64,AA==`;
const s = newGame({ agentName: 'Z', agentAge: 30, agencyName: 'Z', difficulty: 'normal', slot: 1, seed: 1 });

/** 탐색기 등이 만드는 deflate 압축 ZIP을 흉내 낸다 */
function deflated(name: string, text: string): ArrayBuffer {
  const data = Buffer.from(text), z = deflateRawSync(data), n = Buffer.from(name);
  const l = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc32(data), 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(30 + n.length + z.length, 16);
  return buf(new Uint8Array(Buffer.concat([l, n, z, c, n, e])));
}

test('내려받은 양식을 그대로 다시 적용할 수 있다', async () => {
  const patch = await readRosterZip(buf(makeRosterZip(s)), photo);
  expect(applyRosterPatch(s, patch).updated).toBe(patch.players.length);
});
test('압축 ZIP, 하위 폴더, 사진을 읽는다', async () => {
  const id = Object.values(s.players).find((p) => p.status === '프로')!.id;
  const json = JSON.stringify({ type: 'baseball-agent-roster', players: [{ id, name: '가나다' }] });
  expect((await readRosterZip(deflated('패치/roster.json', json), photo)).players[0].name).toBe('가나다');
  const z = writeZip([{ name: 'a/roster.json', data: enc(json.replace('"가나다"', '"가나다","photo":"photos/1.png"')) }, { name: 'a/photos/1.png', data: enc('x') }]);
  const r = applyRosterPatch(s, await readRosterZip(buf(z), photo));
  expect(r.state.players[id].photo).toContain('data:image/png');
});
test('구단 로고: 파일 이름만으로, 또는 teams에 적어 바꾸고 되돌린다', async () => {
  const logo = async (b: Blob) => `data:${b.type};base64,${btoa(await b.text())}`, read = (l: [string, string][]) => readRosterZip(buf(writeZip(l.map(([name, t]) => ({ name, data: enc(t) })))), photo, logo), put = (g: typeof s, p: Awaited<ReturnType<typeof read>>) => applyRosterPatch(g, p);
  const only = put(s, await read([['패치/logos/sd.png', 'A'], ['패치/logos/BT.webp', 'B']]));
  expect([only.logos, only.clubs, only.updated]).toEqual([2, 0, 0]); expect(only.state.clubLogos).toEqual({ SD: 'data:image/png;base64,QQ==', BT: 'data:image/webp;base64,Qg==' }); expect(s.clubLogos).toBeUndefined();
  expect(clubLogo('SD')).toBeUndefined(); setClubs(only.state); expect([clubLogo('SD'), clubLogo('SG')]).toEqual(['data:image/png;base64,QQ==', undefined]); setClubs(); expect(clubLogo('SD')).toBeUndefined();
  expect(fromJson(toJson(only.state), 1).clubLogos).toEqual(only.state.clubLogos);
  const json = (teams: object[]) => JSON.stringify({ type: 'baseball-agent-roster', teams });
  const both = put(only.state, await read([['roster.json', json([{ id: 'SD', name: '서울 스타즈', logo: 'img/x.jpg' }, { id: 'BT', logo: '' }])], ['img/x.jpg', 'C']]));
  expect([both.clubs, both.logos, both.state.clubLogos, both.state.clubNames!.BT.name]).toEqual([1, 2, { SD: 'data:image/jpeg;base64,Qw==' }, '부산 타이탄즈']);
  expect(put(both.state, await read([['roster.json', json([{ id: 'SD', logo: '' }])]])).state.clubLogos).toBeUndefined();
  // 로고를 바꾼 게임의 양식을 다시 넣어도 로고는 그대로다
  expect(applyRosterPatch(both.state, await readRosterZip(buf(makeRosterZip(both.state)), photo)).state.clubLogos).toEqual(both.state.clubLogos);
  await expect(read([['logos/서울.png', 'A']])).rejects.toThrow('구단 코드'); await expect(read([['roster.json', json([{ id: 'SD', logo: 'logos/none.png' }])]])).rejects.toThrow('로고를 찾을 수 없습니다');
  for (const bad of ['https://example.com/a.png', 'data:image/svg+xml;base64,AA==']) expect(() => applyRosterPatch(s, { type: 'baseball-agent-roster', teams: [{ id: 'SD', logo: bad }] })).toThrow('로고는');
  const g = newGame({ agentName: 'Z', agentAge: 30, agencyName: 'Z', difficulty: 'normal', slot: 1, seed: 1, roster: await read([['logos/GP.png', 'A']]) }); expect([Object.keys(g.clubLogos!), clubLogo('GP')]).toEqual([['GP'], 'data:image/png;base64,QQ==']); setClubs();
});
test('구장, 리그, 해외 구단, 독립리그 구단을 바꾸고 다른 게임에는 영향을 주지 않는다', async () => {
  const p = (x: object) => ({ type: 'baseball-agent-roster', ...x }), club = '파주 호크스', all = Object.values(s.players).filter((x) => x.indie === club).map((x) => x.id);
  const r = applyRosterPatch(s, p({ teams: [{ id: 'SD', stadium: '한강 돔' }], leagues: [{ id: 'KPB', name: '코리아 리그' }, { id: 'AMB', name: '빅 리그' }], overseas: [{ id: 'AMB-NY', name: '뉴욕 스타스', color: '#112233' }], indie: [{ id: 'IND-PJ', name: '파주 이글스' }] }));
  expect([r.clubs, r.parks, r.leagues, r.logos, r.updated]).toEqual([2, 1, 2, 0, 0]); expect(all.length).toBeGreaterThan(0); expect(all.every((id) => r.state.players[id].indie === '파주 이글스' && s.players[id].indie === club)).toBe(true);
  expect([teamName('AMB-NY'), HOME.KPB, INDIE[0]]).toEqual(['뉴욕 엠파이어스', 'KPB 리그', club]);
  setClubs(r.state); expect([TEAM.SD.stadium, teamName('SD'), HOME.KPB, HOME.FUT, LEAGUES.AMB.name, OVERSEAS['AMB-NY'].short, OVERSEAS['AMB-NY'].color, INDIE[0]]).toEqual(['한강 돔', '서울 듀오스', '코리아 리그', '퓨처스리그', '빅 리그', '스타스', '#112233', '파주 이글스']);
  for (const t of ['뉴욕 스타스', '뉴욕 엠파이어스']) expect(newsArt({ category: '계약', title: `홍길동, ${t}행` })).toBe('major');
  // 저장했다 열어도, 양식을 다시 넣어도 그대로다
  expect(fromJson(toJson(r.state), 1).labels).toEqual(r.state.labels);
  const again = applyRosterPatch(r.state, await readRosterZip(buf(makeRosterZip(r.state)), photo)); expect([again.clubs, again.parks, again.leagues, again.logos]).toEqual([0, 0, 0, 0]);
  setClubs(); expect([TEAM.SD.stadium, HOME.KPB, LEAGUES.AMB.name, teamName('AMB-NY'), INDIE[0]]).toEqual(['서울 한강 볼파크', 'KPB 리그', 'APB', '뉴욕 엠파이어스', club]);
  // v1.20 저장에 함께 적힌 원래 이름은 지우고, 직접 바꾼 이름만 남긴다
  const v20 = structuredClone(r.state); v20.labels!.abroad!['AMB-BO'] = { name: '보스턴 하버스', short: '하버스', color: '#4f8fd9' }; v20.labels!.leagues!.JPL = '재팬 프로 리그'; expect(fromJson(toJson(v20), 1).labels).toEqual(r.state.labels); expect(Object.keys(r.state.labels!.abroad!)).toEqual(['AMB-NY']);
  // 예전 독립리그 이름을 일부러 골라도 불러올 때 되돌리지 않는다
  const old = applyRosterPatch(s, p({ indie: [{ id: 'IND-YC', name: '한강 챌린저스' }] })).state, back = fromJson(toJson(old), 1); expect(Object.values(back.players).filter((x) => x.indie === '한강 챌린저스').length).toBe(Object.values(s.players).filter((x) => x.indie === '연천 피닉스').length);
  // 해외와 독립리그 로고는 파일 이름만으로도 바뀐다
  const z = await readRosterZip(buf(writeZip([{ name: 'logos/amb-ny.png', data: enc('A') }, { name: 'logos/IND-PJ.webp', data: enc('B') }])), photo), l = applyRosterPatch(s, z); expect([l.logos, Object.keys(l.state.clubLogos!)]).toEqual([2, ['AMB-NY', 'IND-PJ']]);
  for (const bad of [{ teams: [{ id: 'SD', stadium: '' }] }, { overseas: [{ id: 'SD', name: '가' }] }, { overseas: [{ id: 'AMB-NY', color: 'red' }] }, { overseas: [{ id: 'AMB-NY', name: '보스턴 레드폭스' }] }, { indie: [{ id: 'IND-PJ', name: '성남 팔콘스' }] }, { leagues: [{ id: 'XX', name: '가' }] }, { leagues: [{ id: 'KPB', name: '' }] }, { leagues: {} }, { overseas: [{ id: 'constructor', name: '가' }] }]) expect(() => applyRosterPatch(s, p(bad)), JSON.stringify(bad)).toThrow();
  const g = newGame({ agentName: 'Z', agentAge: 30, agencyName: 'Z', difficulty: 'normal', slot: 1, seed: 1, roster: { type: 'baseball-agent-roster', indie: [{ id: 'IND-PJ', name: '파주 이글스' }], players: [] } }); expect(JSON.stringify(g)).not.toContain(club); setClubs();
  // 구장이 같으면 같은 날 두 팀이 한 곳에서 홈경기를 하게 된다
  expect(new Set(TEAMS.map((t) => t.stadium)).size).toBe(10);
});
test('잘못된 ZIP은 이유를 알려 준다', async () => {
  await expect(readZip(buf(enc('not zip')))).rejects.toThrow('ZIP 파일이 아니거나');
  await expect(readRosterZip(buf(writeZip([{ name: 'a.txt', data: enc('') }])), photo)).rejects.toThrow('roster.json');
  await expect(readRosterZip(buf(writeZip([{ name: 'roster.json', data: enc('{') }])), photo)).rejects.toThrow('문법');
  const bad = writeZip([{ name: 'roster.json', data: enc('{"a":1}') }]);
  bad[45] ^= 1;
  await expect(readZip(buf(bad))).rejects.toThrow('손상');
});
