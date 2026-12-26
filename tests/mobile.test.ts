/** 휴대폰 화면의 약속: 경계 폭이 한 가지이고, 배경 사진이 가볍고, PC 메뉴의 화면이 휴대폰에서도 모두 열린다 */
import { readFileSync, statSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (f: string) => readFileSync(f, 'utf8'), ui = (f: string) => read(`src/ui/${f}`);

it('휴대폰과 PC를 나누는 폭은 768px 하나다', () => {
  expect(ui('Mobile.tsx')).toContain("'(max-width: 768px)'");
  for (const f of ['styles.css', 'mobile.css']) expect(ui(f)).not.toMatch(/(max-width: (759|760|767)|min-width: 76[0-8])px/);
  // mobile.css의 규칙은 모두 휴대폰 폭 안에 있다
  const loose = ui('mobile.css').split('\n').filter((l) => /^[^\s/@}]/.test(l));
  expect(loose).toEqual([]);
});

it('9:16 배경 네 장은 WebP이고 한 장이 100KB를 넘지 않는다', () => {
  for (const k of ['title', 'office', 'deal', 'lounge']) {
    const f = `public/m/${k}.webp`, b = readFileSync(f);
    expect(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12)).toBe('RIFFWEBP');
    expect(statSync(f).size).toBeLessThan(100 * 1024);
  }
  // 휴대폰에서만 내려받도록 PC 스타일에는 쓰지 않는다
  expect(ui('styles.css')).not.toContain('/m/');
});

it('PC에 있는 에이전시와 뉴스 탭을 휴대폰에서도 모두 열 수 있다', () => {
  const s = ui('Screens.tsx'), nav = ui('Sidebar.tsx') + ui('MobileNav.tsx');
  const sets = (name: string) => JSON.parse(s.match(new RegExp(`const ${name}[^=]*= (\\[\\[.*\\]\\]);`))![1].replaceAll("'", '"')) as string[][];
  const tabs = (label: string) => [...s.match(label)![0].matchAll(/\['(\w+)', /g)].map((m) => m[1]);
  const home = sets('HOME_SETS'), news = sets('NEWS_SETS');
  expect(home.flat().sort()).toEqual(tabs("tabs: \\[string, string\\]\\[\\] = .*").sort());
  expect(news.flat().sort()).toEqual(tabs("tabs: \\[NewsTab, string\\]\\[\\] = .*").sort());
  // 탭 묶음마다 메뉴에서 바로 가는 길이 하나는 있다
  for (const set of [...home, ...news]) expect(set.some((t) => nav.includes(`tab: '${t}'`)), set.join()).toBe(true);
});
