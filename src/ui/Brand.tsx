/** 에이전시 로고 */
import type { ReactNode } from 'react';
import { companyOf, type AdField } from '../engine/data/brands';
import { LOGO_OF, LOGOS, SPARE_LOGOS } from '../engine/data/logos';
import { hash01 } from '../engine/util';

export { LOGOS };

export const COLORS = ['#c9a24f', '#1f4e8c', '#8e2435', '#1f6b55', '#5b4796', '#c2571f', '#3b4656', '#0f7a8a'];
export const DEFAULT_COLOR = COLORS[0];

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
/** 밝은 회사 색에는 어두운 글자를 쓴다 */
function ink(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r * 0.3 + g * 0.6 + b * 0.1 > 135 ? '#141b28' : '#ffffff';
}
export function AgencyLogo({ a, size }: { a: { name: string; logo?: string; color?: string }; size: number }) {
  const color = a.color ?? DEFAULT_COLOR, logo = a.logo ?? 'm5';
  if (logo.startsWith('data:image/')) return <img className="alogo" src={logo} alt="" width={size} height={size} />;
  // 대표 색상은 테두리로 보인다
  if (LOGOS.includes(logo)) return <img className="alogo tile" src={`${import.meta.env.BASE_URL}agency/${logo}.webp`} alt="" width={size} height={size} loading="lazy" decoding="async" style={{ border: `${Math.max(2, Math.round(size / 32))}px solid ${color}`, padding: Math.round(size * 0.02), background: '#fff' }} />;
  return (
    <svg className="alogo" width={size} height={size} viewBox="0 0 48 48" style={{ background: color, color: ink(color) }} aria-hidden="true">
      <text x="24" y="25.5" textAnchor="middle" dominantBaseline="central" fill="currentColor" fontSize="25.5" fontWeight="800">{[...(a.name.trim() || 'A')][0]}</text>
    </svg>
  );
}

/** 경쟁 에이전시와 해외 에이전시의 로고. 대표 색은 회사마다 고정이다 */
export const RivalLogo = ({ r, size }: { r: { id: string; name: string; logo?: string }; size: number }) => <AgencyLogo a={{ name: r.name, logo: r.logo ?? LOGO_OF[r.name] ?? SPARE_LOGOS[Math.floor(hash01(r.id + 'logo') * SPARE_LOGOS.length)], color: COLORS[Math.floor(hash01(r.id + 'color') * COLORS.length)] }} size={size} />;

/** 광고 기업의 업종 도형 */
const FIELD: Record<AdField, ReactNode> = {
  스포츠용품: <><circle {...line} cx="24" cy="24" r="14" /><path {...line} strokeWidth={2.4} d="M14.500 14c5 6 5 14 0 20M33.500 14c-5 6-5 14 0 20" /></>,
  의류: <path {...line} d="M17 10 8 16l4 7 4-2v18h16V21l4 2 4-7-9-6c-1 5-13 5-14 0Z" />,
  자동차: <><path {...line} d="M7 30v-6l6-2 5-8h13l5 8 5 2v6z" /><circle {...line} cx="16" cy="32" r="4" /><circle {...line} cx="33" cy="32" r="4" /></>,
  전자제품: <><rect {...line} x="8" y="11" width="32" height="21" rx="2" /><path {...line} d="M17 39h14M24 32v7" /></>,
  '금융 서비스': <path {...line} d="M8 19 24 9l16 10zM12 21v14M20 21v14M28 21v14M36 21v14M8 38h32" />,
  통신: <><path {...line} d="M10 21c8-8 20-8 28 0M16 28c5-5 11-5 16 0" /><circle cx="24" cy="35" r="3" fill="currentColor" /></>,
  '식품 및 음료': <path {...line} d="M12 15h24l-3 25H15zM10 15h28M24 15l3-8h6" />,
  생활용품: <path {...line} d="M8 23 24 9l16 14M13 20v19h22V20M20 39V28h8v11" />,
  '방송 및 미디어': <><rect {...line} x="7" y="14" width="24" height="20" rx="2" /><path {...line} d="m31 21 10-6v18l-10-6z" /></>,
  '공익 캠페인': <path {...line} d="M24 39S9 30 9 19a8 8 0 0 1 15-4 8 8 0 0 1 15 4c0 11-15 20-15 20Z" />,
  게임: <><rect {...line} x="7" y="15" width="34" height="19" rx="8" /><path {...line} d="M16 21v7M12.500 24.500h7M31 22v.1M35 27v.1" /></>,
  'IT 서비스': <path {...line} d="M15 34a7 7 0 0 1 0-14 10 10 0 0 1 19-1 7.500 7.500 0 0 1 0 15z" />,
  '항공 및 여행': <path {...line} d="m8 27 32-14-9 24-7-8zM24 29l16-16" />,
  '건설 및 에너지': <path {...line} d="M9 39V22h12v17M21 39V10h12v29M33 24h7v15M6 39h36" />,
  물류: <path {...line} d="M8 16 24 9l16 7v17l-16 7-16-7zM8 16l16 7 16-7M24 23v17" />,
  '의료 및 건강관리': <path {...line} d="M19 9h10v10h10v10H29v10H19V29H9V19h10z" />,
};
export function CompanyLogo({ name, size }: { name: string; size: number }) {
  const c = companyOf(name);
  // 로고 그림은 흰 바탕에 원래 비율 그대로 담는다. 자르거나 늘리지 않는다
  if (c?.logo) return <img className="blogo" src={`${import.meta.env.BASE_URL}brand/${c.logo}.webp`} alt={`${name} 로고`} loading="lazy" decoding="async" style={{ width: Math.round(size * 1.45), height: size, padding: Math.max(2, Math.round(size * 0.07)) }} />;
  return <svg className="alogo" width={size} height={size} viewBox="0 0 48 48" style={{ background: c?.color ?? '#3b4656', color: '#fff' }} aria-hidden="true">{c ? <g transform="translate(5 5) scale(.79)">{FIELD[c.field]}</g> : <text x="24" y="25" textAnchor="middle" dominantBaseline="central" fill="currentColor" fontSize="24" fontWeight="800">{name[0]}</text>}</svg>;
}

/** 업로드한 로고를 잘리지 않게 줄인다. 투명 배경을 유지한다. */
export async function shrinkLogo(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('이미지를 읽을 수 없습니다.'); });
  const N = 192, k = Math.min(N / bmp.width, N / bmp.height), c = document.createElement('canvas');
  c.width = c.height = N;
  c.getContext('2d')!.drawImage(bmp, (N - bmp.width * k) / 2, (N - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  return c.toDataURL('image/webp', 0.9);
}

/** 사무실 규모별 건물 사진. public/office/0(소형)~3(프리미엄) */
export const OfficePhoto = ({ level }: { level: number }) => <img className="ophoto" src={`${import.meta.env.BASE_URL}office/${level}.webp`} alt="" width={960} height={540} loading="lazy" decoding="async" />;
