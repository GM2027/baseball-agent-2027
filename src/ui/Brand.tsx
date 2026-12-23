/** 에이전시 로고 */
import type { ReactNode } from 'react';

export const COLORS = ['#c9a24f', '#1f4e8c', '#8e2435', '#1f6b55', '#5b4796', '#c2571f', '#3b4656', '#0f7a8a'];
export const DEFAULT_COLOR = COLORS[0];

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
/** 예전 저장에서 고른 48×48 로고 도형. m5는 회사 이름의 첫 글자를 쓴다. 새 커리어에서는 LOGOS만 고를 수 있다. */
const MARKS: Record<string, ReactNode> = {
  m1: <><path {...line} d="M24 8 40 24 24 40 8 24Z" /><path fill="currentColor" d="M24 4l4 4-4 4-4-4zM40 20l4 4-4 4-4-4zM8 20l4 4-4 4-4-4zM20 36h8v3l-4 4-4-4z" /></>,
  m2: <><circle {...line} cx="24" cy="24" r="17" /><path {...line} strokeWidth={2.4} d="M13 11c6 7 6 19 0 26M35 11c-6 7-6 19 0 26M14 18l5-1M15 24h5M14 30l5 1M34 18l-5-1M33 24h-5M34 30l-5 1" /></>,
  m3: <><path {...line} d="M24 6 40 11v13c0 9-7 15-16 19C15 39 8 33 8 24V11z" /><path fill="currentColor" d="M15 21l9-7 9 7v6l-9-7-9 7zM15 31l9-7 9 7v5l-9-6-9 6z" /></>,
  m4: <path fill="currentColor" d="M8 40V24h7v16zM18 40V8l9 5v27zM30 40V19h10v21zM6 42h36v3H6z" />,
  m6: <path fill="currentColor" d="M6 34 24 8l18 26-11-5-7-11-7 11zM12 41l12-8 12 8-12-4z" />,
  m7: <><path fill="currentColor" d="M24 7l4.7 10 11 1.3-8.1 7.4 2.2 10.8L24 31l-9.800 5.500 2.200-10.800-8.100-7.400 11-1.300z" /><path {...line} strokeWidth={2.6} d="M10 42h28" /></>,
  m8: <><circle {...line} strokeWidth={4} cx="18" cy="24" r="10" /><circle {...line} strokeWidth={4} cx="30" cy="24" r="10" /></>,
};
/** public/agency/<id>.webp. 투명 배경이며 색은 고정이다. */
export const LOGOS = ['a', 'b', 'c', 'd'].flatMap((s) => Array.from({ length: 12 }, (_, i) => `${s}${i + 1}`));
/** 색이 밝아 어두운 바탕이 필요한 로고 */
const PALE = new Set(['d8']);

/** 밝은 회사 색에는 어두운 글자를 쓴다 */
function ink(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r * 0.3 + g * 0.6 + b * 0.1 > 135 ? '#141b28' : '#ffffff';
}
export function AgencyLogo({ a, size }: { a: { name: string; logo?: string; color?: string }; size: number }) {
  const color = a.color ?? DEFAULT_COLOR, logo = a.logo ?? 'm5';
  if (logo.startsWith('data:image/')) return <img className="alogo" src={logo} alt="" width={size} height={size} />;
  // 대표 색상은 테두리로 보인다
  if (LOGOS.includes(logo)) return <img className="alogo tile" src={`${import.meta.env.BASE_URL}agency/${logo}.webp`} alt="" width={size} height={size} style={{ border: `${Math.max(2, Math.round(size / 32))}px solid ${color}`, padding: Math.round(size * 0.06), background: PALE.has(logo) ? '#14294a' : '#f4f2ec' }} />;
  return (
    <svg className="alogo" width={size} height={size} viewBox="0 0 48 48" style={{ background: color, color: ink(color) }} aria-hidden="true">
      <g transform="translate(6 6) scale(.75)">{MARKS[logo] ?? <text x="24" y="26" textAnchor="middle" dominantBaseline="central" fill="currentColor" fontSize="34" fontWeight="800">{[...(a.name.trim() || 'A')][0]}</text>}</g>
    </svg>
  );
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
