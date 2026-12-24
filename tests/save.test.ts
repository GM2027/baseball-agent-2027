import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay } from '../src/engine/advance';
import { fromJson, list, load, remove, save, toJson } from '../src/save/db';
import { upgrade } from '../src/save/migrate';
import { INDIE } from '../src/engine/gems';
import { addNews } from '../src/engine/util';

const make = (slot: number) => newGame({ agentName: '저장', agentAge: 30, agencyName: '슬롯', difficulty: 'normal', slot, seed: slot });

test('슬롯별 수동·자동 저장은 서로 덮어쓰지 않는다', async () => {
  const a = make(1), b = make(2);
  await save(a, 'manual');
  for (let i = 0; i < 5; i++) nextDay(a);
  await save(a, 'auto');
  await save(b, 'manual');
  expect((await list()).map((m) => m.key).sort()).toEqual(['auto-1', 'manual-1', 'manual-2']);
  expect((await load('manual-1')).date).toBe('2027-01-04');
  const l = await load('auto-1');
  expect({ ...l, savedAt: '' }).toEqual({ ...a, savedAt: '' });
  // 불러온 뒤 진행해도 원본과 같은 결과가 나온다
  nextDay(a); nextDay(l);
  expect(l.players).toEqual(a.players);
  await remove('auto-1');
  await expect(load('auto-1')).rejects.toThrow('찾을 수 없습니다');
});

test('JSON 내보내기와 불러오기', () => {
  const a = make(3);
  const back = fromJson(toJson(a), 5);
  expect(back.slot).toBe(5);
  expect(back).toEqual({ ...JSON.parse(JSON.stringify(a)), slot: 5 });
});

test('손상되거나 다른 파일은 거부한다', () => {
  const a = make(1);
  expect(() => fromJson('{', 1)).toThrow('읽을 수 없습니다');
  expect(() => fromJson('{"a":1}', 1)).toThrow('저장 파일이 아닙니다');
  expect(() => fromJson('null', 1)).toThrow();
  expect(() => upgrade({ ...a, version: 999 })).toThrow('더 새로운 버전');
  expect(() => upgrade({ ...a, players: [] })).toThrow('손상');
  expect(() => upgrade({ ...a, date: '2027-99-99' })).toThrow('손상');
  const l = { key: 'k', date: a.date, category: '스카우팅', memo: '', amount: -1, balance: 0 };
  expect(() => upgrade({ ...a, ledger: [l, l] })).toThrow('장부');
});

test('독립리그 구단명: 예전 저장은 이름만 바뀌고 나머지는 그대로다', () => {
  const now = upgrade(newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed: 31 }));
  const p = Object.values(now.players).find((x) => x.indie)!; addNews(now, '선수', `${p.name}, 독립리그 ${p.indie} 합류`, '', { playerId: p.id });
  const OLD = ['한강 챌린저스', '중원 프런티어', '남해 웨이브', '백두 파이오니어'], text = JSON.stringify(now);
  expect(new Set(Object.values(now.players).flatMap((x) => x.indie ?? []))).toEqual(new Set(INDIE));
  const old = INDIE.reduce((s, n, i) => s.replaceAll(n, OLD[i]), text); expect(old).not.toBe(text);
  expect(upgrade(JSON.parse(old))).toEqual(JSON.parse(text));
});
