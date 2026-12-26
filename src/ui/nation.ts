/** 국가대표 화면에서만 쓰는 유니폼과 색. 선수 자료와 소속 구단 유니폼은 바꾸지 않는다 */
const N: Record<string, [string, string, string]> = {
  대한민국: ['KR', '#2f62c9', '#d23a48'], 일본: ['JP', '#27407f', '#c8283c'], 미국: ['US', '#2c4f94', '#c33343'], 도미니카공화국: ['DO', '#2456a0', '#cf2f3c'],
  멕시코: ['MX', '#16805a', '#cf3340'], 쿠바: ['CU', '#c5303a', '#2a55a8'], 베네수엘라: ['VE', '#8f2338', '#e0b23a'], 대만: ['TW', '#2550b0', '#d0353f'],
  푸에르토리코: ['PR', '#2456a8', '#c42f45'], 캐나다: ['CA', '#c22f42', '#d8dade'], 네덜란드: ['NL', '#d9641c', '#27477f'], 파나마: ['PA', '#2c3a68', '#c8304a'], 이탈리아: ['IT', '#2360b4', '#2f8f55'], 콜롬비아: ['CO', '#d3a51c', '#2c4684'],
  호주: ['AU', '#1f6a47', '#dfb52c'], 이스라엘: ['IL', '#2857a8', '#c9d3e6'], 니카라과: ['NI', '#2a63b8', '#c9d3e6'], 영국: ['GB', '#2f4680', '#c8303f'], 체코: ['CZ', '#2f4a86', '#c8303f'], 브라질: ['BR', '#1f7046', '#dfb82c'],
  중국: ['CN', '#a92c34', '#dfae32'], 필리핀: ['PH', '#2751b0', '#c8303f'], 홍콩: ['HK', '#c22c3c', '#d8dade'], 태국: ['TH', '#2f3f74', '#c8303f'], 인도네시아: ['ID', '#c02c38', '#d8dade'], 독일: ['DE', '#4a4c52', '#d9a72c'],
  프랑스: ['FR', '#2450a8', '#c8303f'], 스페인: ['ES', '#bf2c34', '#dfae32'], 남아프리카공화국: ['ZA', '#1f7a50', '#dfa92c'], 아르헨티나: ['AR', '#4f97cc', '#d8dade'], 파키스탄: ['PK', '#1f5a40', '#d8dade'], 뉴질랜드: ['NZ', '#4a4c52', '#d8dade'],
};
/** 홈과 원정 두 벌이 있는 나라. 그 밖의 나라는 한 벌을 함께 쓴다 */
const TWO = ['KR', 'JP', 'US', 'DO', 'MX', 'CU', 'VE', 'TW'];
const of = (n: string) => N[n.replace(/\s/g, '')];
/** 대표 유니폼. 유니폼이 없는 나라는 undefined이고, 그때는 소속 구단 유니폼을 그대로 보여 준다 */
export const natKit = (n: string | undefined): string | undefined => (n && of(n) ? `NT-${of(n)[0]}` : undefined);
/** 경기에서 입는 유니폼. 두 벌이 있으면 홈은 밝은 색, 원정은 짙은 색이다 */
export const gameKit = (n: string, home: boolean): string | undefined => { const c = of(n)?.[0]; return c && (!TWO.includes(c) || home === (c === 'JP') ? `NT-${c}` : `NT-${c}-2`); };
export const natColor = (n: string): [string, string] => { const x = of(n); return x ? [x[1], x[2]] : ['#8a7440', '#d9b566']; };
