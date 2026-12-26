/** 에이전시의 본사가 있는 나라와 작은 국기. 윈도우는 국기 이모지를 그리지 못해 SVG로 그린다. 저장 자료에는 넣지 않는다 */
import type { ReactNode } from 'react';
import type { Player } from '../engine/types';
import { farmTitle } from '../engine/data/farm';
import { leagueOf } from '../engine/data/overseas';

/** 해외 회사 번호 → 나라. 없는 번호는 활동 리그의 나라다 */
const HQ: Record<string, string> = {
  AMB2: '캐나다', AMB3: '영국', AMB6: '이탈리아', AMB7: '호주', AMB8: '캐나다', AMB9: '영국', AMB10: '푸에르토리코', AMB12: '캐나다', AMB15: '네덜란드', AMB17: '독일', AMB19: '캐나다', AMB20: '도미니카 공화국',
  AMB21: '멕시코', AMB22: '프랑스', AMB24: '호주', AMB25: '영국', AMB26: '베네수엘라', AMB27: '뉴질랜드', AMB29: '파나마', AMB30: '콜롬비아', AMB31: '그리스', JPL9: '대만', JPL11: '대만', JPL14: '브라질', JPL15: '대만',
  AMB34: '캐나다', AMB35: '영국', AMB36: '아일랜드', AMB40: '영국', AMB41: '프랑스', AMB42: '이탈리아', AMB43: '스웨덴', AMB44: '노르웨이', AMB46: '벨기에', AMB47: '이탈리아', AMB48: '스페인', AMB49: '캐나다', AMB50: '스페인', AMB51: '아일랜드', AMB52: '체코', AMB53: '스위스', AMB57: '그리스', AMB58: '프랑스', AMB59: '호주', AMB60: '독일', JPL26: '대만', JPL27: '대만', JPL28: '필리핀', JPL29: '브라질',
};
export function countryOf(agencyId: string): string {
  const m = agencyId.match(/^W((AMB|JPL)\d+)$/);
  return m ? HQ[m[1]] ?? (m[2] === 'AMB' ? '미국' : '일본') : '대한민국';
}

const R = (x: number, y: number, w: number, h: number, c: string) => <rect x={x} y={y} width={w} height={h} fill={c} />;
const V = (a: string, b: string, c: string) => <>{R(0, 0, 10, 20, a)}{R(10, 0, 10, 20, b)}{R(20, 0, 10, 20, c)}</>;
const H = (a: string, b: string, c: string, y1 = 20 / 3, y2 = 40 / 3) => <>{R(0, 0, 30, y1, a)}{R(0, y1, 30, y2 - y1, b)}{R(0, y2, 30, 20 - y2, c)}</>;
const star = (x: number, y: number, r: number, c: string) => <polygon key={`${x} ${y}`} fill={c} points={Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, q = i % 2 ? r * 0.4 : r; return `${(x + Math.cos(a) * q).toFixed(2)},${(y + Math.sin(a) * q).toFixed(2)}`; }).join(' ')} />;
const jack = (k: number) => <g transform={`scale(${k})`}>{R(0, 0, 30, 20, '#012169')}<path d="M0 0 30 20M30 0 0 20" stroke="#fff" strokeWidth="4" /><path d="M0 0 30 20M30 0 0 20" stroke="#c8102e" strokeWidth="1.6" /><path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="6.600" /><path d="M15 0v20M0 10h30" stroke="#c8102e" strokeWidth="4" /></g>;
/** 태극기의 괘. 1은 이어진 막대, 0은 끊어진 막대 */
const gwe = (x: number, y: number, turn: number, bars: string) => <g transform={`translate(${x} ${y}) rotate(${turn})`} fill="#111">{[...bars].map((b, i) => (b === '1' ? <rect key={i} x={-2.5} y={-2 + i * 1.5} width={5} height={1} /> : <g key={i}><rect x={-2.5} y={-2 + i * 1.5} width={2.2} height={1} /><rect x={0.3} y={-2 + i * 1.5} width={2.2} height={1} /></g>))}</g>;
const FLAGS: Record<string, ReactNode> = {
  대한민국: <>{R(0, 0, 30, 20, '#fff')}<g transform="rotate(33.7 15 10)"><circle cx="15" cy="10" r="5" fill="#0047a0" /><path d="M10 10a5 5 0 0 1 10 0 2.500 2.500 0 0 1-5 0 2.500 2.500 0 0 0-5 0z" fill="#cd2e3a" /></g>{gwe(6.4, 4.300, -56.300, '111')}{gwe(23.6, 4.300, 56.300, '010')}{gwe(6.400, 15.700, 56.300, '101')}{gwe(23.600, 15.700, -56.300, '000')}</>,
  미국: <>{R(0, 0, 30, 20, '#fff')}{[0, 2, 4, 6, 8, 10, 12].map((i) => <rect key={i} y={(i * 20) / 13} width={30} height={20 / 13} fill="#b22234" />)}{R(0, 0, 13, 10.77, '#3c3b6e')}{[2, 5, 8, 11].flatMap((x) => [2, 5.400, 8.800].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r={0.8} fill="#fff" />))}</>,
  일본: <>{R(0, 0, 30, 20, '#fff')}<circle cx="15" cy="10" r="6" fill="#bc002d" /></>,
  캐나다: <>{R(0, 0, 30, 20, '#fff')}{R(0, 0, 7.5, 20, '#d52b1e')}{R(22.5, 0, 7.5, 20, '#d52b1e')}<path fill="#d52b1e" d="m15 3.500 1.300 2.400 1.500-.7-.6 3.400 1.600-1.500.5 1.200 2-.3-.8 2.200.9.500-3.300 2.600.4 1.200-3.100-.5.100 2.800h-1l.1-2.800-3.100.5.400-1.200-3.300-2.600.9-.5-.8-2.200 2 .3.500-1.200 1.600 1.500-.6-3.400 1.500.7z" /></>,
  영국: jack(1),
  이탈리아: V('#008c45', '#f4f5f0', '#cd212a'), 프랑스: V('#0055a4', '#fff', '#ef4135'), 독일: H('#111', '#d00', '#ffce00'), 네덜란드: H('#ae1c28', '#fff', '#21468b'), 콜롬비아: H('#fcd116', '#003893', '#ce1126', 10, 15),
  베네수엘라: <>{H('#ffcc00', '#00247d', '#cf142b')}{[-60, -36, -12, 12, 36, 60].map((d) => star(15 + Math.sin((d * Math.PI) / 180) * 4.500, 12.300 - Math.cos((d * Math.PI) / 180) * 4, 0.9, '#fff'))}</>,
  멕시코: <>{V('#006847', '#fff', '#ce1126')}<circle cx="15" cy="10" r="2.400" fill="#9a6b32" /><path d="M12.500 11.500a2.800 2.800 0 0 0 5 0" stroke="#4a7a3a" fill="none" /></>,
  호주: <>{R(0, 0, 30, 20, '#012169')}{jack(0.5)}{star(7.5, 15, 2.600, '#fff')}{star(22.5, 16.500, 1.500, '#fff')}{star(22.5, 4, 1.500, '#fff')}{star(19, 9, 1.500, '#fff')}{star(26, 8, 1.500, '#fff')}</>,
  뉴질랜드: <>{R(0, 0, 30, 20, '#012169')}{jack(0.5)}{[[22.5, 16.5], [22.5, 4], [19, 9], [26, 8]].map(([x, y]) => <g key={`${x}`+y}>{star(x, y, 2, '#fff')}<g>{star(x, y, 1.3, '#c8102e')}</g></g>)}</>,
  '도미니카 공화국': <>{R(0, 0, 30, 20, '#fff')}{R(0, 0, 12.5, 8, '#002d62')}{R(17.5, 0, 12.5, 8, '#ce1126')}{R(0, 12, 12.5, 8, '#ce1126')}{R(17.5, 12, 12.5, 8, '#002d62')}</>,
  푸에르토리코: <>{R(0, 0, 30, 20, '#fff')}{R(0, 0, 30, 4, '#ed0000')}{R(0, 8, 30, 4, '#ed0000')}{R(0, 16, 30, 4, '#ed0000')}<path d="M0 0 15 10 0 20z" fill="#0050f0" />{star(5.200, 10, 3.200, '#fff')}</>,
  쿠바: <>{R(0, 0, 30, 20, '#002a8f')}{R(0, 4, 30, 4, '#fff')}{R(0, 12, 30, 4, '#fff')}<path d="M0 0 16 10 0 20z" fill="#cb1515" />{star(5.4, 10, 3.2, '#fff')}</>,
  파나마: <>{R(0, 0, 30, 20, '#fff')}{R(15, 0, 15, 10, '#d21034')}{R(0, 10, 15, 10, '#005293')}{star(7.5, 5, 3, '#005293')}{star(22.5, 15, 3, '#d21034')}</>,
  그리스: <>{R(0, 0, 30, 20, '#fff')}{[0, 2, 4, 6, 8].map((i) => <rect key={i} y={(i * 20) / 9} width={30} height={20 / 9} fill="#0d5eaf" />)}{R(0, 0, 11.1, 11.1, '#0d5eaf')}<path d="M5.550 0v11.100M0 5.550h11.100" stroke="#fff" strokeWidth="2.200" /></>,
  대만: <>{R(0, 0, 30, 20, '#fe0000')}{R(0, 0, 15, 10, '#000095')}<circle cx="7.500" cy="5" r="3.200" fill="#fff" /><circle cx="7.500" cy="5" r="2" fill="#000095" /><circle cx="7.500" cy="5" r="1.600" fill="#fff" /></>,
  브라질: <>{R(0, 0, 30, 20, '#009739')}<path d="M15 2 28 10 15 18 2 10z" fill="#fedd00" /><circle cx="15" cy="10" r="4.200" fill="#012169" /><path d="M11 9.200q4.500-.8 8 2.200" stroke="#fff" strokeWidth=".9" fill="none" /></>,
  스페인: H('#aa151b', '#f1bf00', '#aa151b', 5, 15), 벨기에: V('#111', '#fdda24', '#ef3340'), 아일랜드: V('#169b62', '#fff', '#ff883e'),
  스웨덴: <>{R(0, 0, 30, 20, '#006aa7')}<path d="M0 10h30M11 0v20" stroke="#fecc02" strokeWidth="4" /></>, 노르웨이: <>{R(0, 0, 30, 20, '#ba0c2f')}<path d="M0 10h30M11 0v20" stroke="#fff" strokeWidth="6" /><path d="M0 10h30M11 0v20" stroke="#00205b" strokeWidth="3" /></>,
  스위스: <>{R(0, 0, 30, 20, '#da291c')}<path d="M15 4v12M9 10h12" stroke="#fff" strokeWidth="4" /></>,
  체코: <>{R(0, 0, 30, 10, '#fff')}{R(0, 10, 30, 10, '#d7141a')}<path d="M0 0 15 10 0 20z" fill="#11457e" /></>,
  필리핀: <>{R(0, 0, 30, 10, '#0038a8')}{R(0, 10, 30, 10, '#ce1126')}<path d="M0 0 16 10 0 20z" fill="#fff" /><circle cx="5.500" cy="10" r="2.200" fill="#fcd116" /></>,
  중국: <>{R(0, 0, 30, 20, '#de2910')}{star(5, 5, 3, '#ffde00')}{[[10, 2], [12, 4], [12, 7], [10, 9]].map(([x, y]) => star(x, y, 1, '#ffde00'))}</>,
  홍콩: <>{R(0, 0, 30, 20, '#de2910')}{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="15" cy="6.600" rx="1.700" ry="3" fill="#fff" transform={`rotate(${a} 15 10)`} />)}</>,
  태국: <>{R(0, 0, 30, 20, '#a51931')}{R(0, 3.3, 30, 13.4, '#f4f5f8')}{R(0, 6.6, 30, 6.8, '#2d2a4a')}</>,
  니카라과: <>{H('#0067c6', '#fff', '#0067c6')}<path d="m15 7.200 2.600 4.600h-5.200z" fill="none" stroke="#c9a227" strokeWidth=".8" /></>, 온두라스: <>{H('#00bce4', '#fff', '#00bce4')}{[[15, 10], [11.500, 8.300], [18.500, 8.300], [11.500, 11.700], [18.500, 11.700]].map(([x, y]) => star(x, y, 1.100, '#00bce4'))}</>,
  이스라엘: <>{R(0, 0, 30, 20, '#fff')}{R(0, 2.5, 30, 2.8, '#0038b8')}{R(0, 14.7, 30, 2.8, '#0038b8')}<path d="m15 6.500 3 5.200h-6zM15 13.500l3-5.200h-6z" fill="none" stroke="#0038b8" strokeWidth=".8" /></>,
  남아프리카공화국: <>{R(0, 0, 30, 10, '#e03c31')}{R(0, 10, 30, 10, '#001489')}<path d="M0 0 13 10 0 20M12 10h18" fill="none" stroke="#fff" strokeWidth="7" /><path d="M0 0 13 10 0 20M12 10h18" fill="none" stroke="#007749" strokeWidth="4.200" /><path d="M0 3.500 8.500 10 0 16.500z" fill="#111" stroke="#ffb81c" strokeWidth="1.200" /></>,
  오스트리아: H('#c8102e', '#fff', '#c8102e'), 페루: V('#d91023', '#fff', '#d91023'), 과테말라: <>{V('#4997d0', '#fff', '#4997d0')}<circle cx="15" cy="10" r="2" fill="none" stroke="#5c8a3a" strokeWidth=".9" /></>, 헝가리: H('#ce2939', '#fff', '#477050'),
  퀴라소: <>{R(0, 0, 30, 20, '#002b7f')}{R(0, 12.5, 30, 2.5, '#f9e814')}{star(5, 4.5, 1.8, '#fff')}{star(9.5, 8, 2.4, '#fff')}</>,
  팔레스타인: <>{H('#111', '#fff', '#149954')}<path d="M0 0 11 10 0 20z" fill="#e4312b" /></>,
  크로아티아: <>{H('#e2001a', '#fff', '#171796')}{[0, 1, 2, 3].flatMap((y) => [0, 1, 2, 3].map((x) => <rect key={`${x}${y}`} x={11 + x * 2} y={5 + y * 2.3} width={2} height={2.3} fill={(x + y) % 2 ? '#fff' : '#e2001a'} />))}</>,
  아르헨티나: <>{H('#6cace4', '#fff', '#6cace4')}<circle cx="15" cy="10" r="2" fill="#ffb81c" /></>,
  바하마: <>{H('#00778b', '#ffc72c', '#00778b')}<path d="M0 0 13 10 0 20z" fill="#111" /></>,
  코스타리카: <>{R(0, 0, 30, 20, '#002b7f')}{R(0, 3.4, 30, 13.2, '#fff')}{R(0, 6.7, 30, 6.6, '#ce1126')}</>,
  '미국령 버진아일랜드': <>{R(0, 0, 30, 20, '#fff')}<path d="M10 6q2.500 1 5 3 2.500-2 5-3-1 4-3 5.500l1 2.500h-6l1-2.500Q11 10 10 6z" fill="#f4c430" />{R(13.6, 8.500, 2.8, 4, '#3c5fae')}<text x="6.500" y="13" fontSize="6" fontWeight="800" fill="#0a3b8c" textAnchor="middle">V</text><text x="23.500" y="13" fontSize="6" fontWeight="800" fill="#0a3b8c" textAnchor="middle">I</text></>,
  파키스탄: <>{R(0, 0, 30, 20, '#01411c')}{R(0, 0, 7.5, 20, '#fff')}<circle cx="18.500" cy="10" r="5" fill="#fff" /><circle cx="20" cy="8.800" r="4.300" fill="#01411c" />{star(21.5, 7, 1.7, '#fff')}</>,
  슬로바키아: <>{H('#fff', '#0b4ea2', '#ee1c25')}<path d="M5 5h8v6c0 3-2 4.500-4 5.500-2-1-4-2.500-4-5.500z" fill="#ee1c25" stroke="#fff" /><path d="M9 6.500v7M7 8.500h4M6.500 10.800h5" stroke="#fff" strokeWidth="1.100" /></>,
  우간다: <>{['#111', '#fcdc04', '#d90000', '#111', '#fcdc04', '#d90000'].map((c, i) => <rect key={i} y={(i * 20) / 6} width={30} height={20 / 6 + 0.1} fill={c} />)}<circle cx="15" cy="10" r="3.200" fill="#fff" /><circle cx="15" cy="10" r="1.200" fill="#777" /></>,
  싱가포르: <>{R(0, 0, 30, 10, '#ed2939')}{R(0, 10, 30, 10, '#fff')}<circle cx="6.500" cy="5" r="3.400" fill="#fff" /><circle cx="7.900" cy="5" r="3" fill="#ed2939" />{[[9.500, 2.900], [11.300, 4.300], [10.600, 6.600], [8.400, 6.600], [7.700, 4.300]].map(([x, y]) => star(x, y, 0.8, '#fff'))}</>,
  괌: <>{R(0, 0, 30, 20, '#c62139')}{R(0.8, 0.8, 28.4, 18.4, '#00297b')}<ellipse cx="15" cy="10" rx="3.600" ry="5.600" fill="#7ec8e3" stroke="#c62139" strokeWidth=".8" /><path d="M12.200 12.500h5.600q-1 2-2.800 2.600-1.800-.6-2.800-2.600z" fill="#e8c98a" /><path d="M16 12.500V7.500m0 0q-2-.6-2.600.8M16 7.500q1.600-.6 1.900.8" stroke="#2c6b36" strokeWidth=".7" fill="none" /></>,
  칠레: <>{R(0, 0, 30, 10, '#fff')}{R(0, 10, 30, 10, '#d52b1e')}{R(0, 0, 10, 10, '#0039a6')}{star(5, 5, 2.7, '#fff')}</>,
  인도네시아: <>{R(0, 0, 30, 10, '#ce1126')}{R(0, 10, 30, 10, '#fff')}</>,
};
export const COUNTRIES = Object.keys(FLAGS);
/** 크게 보여 주는 국기 */
export const Flag = ({ n, w }: { n: string; w: number }) => <svg className="flag" viewBox="0 0 30 20" width={w} height={(w * 2) / 3} aria-hidden="true">{FLAGS[n]}</svg>;
/** 나라 이름과 국기 */
export const Nation = ({ n }: { n: string }) => <span className="nation"><svg viewBox="0 0 30 20" width="18" height="12" aria-hidden="true">{FLAGS[n]}</svg><span>{n}</span></span>;
export const Country = ({ id, short }: { id: string; short?: boolean }) => { const c = countryOf(id); return <span className="nation" title={c}><svg viewBox="0 0 30 20" width="18" height="12" role="img" aria-label={c}>{FLAGS[c]}</svg><span className={short ? 'hm' : ''}>{c}</span></span>; };
/** 띄어쓰기가 다르게 적힌 국적도 같은 국기를 쓴다 */
const flagOf = (n: string) => { const k = n.replace(/\s/g, ''), hit = COUNTRIES.find((c) => c.replace(/\s/g, '') === k); return hit && FLAGS[hit]; };
const Mini = ({ n, name }: { n: string; name?: boolean }) => { const f = flagOf(n); return f ? <svg className="flag" viewBox="0 0 30 20" width="18" height="12" {...(name ? { role: 'img', 'aria-label': n } : { 'aria-hidden': true })}>{name && <title>{n}</title>}{f}</svg> : null; };
/** 선수 국적. short면 국기만, 국기가 없는 나라는 이름을 적는다 */
export const Nat = ({ n, short }: { n: string; short?: boolean }) => (short ? flagOf(n) ? <Mini n={n} name /> : <span className="sub small">{n}</span> : <span className="nation"><Mini n={n} /><span>{n}</span></span>);
/** 해외 구단에 진출한 한국 선수 표시. full이면 리그와 단계까지 적는다 */
export function AbroadMark({ p, full }: { p: Player; full?: boolean }) {
  const L = p.status === '해외' && p.nationality === '대한민국' ? leagueOf(p.overseas) : undefined;
  return L ? <span className="tag abroad"><Mini n={L.country} />{full ? `해외 진출, ${p.minor?.at ? farmTitle(p.minor.at) : `${L.name} 1군`}` : '해외'}</span> : null;
}
