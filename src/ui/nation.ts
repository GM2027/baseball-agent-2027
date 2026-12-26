/** 국가대표 화면에서만 쓰는 유니폼과 색. 선수 자료와 소속 구단 유니폼은 바꾸지 않는다 */
const N: Record<string, [string, string, string]> = {
  대한민국: ['KR', '#2f62c9', '#d23a48'], 일본: ['JP', '#27407f', '#c8283c'], 미국: ['US', '#2c4f94', '#c33343'], 도미니카공화국: ['DO', '#2456a0', '#cf2f3c'],
  멕시코: ['MX', '#16805a', '#cf3340'], 쿠바: ['CU', '#c5303a', '#2a55a8'], 베네수엘라: ['VE', '#8f2338', '#e0b23a'], 대만: ['TW', '#2550b0', '#d0353f'],
};
const of = (n: string) => N[n.replace(/\s/g, '')];
/** 대표 유니폼. 유니폼이 없는 나라는 undefined이고, 그때는 소속 구단 유니폼을 그대로 보여 준다 */
export const natKit = (n: string | undefined): string | undefined => (n && of(n) ? `NT-${of(n)[0]}` : undefined);
/** 경기에서 입는 유니폼. 홈은 밝은 색, 원정은 짙은 색이다 */
export const gameKit = (n: string, home: boolean): string | undefined => { const c = of(n)?.[0]; return c && (home === (c === 'JP') ? `NT-${c}` : `NT-${c}-2`); };
export const natColor = (n: string): [string, string] => { const x = of(n); return x ? [x[1], x[2]] : ['#8a7440', '#d9b566']; };
